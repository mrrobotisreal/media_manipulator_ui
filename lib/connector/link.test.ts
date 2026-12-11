/**
 * MM184 acceptance 3, carried into MM208 and MM209: a command from the connector's stream calls
 * `applyAssistantOps` once, adds one undo entry labelled with the app's name, and posts the result.
 * Runs the real link loop over a real SSE body against the real Darkroom store; only fetch and the
 * identity headers are faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/studio/studioBackend', () => ({
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached from link tests');
  },
}));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'test-id-token' }));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'test-session' }));
vi.mock('@/lib/auth/visitorHeader', () => ({ visitorHeader: () => ({}) }));

import { useStudioStore, AGENT_HISTORY_PREFIX, MEDI_HISTORY_PREFIX } from '@/lib/studioStore';
import type { StudioAsset } from '@/lib/studioTypes';
import { STUDIO_FIXTURE_ASSETS, studioFixture } from '@/lib/assistant/ops/studioFixture';
import {
  answerConnectorCommand,
  clipUtf8,
  parseConnectorCommand,
  parseConnectorHistoryLabel,
  runConnectorLink,
  STOPPED_REFUSAL,
  studioTranscript,
  type ConnectorLinkState,
} from './link';

const store = () => useStudioStore.getState();

function openFixture() {
  store().closeProject();
  store().loadProject(studioFixture());
  store().setAssets(
    Object.entries(STUDIO_FIXTURE_ASSETS).map(
      ([id, a]) => ({ id, projectId: 'proj-1', originalFileName: a.name, s3KeyOriginal: id, mediaKind: a.mediaKind, durationSeconds: a.durationSeconds, hasAudio: false, probeJson: {}, createdAt: '' }) as StudioAsset,
    ),
  );
}

const sse = (events: unknown[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(': ping\n\n');
const body = (text: string) =>
  new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(new TextEncoder().encode(text));
      c.close();
    },
  });

interface Posted {
  url: string;
  body: Record<string, unknown>;
  headers: Headers;
}

/** fetch: the link answers `events` then ends; /result records what the tab posted. */
function fakeAPI(events: unknown[], linkStatus = 200) {
  const posted: Posted[] = [];
  const linkCalls: string[] = [];
  const linkHeaders: Headers[] = [];
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input.includes('/connector/link')) {
      linkCalls.push(input);
      linkHeaders.push(new Headers(init?.headers));
      if (linkStatus !== 200) return new Response('404 page not found', { status: linkStatus });
      return new Response(body(sse(events)), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
    }
    if (input.includes('/connector/result')) {
      posted.push({ url: input, body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
      return new Response('{"ok":true}', { status: 200 });
    }
    return new Response('404 page not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { posted, linkCalls, linkHeaders, fetchMock };
}

type Call = { tool: string; outcome: string; group?: string; app?: string; label?: string; touched?: string[] };

/** Run the link until its first drop, then stop (the sleep before a reconnect aborts it). */
async function runOnce(projectId = 'proj-1', calls: Call[] = [], extra: Partial<Parameters<typeof runConnectorLink>[0]> = {}) {
  const ac = new AbortController();
  const states: ConnectorLinkState[] = [];
  await runConnectorLink({
    projectId,
    store: useStudioStore,
    signal: ac.signal,
    onState: (s) => states.push(s),
    onCall: (c) => calls.push({ tool: c.tool, outcome: c.outcome, group: c.group, app: c.app, label: c.label, touched: c.touched }),
    sleep: async () => ac.abort(),
    ...extra,
  });
  return states;
}

const meta = (tool: string, group: string, app = 'claude') => ({ tool, group, app });

beforeEach(openFixture);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  store().closeProject();
});

describe('AI app connector tab link (MM184, MM208, MM209)', () => {
  it('MM209 acceptance: one call adds one undo entry labelled with the app, and posts the result', async () => {
    const ops = [{ op: 'add_title', template: 'title', lines: ['Hello'], start: 2, duration: 4 }];
    const { posted, linkCalls } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'edits', callId: 'call-1', summary: 'Add text "Hello"', ops, ...meta('add_title', 'text') },
    ]);
    const apply = vi.spyOn(store(), 'applyAssistantOps');
    const pastBefore = store().past.length;
    const titlesBefore = JSON.stringify(store().project).split('"Hello"').length;

    const calls: Call[] = [];
    const states = await runOnce('proj-1', calls);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ tool: 'add_title', group: 'text', app: 'claude', outcome: 'ok', label: 'Add text "Hello"' });
    expect(calls[0].touched?.length).toBeGreaterThan(0);
    expect(linkCalls).toHaveLength(1);
    expect(linkCalls[0]).toContain('/connector/link?projectId=proj-1');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('Add text "Hello"', ops, expect.objectContaining({ historyPrefix: `${AGENT_HISTORY_PREFIX}claude|s:` }));
    expect(store().past.length).toBe(pastBefore + 1);
    expect(store().undoLabel()).toBe(`${AGENT_HISTORY_PREFIX}claude|s:Add text "Hello"`);
    expect(parseConnectorHistoryLabel(store().undoLabel()!)).toEqual({ app: 'claude', summary: 'Add text "Hello"' });
    expect(JSON.stringify(store().project).split('"Hello"').length).toBe(titlesBefore + 1);
    expect(store().dirty).toBe(true); // the autosave picks it up like any edit

    expect(posted).toHaveLength(1);
    expect(posted[0].url).toContain('/connector/result');
    expect(posted[0].body).toEqual({ linkId: 'link-1', callId: 'call-1', applied: true, errors: [] });
    expect(posted[0].headers.get('Authorization')).toBe('Bearer test-id-token');
    expect(states.map((s) => s.kind)).toEqual(['connecting', 'linked', 'retrying']);

    // Ctrl+Z removes it in one step.
    store().undo();
    expect(store().past.length).toBe(pastBefore);
    expect(JSON.stringify(store().project).split('"Hello"').length).toBe(titlesBefore);
  });

  it('a read command posts the digest Medi sends, and changes nothing', async () => {
    const { posted } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'read', callId: 'call-r', view: 'project', ...meta('get_project', 'read') },
    ]);
    const before = JSON.stringify(store().project);
    const pastBefore = store().past.length;
    await runOnce();
    expect(posted).toHaveLength(1);
    expect(posted[0].body).toMatchObject({ linkId: 'link-1', callId: 'call-r', applied: true, errors: [] });
    expect(String(posted[0].body.digest)).toContain('beach.mp4');
    expect(JSON.stringify(store().project)).toBe(before);
    expect(store().past.length).toBe(pastBefore);
  });

  it('a refused edit posts the reason, and adds no undo entry', async () => {
    store().beginGesture(); // the user is dragging on the timeline
    const { posted } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'edits', callId: 'call-2', summary: 'Add text "Hi"', ops: [{ op: 'add_title', template: 'title', lines: ['Hi'], start: 2, duration: 4 }], ...meta('add_title', 'text') },
      { type: 'edits', callId: 'call-3', summary: 'Bad', ops: [{ op: 'no_such_op' }], ...meta('split', 'cut', 'chatgpt') },
    ]);
    const pastBefore = store().past.length;
    const before = store().project;
    const calls: Call[] = [];
    await runOnce('proj-1', calls);
    store().endGesture();
    expect(calls.map((c) => [c.tool, c.group, c.app, c.outcome, c.touched])).toEqual([
      ['add_title', 'text', 'claude', 'refused', undefined],
      ['split', 'cut', 'chatgpt', 'refused', undefined],
    ]);
    expect(store().project).toBe(before);
    expect(store().past.length).toBe(pastBefore);
    expect(posted.map((x) => x.body.callId)).toEqual(['call-2', 'call-3']);
    expect(posted[0].body).toMatchObject({ applied: false, errors: ['the user is dragging on the timeline; try again'] });
    expect(posted[1].body.applied).toBe(false);
    expect((posted[1].body.errors as string[]).length).toBeGreaterThan(0);
  });

  it('answers only for the linked project, and never before the link is confirmed', async () => {
    const { posted } = fakeAPI([
      { type: 'edits', callId: 'early', summary: 'x', ops: [] },
      { type: 'linked', linkId: 'link-9', projectId: 'other' },
      { type: 'read', callId: 'call-x' },
    ]);
    await runOnce('other');
    expect(posted).toHaveLength(1);
    expect(posted[0].body).toMatchObject({ callId: 'call-x', applied: false, errors: ['the linked project is no longer open in this tab'] });
  });

  it('stops on "replaced" and on 404 (connector off), without reconnecting', async () => {
    fakeAPI([{ type: 'linked', linkId: 'link-1', projectId: 'proj-1' }, { type: 'replaced' }]);
    expect((await runOnce()).map((s) => s.kind)).toEqual(['connecting', 'linked', 'replaced']);
    const { linkCalls } = fakeAPI([], 404);
    expect((await runOnce()).map((s) => s.kind)).toEqual(['connecting', 'off']);
    expect(linkCalls).toHaveLength(1);
  });

  it('Medi keeps its own undo label', () => {
    const r = store().applyAssistantOps('Grade', [{ op: 'apply_look', clipIds: 'all', lookId: 'cinematic', intensity: 0.8 }]);
    expect(r.ok).toBe(true);
    expect(store().undoLabel()).toBe(`${MEDI_HISTORY_PREFIX}Grade`);
  });

  it('parses only the commands it knows, and clips the digest on a character boundary', () => {
    expect(parseConnectorCommand('not json')).toBeNull();
    expect(parseConnectorCommand('{"type":"edits"}')).toBeNull();
    expect(parseConnectorCommand('{"type":"export","callId":"c"}')).toBeNull();
    expect(parseConnectorCommand('{"type":"read","callId":"c"}')).toEqual({ type: 'read', view: 'project', callId: 'c', tool: 'get_project', group: 'read', app: 'other' });
    expect(parseConnectorCommand('{"type":"read","callId":"c","tool":"get_project"}')).toMatchObject({ tool: 'get_project' });
    expect(parseConnectorCommand('{"type":"read","callId":"c","view":"transcript","fromSeconds":2,"toSeconds":"x"}')).toMatchObject({ view: 'transcript', fromSeconds: 2, toSeconds: undefined, tool: 'get_transcript' });
    // A tool name that is not a plain identifier, an unknown group or app never reaches analytics or the banner.
    expect(parseConnectorCommand('{"type":"edits","callId":"c","ops":[],"tool":"<b>x</b>","group":"jobs","app":"evil"}')).toMatchObject({ tool: 'edit', group: 'cut', app: 'other' });
    expect(parseConnectorCommand('{"type":"plan","callId":"c","title":"T","steps":["a"," ",3,"b"]}')).toMatchObject({ type: 'plan', steps: ['a', 'b'], tool: 'propose_plan', group: 'plan' });
    expect(parseConnectorCommand('{"type":"plan","callId":"c","steps":[]}')).toBeNull();
    expect(parseConnectorCommand('{"type":"stopped"}')).toEqual({ type: 'stopped' });
    expect(answerConnectorCommand({ type: 'replaced' }, { projectId: 'proj-1', linkId: 'l', store: useStudioStore })).toBeNull();
    const s = 'aé😀b';
    expect(clipUtf8(s, 100)).toBe(s);
    expect(clipUtf8(s, 4)).toBe('aé');
    expect(new TextEncoder().encode(clipUtf8('😀'.repeat(10), 9)).length).toBeLessThanOrEqual(9);
  });
  it('MM209 acceptance: once the user presses Stop, every later call is refused and changes nothing', async () => {
    let stopped = false;
    const ops = [{ op: 'add_title', template: 'title', lines: ['One'], start: 2, duration: 4 }];
    const { posted } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'edits', callId: 'before', summary: 'One', ops, ...meta('add_title', 'text') },
      { type: 'edits', callId: 'after', summary: 'Two', ops: [{ ...ops[0], lines: ['Two'] }], ...meta('add_title', 'text') },
      { type: 'read', callId: 'read-after', view: 'project', ...meta('get_project', 'read') },
    ]);
    const pastBefore = store().past.length;
    const calls: Call[] = [];
    await runOnce('proj-1', calls, {
      // The user presses Stop right after the first call is answered.
      onCall: (c) => {
        calls.push({ tool: c.tool, outcome: c.outcome });
        stopped = true;
      },
      stopped: () => stopped,
    });
    expect(store().past.length).toBe(pastBefore + 1);
    expect(posted.map((p) => [p.body.callId, p.body.applied])).toEqual([
      ['before', true],
      ['after', false],
      ['read-after', false],
    ]);
    expect(posted[1].body.errors).toEqual([STOPPED_REFUSAL]);
    expect(posted[2].body.digest).toBeUndefined();
    expect(calls.map((c) => c.outcome)).toEqual(['ok', 'refused', 'refused']);
  });

  it('MM209: the API ending the link with "stopped" ends it for good (no reconnect)', async () => {
    const { linkCalls } = fakeAPI([{ type: 'linked', linkId: 'link-1', projectId: 'proj-1' }, { type: 'stopped' }]);
    expect((await runOnce()).map((s) => s.kind)).toEqual(['connecting', 'linked', 'stopped']);
    expect(linkCalls).toHaveLength(1);
  });

  it('MM209: an edit with no summary is labelled by its tool, a plan reaches the banner, and the tab sends its project name in a header', async () => {
    const { posted, linkCalls, linkHeaders } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'plan', callId: 'p1', title: 'Tighten the intro', steps: ['Cut the pause', 'Add a title'], ...meta('propose_plan', 'plan', 'chatgpt') },
      { type: 'edits', callId: 'e1', summary: '', ops: [{ op: 'add_marker', at: 3, label: 'Here' }], ...meta('add_marker', 'marker', 'chatgpt') },
    ]);
    const plans: unknown[] = [];
    const calls: Call[] = [];
    await runOnce('proj-1', calls, { onPlan: (p) => plans.push(p), projectName: () => 'Beach day / ünïcode' });
    expect(plans).toEqual([{ title: 'Tighten the intro', steps: ['Cut the pause', 'Add a title'], app: 'chatgpt' }]);
    expect(posted.map((p) => p.body.applied)).toEqual([true, true]);
    expect(store().undoLabel()).toBe(`${AGENT_HISTORY_PREFIX}chatgpt|t:add_marker`);
    expect(parseConnectorHistoryLabel(store().undoLabel()!)).toEqual({ app: 'chatgpt', tool: 'add_marker' });
    expect(calls.map((c) => [c.tool, c.group, c.label])).toEqual([
      ['propose_plan', 'plan', undefined],
      ['add_marker', 'marker', undefined],
    ]);
    // The name travels in a header (never the query string, which access logs keep).
    expect(linkCalls[0]).not.toContain('Beach');
    expect(decodeURIComponent(linkHeaders[0].get('X-MM-Project-Name') ?? '')).toBe('Beach day / ünïcode');
  });

  it('MM209: a transcript read answers caption text with timings, windowed, and a pre-MM209 label still reads', () => {
    const captions = [
      { id: 'c2', startSeconds: 5, endSeconds: 7, text: 'Second line' },
      { id: 'c1', startSeconds: 0, endSeconds: 2, text: 'Hello there', words: [{ text: 'Hello', startSeconds: 0, endSeconds: 0.8 }, { text: 'there', startSeconds: 0.9, endSeconds: 2 }] },
    ] as unknown as Parameters<typeof studioTranscript>[0];
    const all = studioTranscript(captions);
    expect(all.split('\n')[0]).toBe('cue c1 0.00-2.00: Hello there | words: 0:Hello@0.00-0.80 1:there@0.90-2.00');
    expect(all).toContain('cue c2 5.00-7.00: Second line');
    const window = studioTranscript(captions, 4, 8);
    expect(window).not.toContain('Hello there');
    expect(window).toContain('Second line');
    expect(studioTranscript([])).toMatch(/Generate captions/);
    expect(parseConnectorHistoryLabel(`${AGENT_HISTORY_PREFIX}Add text "Hi"`)).toEqual({ app: 'other', summary: 'Add text "Hi"' });
    expect(parseConnectorHistoryLabel('Medi|Grade')).toBeNull();
  });
});
