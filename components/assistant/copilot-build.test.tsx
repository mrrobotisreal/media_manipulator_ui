/**
 * MM210 decision 3-5: "Build it" against the real Darkroom store and adapter, with a fake stream.
 * Three steps land as three undo entries; "Undo the whole build" restores the document exactly;
 * a failing second step stops the build with a plain message; auto-apply off waits for Apply at
 * every step; the cost (steps and the edits they spend) shows before it starts, capped at what
 * is left today.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/lib/studio/studioBackend', () => ({
  getActiveStudioBackend: () => {
    throw new Error('studioBackend must not be reached from build tests');
  },
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/content-studio/proj-1', useRouter: () => ({ push: vi.fn() }) }));
const h = vi.hoisted(() => ({ calls: [] as AssistantChatBody[], scripts: [] as unknown[][] }));
vi.mock('@/lib/assistant/stream', () => ({
  streamAssistantChat: vi.fn(async (body: AssistantChatBody, onEvent: (e: AssistantStreamEvent) => void) => {
    h.calls.push(body);
    for (const e of h.scripts.shift() ?? []) onEvent(e as AssistantStreamEvent);
  }),
}));

import { createI18nInstance } from '@/i18n';
import en from '@/i18n/locales/en-us/interface/assistant.json';
import type { AssistantChatBody } from '@/lib/assistant/stream';
import type { AssistantStreamEvent } from '@/schemas/assistant';
import { useStudioStore } from '@/lib/studioStore';
import type { StudioAsset } from '@/lib/studioTypes';
import { STUDIO_FIXTURE_ASSETS, studioFixture } from '@/lib/assistant/ops/studioFixture';
import { createStudioAdapter } from '@/lib/assistant/adapters/studio';

import CopilotPanel, { buildBudget, COPILOT_STARTERS } from './copilot-panel';

const store = () => useStudioStore.getState();
const t = (key: string, vars?: Record<string, unknown>) => (vars ? `${key}${JSON.stringify(vars)}` : key);

const CAPS = {
  enabled: true as const,
  guide: { enabled: true },
  copilot: { enabled: true, surfaces: ['studio'], signedInOnly: true, editSurfaces: ['studio'] },
  turns: { limit: 50, remaining: 40, resetsAt: '' },
  costs: { plan: 3, buildStep: 1 },
  frames: true,
  maxFrameBytes: 307200,
  maxMessageChars: 4000,
  spendCapReached: false,
};

const meta = { type: 'meta', conversationId: '00000000-0000-0000-0000-000000000001', turnId: '00000000-0000-0000-0000-0000000000aa', model: 'm' };
const PLAN = '1. Put the sunset clip at the end of the video track\n2. Add a title at the start\n3. Add a marker at 5 s';
const planTurn = [meta, { type: 'delta', text: PLAN }, { type: 'done' }];
const STEP_OPS = [
  [{ op: 'add_clip', assetId: 'broll' }],
  [{ op: 'add_title', template: 'title', lines: ['Summer'], start: 0, duration: 3 }],
  [{ op: 'add_marker', at: 5, label: 'beat' }],
];
const stepTurn = (n: number, ops: unknown[] = STEP_OPS[n - 1]) => [meta, { type: 'delta', text: `Step ${n}.` }, { type: 'edits', callId: `s${n}`, summary: `Step ${n}`, ops }, { type: 'done', awaiting: 'edit_result' }];
const confirm = (n: number) => [meta, { type: 'delta', text: `Step ${n} is done.` }, { type: 'done' }];

function load() {
  store().closeProject();
  store().loadProject(studioFixture());
  store().setAssets(
    [
      ...Object.entries(STUDIO_FIXTURE_ASSETS).map(([id, a]) => ({ id, name: a.name, kind: a.mediaKind, len: a.durationSeconds })),
      { id: 'broll', name: 'sunset.mp4', kind: 'video' as const, len: 8 },
    ].map((a) => ({ id: a.id, projectId: 'proj-1', originalFileName: a.name, s3KeyOriginal: a.id, s3KeyProxy: `${a.id}-proxy`, mediaKind: a.kind, durationSeconds: a.len, hasAudio: a.kind !== 'image', probeJson: {}, createdAt: '' }) as StudioAsset),
  );
}

function renderPanel(caps = CAPS) {
  const exportSpy = vi.fn();
  const adapter = createStudioAdapter({
    store: useStudioStore,
    t,
    captureFrame: async () => null,
    projectId: () => 'proj-1',
    onGenerateCaptions: vi.fn(),
    onDeriveAudio: vi.fn(),
    onVoiceover: vi.fn(),
    onExport: exportSpy,
    onOpenTool: vi.fn(),
  });
  const i18n = createI18nInstance('en-US');
  i18n.addResourceBundle('en-US', 'interface', en, true, true);
  const track = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <I18nextProvider i18n={i18n}>
        <CopilotPanel adapter={adapter} capabilities={caps} signedIn tier="premium" track={track} onClose={() => {}} loadCapabilities={async () => null} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return { track, exportSpy };
}

async function plan() {
  fireEvent.change(screen.getByTestId('copilot-input'), { target: { value: 'make a 20-second cut with a title' } });
  await act(async () => {
    fireEvent.click(screen.getByTestId('copilot-plan-button'));
  });
  await screen.findByTestId('copilot-plan');
}
async function build() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('copilot-build'));
  });
}
const events = (track: ReturnType<typeof vi.fn>, name: string) => track.mock.calls.filter((c) => c[0] === name).map((c) => c[1]);

beforeEach(() => {
  h.calls = [];
  h.scripts = [];
  localStorage.clear();
  load();
});
afterEach(() => {
  cleanup();
  store().closeProject();
});

describe('Build it (MM210)', () => {
  it('shows the steps and the edits they spend before it starts, from capabilities', async () => {
    h.scripts.push(planTurn);
    renderPanel();
    await plan();
    expect(h.calls[0].plan).toBe(true);
    expect(screen.getByTestId('copilot-build-cost').textContent).toBe('3 steps, 3 edits from today’s allowance (the plan is already paid for).');
    expect(screen.queryByTestId('copilot-build-capped')).toBeNull();
    // The plan box offers Build it instead of "Do all steps" in an editor that builds.
    expect(screen.queryByText('Do all steps')).toBeNull();
  });

  it('runs three steps as three undo entries, then "Undo the whole build" restores the document exactly', async () => {
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2), confirm(2), stepTurn(3), confirm(3));
    const { track, exportSpy } = renderPanel();
    await plan();
    const before = JSON.stringify(store().project);
    const pastBefore = store().past.length;
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('completed'));

    // Each step: a message with buildStep and a fresh digest, then its (uncharged) verify round.
    const steps = h.calls.slice(1);
    expect(steps.map((b) => [b.message ? 'msg' : 'result', b.buildStep])).toEqual([
      ['msg', { index: 1, total: 3 }],
      ['result', { index: 1, total: 3 }],
      ['msg', { index: 2, total: 3 }],
      ['result', { index: 2, total: 3 }],
      ['msg', { index: 3, total: 3 }],
      ['result', { index: 3, total: 3 }],
    ]);
    expect(steps[0].message?.text).toBe('Do step 1: Put the sunset clip at the end of the video track');
    // The second step's digest was read after the first landed (the sunset clip is on the timeline).
    expect(steps[0].context?.digest).not.toContain('sunset.mp4" · 8s · used');
    expect(steps[2].context?.digest).toContain('sunset.mp4" · 8s · used');

    expect(store().past.length).toBe(pastBefore + 3);
    expect(store().undoLabel()).toBe('Medi|Step 3');
    expect(screen.getAllByTestId('copilot-edit')).toHaveLength(3);
    expect(events(track, 'assistant_build_started')).toEqual([{ surface: 'studio', steps_bucket: '2-3', capped: false, auto_apply: true }]);
    expect(events(track, 'assistant_build_completed')).toEqual([{ surface: 'studio', steps_bucket: '2-3', done_bucket: '2-3', outcome: 'completed' }]);

    // "Next: export" is a button; nothing starts on its own.
    expect(exportSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('copilot-build-export'));
    await waitFor(() => expect(exportSpy).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('copilot-build-undo'));
    expect(JSON.stringify(store().project)).toBe(before);
    expect(store().past.length).toBe(pastBefore);
    expect(screen.getByTestId('copilot-build-undone')).toBeTruthy();
    expect(screen.queryByTestId('copilot-build-undo')).toBeNull();
    expect(screen.getAllByTestId('copilot-edit').every((e) => e.getAttribute('data-undone') === 'true')).toBe(true);
    expect(events(track, 'assistant_edits_undone')).toHaveLength(3);
  });

  it('a failing second step stops the build with a plain message; the first step stays and can be undone', async () => {
    const bad = [{ op: 'add_clip', assetId: 'drone-shot' }];
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2, bad), [meta, { type: 'delta', text: 'That file is not in your bin.' }, { type: 'done' }], stepTurn(3), confirm(3));
    const { track } = renderPanel();
    await plan();
    const before = JSON.stringify(store().project);
    const pastBefore = store().past.length;
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('step_failed'));
    expect(screen.getByTestId('copilot-build-card').textContent).toContain('Step 2 of 3 could not be done, so the build stopped there.');
    // Step 3 never went out.
    expect(h.calls.filter((b) => b.message && b.buildStep?.index === 3)).toHaveLength(0);
    expect(h.calls[h.calls.length - 1].editResult).toMatchObject({ callId: 's2', applied: false });
    expect(store().past.length).toBe(pastBefore + 1);
    expect(events(track, 'assistant_build_completed')).toEqual([{ surface: 'studio', steps_bucket: '2-3', done_bucket: '1', outcome: 'step_failed' }]);
    fireEvent.click(screen.getByTestId('copilot-build-undo'));
    expect(JSON.stringify(store().project)).toBe(before);
  });

  it('a step answered with words only (no edit) also stops the build', async () => {
    h.scripts.push(planTurn, stepTurn(1), confirm(1), [meta, { type: 'delta', text: 'There is no music file in your bin, so I cannot add music.' }, { type: 'done' }]);
    renderPanel();
    await plan();
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('step_failed'));
    expect(h.calls.filter((b) => b.message && b.buildStep)).toHaveLength(2);
  });

  it('with auto-apply off each step waits for Apply, and Discard ends the build', async () => {
    localStorage.setItem('mm-medi-auto-apply-v1', 'off');
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2), [meta, { type: 'delta', text: 'Left it out.' }, { type: 'done' }]);
    const { track } = renderPanel();
    await plan();
    const pastBefore = store().past.length;
    await build();
    await screen.findByTestId('copilot-staged');
    expect(screen.getByTestId('copilot-build-running').textContent).toContain('Step 1 of 3 is waiting for Apply');
    expect(store().past.length).toBe(pastBefore);
    expect(h.calls.filter((b) => b.message && b.buildStep)).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByTestId('copilot-staged-apply'));
    });
    await waitFor(() => expect(h.calls.filter((b) => b.message && b.buildStep)).toHaveLength(2));
    expect(store().past.length).toBe(pastBefore + 1);
    await waitFor(() => expect(screen.getAllByTestId('copilot-staged').some((x) => x.getAttribute('data-state') === 'pending')).toBe(true));
    const pendingCard = screen.getAllByTestId('copilot-staged').find((x) => x.getAttribute('data-state') === 'pending')!;
    await act(async () => {
      fireEvent.click(pendingCard.querySelector('[data-testid="copilot-staged-discard"]')!);
    });
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('discarded'));
    expect(store().past.length).toBe(pastBefore + 1);
    expect(events(track, 'assistant_build_started')[0]).toMatchObject({ auto_apply: false });
  });

  it('a plan longer than today’s edits is offered up to that point', async () => {
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2), confirm(2));
    const { track } = renderPanel({ ...CAPS, turns: { limit: 5, remaining: 2, resetsAt: '' } });
    await plan();
    expect(screen.getByTestId('copilot-build-cost').textContent).toBe('3 steps, 2 edits from today’s allowance (the plan is already paid for).');
    expect(screen.getByTestId('copilot-build-capped').textContent).toBe('You have 2 edits left today, so the build runs up to step 2.');
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('completed'));
    expect(h.calls.filter((b) => b.message && b.buildStep).map((b) => b.buildStep)).toEqual([
      { index: 1, total: 2 },
      { index: 2, total: 2 },
    ]);
    expect(events(track, 'assistant_build_started')[0]).toMatchObject({ capped: true });
  });

  it('"Undo the whole build" is gone once the user edits after the build (their work is never undone)', async () => {
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2), confirm(2), stepTurn(3), confirm(3));
    renderPanel();
    await plan();
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('completed'));
    await act(async () => {
      store().addMarker(19);
    });
    // Any re-render reads the history again.
    fireEvent.change(screen.getByTestId('copilot-input'), { target: { value: 'x' } });
    expect(screen.queryByTestId('copilot-build-undo')).toBeNull();
  });

  it('an API without build pricing keeps "Do all steps" (nothing is priced without a cost)', async () => {
    h.scripts.push(planTurn);
    const older: Partial<typeof CAPS> = { ...CAPS };
    delete older.costs;
    renderPanel(older as typeof CAPS);
    await plan();
    expect(screen.queryByTestId('copilot-build')).toBeNull();
    expect(screen.getByText('Do all steps')).toBeTruthy();
  });

  it('the "Build a short cut" starter asks for a plan', async () => {
    expect(COPILOT_STARTERS.studio).toContain('buildCut');
    h.scripts.push(planTurn);
    renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByTestId('copilot-starter-plan'));
    });
    expect(h.calls[0]).toMatchObject({ plan: true, message: { text: 'Build a short cut' } });
  });
});

describe('Build it at no extra cost (MM210, the default: costs.buildStep 0)', () => {
  const FREE = { ...CAPS, costs: { plan: 3, buildStep: 0 } };

  it('says the steps cost nothing extra, never "0 edits", and today’s edits do not cap the build', async () => {
    h.scripts.push(planTurn, stepTurn(1), confirm(1), stepTurn(2), confirm(2), stepTurn(3), confirm(3));
    renderPanel({ ...FREE, turns: { limit: 5, remaining: 1, resetsAt: '' } });
    await plan();
    expect(screen.getByTestId('copilot-build-cost').textContent).toBe('Build it runs these 3 steps at no extra cost (the plan is already paid for).');
    expect(screen.getByTestId('copilot-build-cost').textContent).not.toMatch(/0 edits/);
    expect(screen.queryByTestId('copilot-build-capped')).toBeNull();
    expect(screen.queryByTestId('copilot-build-none')).toBeNull();
    await build();
    await waitFor(() => expect(screen.getByTestId('copilot-build-card').getAttribute('data-status')).toBe('completed'));
    expect(h.calls.filter((b) => b.message && b.buildStep)).toHaveLength(3);
  });

  it('even with no edits left today the free build can start', async () => {
    h.scripts.push(planTurn);
    renderPanel({ ...FREE, turns: { limit: 5, remaining: 0, resetsAt: '' } });
    await plan();
    expect((screen.getByTestId('copilot-build') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('buildBudget', () => {
  it('runs every step it can afford at the API’s cost per step', () => {
    expect(buildBudget(3, 1, 40)).toEqual({ runs: 3, edits: 3, capped: false });
    expect(buildBudget(5, 1, 2)).toEqual({ runs: 2, edits: 2, capped: true });
    expect(buildBudget(5, 2, 5)).toEqual({ runs: 2, edits: 4, capped: true });
    expect(buildBudget(4, 1, 0)).toEqual({ runs: 0, edits: 0, capped: true });
    expect(buildBudget(4, 1, null)).toEqual({ runs: 4, edits: 4, capped: false });
    expect(buildBudget(4, 1, -1)).toEqual({ runs: 4, edits: 4, capped: false });
    expect(buildBudget(25, 1, null)).toEqual({ runs: 20, edits: 20, capped: true });
    expect(buildBudget(3, 0, 0)).toEqual({ runs: 3, edits: 0, capped: false });
    expect(buildBudget(25, 0, 2)).toEqual({ runs: 20, edits: 0, capped: true });
  });
});
