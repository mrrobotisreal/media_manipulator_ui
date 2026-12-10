/**
 * MM184 acceptance 3, carried into MM208: a command from the connector's stream calls `applyAssistantOps` once, adds
 * one undo entry (labelled as the AI app's), and posts the result. Runs the real link loop over a
 * real SSE body against the real Darkroom store; only fetch and the identity headers are faked.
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
import { answerConnectorCommand, clipUtf8, parseConnectorCommand, runConnectorLink, type ConnectorLinkState } from './link';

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
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (input.includes('/connector/link')) {
      linkCalls.push(input);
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
  return { posted, linkCalls, fetchMock };
}

/** Run the link until its first drop, then stop (the sleep before a reconnect aborts it). */
async function runOnce(projectId = 'proj-1', calls: { tool: string; outcome: string }[] = []) {
  const ac = new AbortController();
  const states: ConnectorLinkState[] = [];
  await runConnectorLink({
    projectId,
    store: useStudioStore,
    signal: ac.signal,
    onState: (s) => states.push(s),
    onCall: (c) => calls.push(c),
    sleep: async () => ac.abort(),
  });
  return states;
}

beforeEach(openFixture);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  store().closeProject();
});

describe('AI app connector tab link (MM184, MM208)', () => {
  it('an edits command calls applyAssistantOps once, adds one undo entry, and posts the result', async () => {
    const ops = [{ op: 'add_title', template: 'title', lines: ['Hello'], start: 2, duration: 4 }];
    const { posted, linkCalls } = fakeAPI([
      { type: 'linked', linkId: 'link-1', projectId: 'proj-1' },
      { type: 'edits', callId: 'call-1', summary: 'Add text "Hello"', ops, tool: 'add_text' },
    ]);
    const apply = vi.spyOn(store(), 'applyAssistantOps');
    const pastBefore = store().past.length;
    const titlesBefore = JSON.stringify(store().project).split('"Hello"').length;

    const calls: { tool: string; outcome: string }[] = [];
    const states = await runOnce('proj-1', calls);

    expect(calls).toEqual([{ tool: 'add_text', outcome: 'ok' }]);
    expect(linkCalls).toHaveLength(1);
    expect(linkCalls[0]).toContain('/connector/link?projectId=proj-1');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith('Add text "Hello"', ops, expect.objectContaining({ historyPrefix: AGENT_HISTORY_PREFIX }));
    expect(store().past.length).toBe(pastBefore + 1);
    expect(store().undoLabel()).toBe(`${AGENT_HISTORY_PREFIX}Add text "Hello"`);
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
      { type: 'read', callId: 'call-r' },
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
      { type: 'edits', callId: 'call-2', summary: 'Add text "Hi"', ops: [{ op: 'add_title', template: 'title', lines: ['Hi'], start: 2, duration: 4 }] },
      { type: 'edits', callId: 'call-3', summary: 'Bad', ops: [{ op: 'no_such_op' }] },
    ]);
    const pastBefore = store().past.length;
    const before = store().project;
    const calls: { tool: string; outcome: string }[] = [];
    await runOnce('proj-1', calls);
    store().endGesture();
    expect(calls).toEqual([
      { tool: 'add_text', outcome: 'refused' },
      { tool: 'add_text', outcome: 'refused' },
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
    expect(parseConnectorCommand('{"type":"read","callId":"c"}')).toEqual({ type: 'read', callId: 'c', tool: 'get_project' });
    expect(parseConnectorCommand('{"type":"read","callId":"c","tool":"get_project"}')).toMatchObject({ tool: 'get_project' });
    // A tool name that is not a plain identifier never reaches analytics.
    expect(parseConnectorCommand('{"type":"edits","callId":"c","ops":[],"tool":"<b>x</b>"}')).toMatchObject({ tool: 'add_text' });
    expect(answerConnectorCommand({ type: 'replaced' }, { projectId: 'proj-1', linkId: 'l', store: useStudioStore })).toBeNull();
    const s = 'aé😀b';
    expect(clipUtf8(s, 100)).toBe(s);
    expect(clipUtf8(s, 4)).toBe('aé');
    expect(new TextEncoder().encode(clipUtf8('😀'.repeat(10), 9)).length).toBeLessThanOrEqual(9);
  });
});
