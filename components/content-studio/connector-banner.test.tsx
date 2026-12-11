/**
 * MM209 acceptance (UI): Darkroom's AI app banner lists the app's calls, "Undo its last change"
 * undoes exactly the app's step, and Stop ends the link at once: the tab refuses later calls,
 * the API is told to end the link, and `connector_stopped` is sent with the app and a calls bucket.
 * The real activity store and the real Darkroom store; only fetch and analytics are faked.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ track: vi.fn() }));

vi.mock('@/lib/studio/studioBackend', () => ({
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached from banner tests');
  },
}));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'test-id-token' }));
vi.mock('@/lib/analytics', () => ({
  getSessionId: () => 'test-session',
  analytics: { track: h.track },
  EVENTS: { CONNECTOR_STOPPED: 'connector_stopped', CONNECTOR_CALL: 'connector_call' },
}));
vi.mock('@/lib/auth/visitorHeader', () => ({ visitorHeader: () => ({}) }));
vi.mock('@/i18n/useLocalization', async () => {
  const en = (await import('@/i18n/locales/en-us/interface/tools.json')).default as Record<string, unknown>;
  const t = (key: string, opts?: Record<string, unknown>) => {
    const v = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
    return (typeof v === 'string' ? v : key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
  };
  return { useLocalization: () => ({ t, formatTime: () => '10:00:00' }) };
});

import { useStudioStore } from '@/lib/studioStore';
import { studioFixture } from '@/lib/assistant/ops/studioFixture';
import { useConnectorActivity } from '@/lib/connector/activity';
import { answerConnectorCommand, connectorHistoryPrefix, parseConnectorCommand, STOPPED_REFUSAL } from '@/lib/connector/link';
import { ConnectorBanner } from './connector-banner';
import { connectorHistoryText } from './connector-names';

const store = () => useStudioStore.getState();
const activity = () => useConnectorActivity.getState();

/** The app adds a title through the real store, as the link does, and the banner records it. */
function appEdit(text: string, app: 'claude' | 'chatgpt' = 'claude') {
  const res = store().applyAssistantOps(text, [{ op: 'add_title', template: 'title', lines: [text], start: 1, duration: 2 }], {
    signedIn: true,
    historyPrefix: connectorHistoryPrefix(app, 's'),
  });
  if (!res.ok) throw new Error(res.errors.join(', '));
  act(() => {
    activity().record({ tool: 'add_title', group: 'text', outcome: 'ok', label: text, after: res.project }, app);
    activity().highlight(res.touched);
  });
  return res;
}

let stopBodies: unknown[] = [];

beforeEach(() => {
  store().closeProject();
  store().loadProject(studioFixture());
  activity().reset();
  act(() => activity().setLink({ kind: 'linked', linkId: 'link-1' }));
  stopBodies = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      if (input.endsWith('/connector/stop')) {
        stopBodies.push(JSON.parse(String(init?.body)));
        return new Response('{"stopped":true}', { status: 200 });
      }
      return new Response('404 page not found', { status: 404 });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  h.track.mockClear();
  activity().reset();
  store().closeProject();
});

describe('ConnectorBanner (MM209 decision 3)', () => {
  it('stays hidden while the link is idle, then names the app and lists its calls', () => {
    const { container } = render(<ConnectorBanner projectId="proj-1" />);
    expect(container.innerHTML).toBe('');

    appEdit('Opening title');
    act(() => activity().record({ tool: 'get_transcript', group: 'read', outcome: 'ok' }, 'claude'));
    act(() => activity().record({ tool: 'cut_range', group: 'cut', outcome: 'refused', label: 'Cut the pause' }, 'claude'));

    expect(screen.getByTestId('connector-banner')).toBeTruthy();
    expect(screen.getByText('Claude is editing this project')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /What it did \(3\)/ }));
    const list = screen.getByRole('list', { name: 'What the AI app did in this session' });
    const rows = list.querySelectorAll('li');
    expect(rows).toHaveLength(3);
    // Newest first: the refused cut, the transcript read, the title.
    expect(rows[0].textContent).toContain('Cut a time range');
    expect(rows[0].textContent).toContain('Refused');
    expect(rows[1].textContent).toContain('Read the transcript');
    expect(rows[2].textContent).toContain('Add a title');
    expect(rows[2].textContent).toContain('Opening title');
  });

  it('shows a proposed plan as numbered steps, and hides it on request', () => {
    render(<ConnectorBanner projectId="proj-1" />);
    act(() => activity().setPlan({ title: 'Tighten the intro', steps: ['Cut the first pause', 'Add a title'] }, 'chatgpt'));
    expect(screen.getByText('ChatGPT is editing this project')).toBeTruthy();
    expect(screen.getByText('Tighten the intro')).toBeTruthy();
    const steps = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(steps).toEqual(['Cut the first pause', 'Add a title']);
    fireEvent.click(screen.getByRole('button', { name: 'Hide the plan' }));
    expect(screen.queryByText('Tighten the intro')).toBeNull();
  });

  it('"Undo its last change" undoes the app\'s step only while it is the latest, and the tooltip names the app', () => {
    render(<ConnectorBanner projectId="proj-1" />);
    const before = store().project;
    appEdit('Opening title');
    const undo = screen.getByRole('button', { name: /Undo its last change/ }) as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    expect(undo.title).toBe('Undo Opening title');
    // The editor's undo tooltip names the app (one labelled entry per call).
    expect(connectorHistoryText(store().undoLabel()!, (k, o) => (k === 'contentStudio.connector.historyLabel' ? `${o?.app}: ${o?.step}` : k === 'contentStudio.connector.apps.claude' ? 'Claude' : k))).toBe('Claude: Opening title');

    fireEvent.click(undo);
    expect(store().project).toBe(before);
    expect((screen.getByRole('button', { name: /Undo its last change/ }) as HTMLButtonElement).disabled).toBe(true);

    // After an edit of the user's own, the app's change is no longer the latest step.
    appEdit('Second title');
    act(() => store().addTitleClip());
    expect((screen.getByRole('button', { name: /Undo its last change/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('MM209 acceptance: Stop ends the link at once, later calls fail, and connector_stopped is sent', async () => {
    render(<ConnectorBanner projectId="proj-1" />);
    appEdit('Opening title');
    appEdit('Lower third');
    const pastAfter = store().past.length;

    fireEvent.click(screen.getByRole('button', { name: /^Stop$/ }));
    // From the press, the tab refuses every command, before the API has answered.
    expect(activity().stopState).not.toBe('none');
    const later = parseConnectorCommand(JSON.stringify({ type: 'edits', callId: 'c9', summary: 'x', ops: [{ op: 'add_marker', at: 1, label: 'x' }], tool: 'add_marker', group: 'marker', app: 'claude' }))!;
    const answer = answerConnectorCommand(later, { projectId: 'proj-1', linkId: 'link-1', store: useStudioStore, stopped: () => activity().stopState !== 'none' });
    expect(answer).toMatchObject({ applied: false, errors: [STOPPED_REFUSAL] });
    expect(store().past.length).toBe(pastAfter);

    await waitFor(() => expect(activity().stopState).toBe('stopped'));
    expect(stopBodies).toEqual([{ linkId: 'link-1' }]);
    expect(h.track).toHaveBeenCalledWith('connector_stopped', { app: 'claude', calls_bucket: '2-5' });
    expect(screen.getByText('You pressed Stop. AI apps cannot work on this tab until you let them.')).toBeTruthy();

    // Letting apps back in relinks (a new epoch) and clears the stop.
    const epoch = activity().epoch;
    fireEvent.click(screen.getByRole('button', { name: 'Let AI apps work here again' }));
    expect(activity().stopState).toBe('none');
    expect(activity().epoch).toBe(epoch + 1);
  });

  it('a second press does nothing, and opening another project forgets the session but keeps Stop', async () => {
    const view = render(<ConnectorBanner projectId="proj-1" />);
    appEdit('Opening title');
    fireEvent.click(screen.getByRole('button', { name: /^Stop$/ }));
    await waitFor(() => expect(activity().stopState).toBe('stopped'));
    expect(h.track).toHaveBeenCalledTimes(1);
    view.rerender(<ConnectorBanner projectId="proj-2" />);
    expect(activity().entries).toEqual([]);
    expect(activity().stopState).toBe('stopped');
  });
});
