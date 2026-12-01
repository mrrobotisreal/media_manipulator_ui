import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';

import en from '@/i18n/locales/en-us/interface/components.json';
import { resetFeedbackApiForTests } from '@/lib/feedback/api';
import { ReviewIdentityContext, type ReviewIdentity } from '@/lib/reviews/queries';
import { ReviewToolContext } from '@/lib/reviews/toolContext';

const track = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const path = vi.hoisted(() => ({ current: '/tools/remove-background-from-image' }));

vi.mock('next/navigation', () => ({ usePathname: () => path.current, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: fetchMock }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));
vi.mock('@/lib/firebase', () => ({ onAuthStateChange: () => () => undefined }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
    },
    dir: 'ltr',
    language: { code: 'en-US' },
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  analytics: { track },
}));

import { ResultFeedbackLine } from './result-feedback-line';
import { FailedJobFeedback } from './failed-job-feedback';

type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let stored: Record<string, unknown> | null = null;
let getStatus = 200;
let putStatus = 200;
let routesOff = false;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const record = (over: Record<string, unknown>) => ({
  id: 'f1', kind: 'result', job_id: 'job_1', verdict: null, reasons: [], body: null, reply_email: null,
  tool: 'ai_remove_background', surface: 'result', locale: 'en-us', created_at: '', updated_at: '', ...over,
});

beforeEach(() => {
  resetFeedbackApiForTests();
  window.sessionStorage.clear();
  path.current = '/tools/remove-background-from-image';
  calls = [];
  stored = null;
  getStatus = 200;
  putStatus = 200;
  routesOff = false;
  track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method, body });
    if (routesOff) return new Response('404 page not found', { status: 404 });
    if (method === 'GET') return getStatus === 200 ? json(200, { feedback: stored }) : json(getStatus, { error: 'Job not found' });
    if (putStatus !== 200) return json(putStatus, { error: 'feedback_unavailable' });
    const prev = stored as { verdict?: string; reasons?: string[] } | null;
    const reasons = body!.reasons ?? (prev && prev.verdict === body!.verdict ? prev.reasons : []);
    stored = record({ ...(stored ?? {}), ...body, reasons });
    return json(200, stored);
  });
});
afterEach(() => cleanup());

const GUEST: ReviewIdentity = { ready: true, uid: null, verified: false, name: null, tier: null, openSignIn: null };
const MEMBER: ReviewIdentity = { ready: true, uid: 'u1', verified: true, name: 'M', tier: 'free', openSignIn: null };

function mount(ui: React.ReactElement, identity: ReviewIdentity = GUEST) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ReviewIdentityContext.Provider value={identity}>
        <ReviewToolContext.Provider value={{ tool: 'remove-background-from-image', name: 'Remove background' }}>{ui}</ReviewToolContext.Provider>
      </ReviewIdentityContext.Provider>
    </QueryClientProvider>,
  );
}

const puts = () => calls.filter((c) => c.method === 'PUT');
const events = (name: string) => track.mock.calls.filter((c) => c[0] === name);

describe('ResultFeedbackLine visibility', () => {
  it('renders the question and two 44px toggle buttons on a fresh result', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    expect(await screen.findByText('How did this turn out?')).toBeTruthy();
    const up = screen.getByRole('button', { name: 'Good result' });
    expect(up.getAttribute('aria-pressed')).toBe('false');
    expect(up.className).toContain('size-11');
    expect(screen.getByRole('button', { name: 'Bad result' })).toBeTruthy();
  });

  it.each([
    ['readOnly', { readOnly: true }, '/r/x'],
    ['history', { resultSurface: 'history' as const }, '/account'],
    ['shared', { resultSurface: 'shared' as const }, '/r/x'],
    ['/embed', {}, '/embed/content-studio'],
    ['/dr', {}, '/dr/docs'],
    ['/lab', {}, '/lab'],
  ])('never renders (or fetches) on %s', async (_, props, at) => {
    path.current = at;
    const { container } = mount(<ResultFeedbackLine jobId="job_1" {...props} />);
    await act(async () => undefined);
    expect(container.innerHTML).toBe('');
    expect(calls).toHaveLength(0);
  });

  it('hides when the API reports the feature off (FEEDBACK_ENABLED unset)', async () => {
    routesOff = true;
    const { container } = mount(<ResultFeedbackLine jobId="job_1" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => undefined);
    expect(container.innerHTML).toBe('');
  });

  it('hides for a job that is not the caller\'s', async () => {
    getStatus = 404;
    const { container } = mount(<ResultFeedbackLine jobId="job_1" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => undefined);
    expect(container.innerHTML).toBe('');
  });

  it('the review strip replaces the line on its result', async () => {
    const { rerender, container } = mount(<ResultFeedbackLine jobId="job_1" />);
    await screen.findByText('How did this turn out?');
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ResultFeedbackLine jobId="job_1" replaced />
      </QueryClientProvider>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('a reopened result shows the saved vote', async () => {
    stored = record({ verdict: 'up' });
    mount(<ResultFeedbackLine jobId="job_1" />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Good result' }).getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getByText('Thanks, glad it worked.')).toBeTruthy();
  });
});

describe('ResultFeedbackLine voting', () => {
  it('👍 saves at once (optimistic), thanks, and offers a note', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const impl = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (init.method === 'PUT') await gate;
      return impl(url, init);
    });
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Good result' }));
    // Pressed before the server answers.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Good result' }).getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getAllByText('Thanks, glad it worked.').length).toBeGreaterThan(0);
    expect(events('result_feedback_given')).toHaveLength(0);
    await act(async () => release());
    await waitFor(() => expect(events('result_feedback_given')).toHaveLength(1));
    expect(puts()[0].body).toEqual({ verdict: 'up', surface: 'result', locale: 'en-US' });
    const [, props, opts] = events('result_feedback_given')[0];
    expect(props).toEqual({ surface: 'result', verdict: 'up', tool_family: 'ai_image', changed: false });
    expect(opts).toMatchObject({ tool_slug: 'remove-background-from-image', feature: 'feedback' });
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    expect(await screen.findByLabelText('Anything else? Only the Media Manipulator team sees this.')).toBeTruthy();
  });

  it('👎 expands the AI image reason chips; Send PATCHes reasons + note', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bad result' }));
    expect(await screen.findByText('What went wrong? (pick any)')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'What went wrong? (pick any)' });
    const chips = Array.from(group.querySelectorAll('button')).map((b) => b.textContent);
    expect(chips).toEqual([
      'Quality worse than expected', 'Not what I expected', 'Too slow', 'Wrong format or settings', 'Visible artifacts or bad edges', 'Other',
    ]);
    const chip = screen.getByRole('button', { name: 'Visible artifacts or bad edges' });
    fireEvent.click(chip);
    expect(chip.getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(screen.getByLabelText('Anything else? Only the Media Manipulator team sees this.'), { target: { value: 'Halo around the hair' } });
    await waitFor(() => expect(puts()).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await waitFor(() => expect(screen.getByTestId('feedback-line').getAttribute('data-phase')).toBe('sent'));
    expect(puts()[1].body).toEqual({ verdict: 'down', surface: 'result', locale: 'en-US', body: 'Halo around the hair', reasons: ['artifacts'] });
    const [, detailed] = events('result_feedback_detailed')[0];
    expect(detailed).toEqual({ surface: 'result', verdict: 'down', reasons_count: 1, has_text: true, chars_bucket: '1-99' });
    expect(JSON.stringify(track.mock.calls)).not.toContain('Halo');
    expect(JSON.stringify(track.mock.calls)).not.toContain('artifacts');
  });

  it('the vote can change: changed=true, reasons reset', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bad result' }));
    await waitFor(() => expect(events('result_feedback_given')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: 'Good result' }));
    await waitFor(() => expect(events('result_feedback_given')).toHaveLength(2));
    expect(events('result_feedback_given')[1][1]).toMatchObject({ verdict: 'up', changed: true });
    expect(screen.getByRole('button', { name: 'Bad result' }).getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText('What went wrong? (pick any)')).toBeNull();
  });

  it('Skip keeps the bare 👎', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bad result' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(screen.queryByText('What went wrong? (pick any)')).toBeNull();
    expect(screen.getByRole('button', { name: 'Bad result' }).getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(puts()).toHaveLength(1));
  });

  it('a refused save rolls the vote back', async () => {
    putStatus = 503;
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Good result' }));
    expect(await screen.findByText("That didn't save. Try again in a moment.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Good result' }).getAttribute('aria-pressed')).toBe('false');
    expect(events('result_feedback_given')).toHaveLength(0);
  });

  it('the reply email is for guests only', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bad result' }));
    expect(await screen.findByLabelText("Email (optional, if you'd like a reply)")).toBeTruthy();
    cleanup();
    mount(<ResultFeedbackLine jobId="job_1" />, MEMBER);
    fireEvent.click(await screen.findByRole('button', { name: 'Bad result' }));
    await screen.findByText('What went wrong? (pick any)');
    expect(screen.queryByLabelText("Email (optional, if you'd like a reply)")).toBeNull();
  });

  it('carries data-track names with the catalog event as data-track-via', async () => {
    mount(<ResultFeedbackLine jobId="job_1" />);
    const up = await screen.findByRole('button', { name: 'Good result' });
    expect(up.getAttribute('data-track')).toBe('feedback.result:up');
    expect(up.getAttribute('data-track-via')).toBe('result_feedback_given');
  });
});

describe('FailedJobFeedback', () => {
  it('opens "Tell us what happened" with the failed set and saves verdict failed', async () => {
    mount(<FailedJobFeedback jobId="job_1" tool="compress-video" />);
    const toggle = await screen.findByRole('button', { name: 'Tell us what happened' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const group = screen.getByRole('group', { name: 'What happened? (pick any)' });
    expect(Array.from(group.querySelectorAll('button')).map((b) => b.textContent)).toEqual([
      'It failed on my file', 'It took too long', "The error message didn't help", 'Other',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'It took too long' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await screen.findByText('Thanks, this goes straight to the team.');
    expect(puts()[0].body).toEqual({ verdict: 'failed', surface: 'failed', locale: 'en-US', body: '', reasons: ['too_long'] });
    expect(events('result_feedback_given')[0][1]).toEqual({ surface: 'failed', verdict: 'failed', tool_family: 'standard', changed: false });
    expect(events('result_feedback_given')[0][2]).toMatchObject({ tool_slug: 'compress-video' });
    expect(events('result_feedback_detailed')[0][1]).toMatchObject({ reasons_count: 1, has_text: false, chars_bucket: '0' });
  });

  it('hides when feedback is off', async () => {
    routesOff = true;
    const { container } = mount(<FailedJobFeedback jobId="job_1" />);
    await waitFor(() => expect(calls).toHaveLength(1));
    await act(async () => undefined);
    expect(container.innerHTML).toBe('');
  });

  it('an answered failed job shows the thanks line', async () => {
    stored = record({ verdict: 'failed' });
    mount(<FailedJobFeedback jobId="job_1" />);
    expect(await screen.findByText('Thanks, this goes straight to the team.')).toBeTruthy();
  });
});
