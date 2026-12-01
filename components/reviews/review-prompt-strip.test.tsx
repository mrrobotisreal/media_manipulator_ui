import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';

import en from '@/i18n/locales/en-us/interface/components.json';
import { ReviewToolContext } from '@/lib/reviews/toolContext';
import { resetReviewPageGuardForTests } from '@/lib/reviews/pageGuard';
import { claimPostResultSlot, postResultSlotHolder, spendPostResultSlot } from '@/lib/prompts/postResultSlot';

const track = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const path = vi.hoisted(() => ({ current: '/tools/compress-video' }));
const toastHistory = vi.hoisted(() => ({ list: [] as Array<{ id: number; type?: string }> }));

vi.mock('next/navigation', () => ({ usePathname: () => path.current, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { getHistory: () => toastHistory.list, success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: fetchMock }));
vi.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({
    loading: false,
    tier: 'free',
    emailVerified: true,
    user: { uid: 'u1', displayName: 'Mitch Wintrow', emailVerified: true },
    openAuth: vi.fn(),
  }),
}));
vi.mock('@/lib/firebase', () => ({ onAuthStateChange: () => () => undefined }));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
    },
    dir: 'ltr',
    language: { code: 'en-US' },
    formatDate: () => 'Nov 2026',
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  analytics: { track },
  getTier: () => 'free',
}));

import { ReviewPromptStrip } from './review-prompt-strip';

const ME_ELIGIBLE = {
  review: null,
  prompt: { eligible: true, reason: 'ok', next_eligible_at: null },
  qualification: { completed_jobs: 5, distinct_days: 3, account_age_hours: 100 },
};
const SAVED = {
  id: 'r1', rating: 5, body: 'Great tool, the compressed file looks perfect.', locale: 'en-us', tool: 'compress-video', job_id: 'job_1',
  display_mode: 'name_initial', display_name: 'Mitch W.', role: null, tier_at_submit: 'free', consent_public: true,
  status: 'pending', reject_reason: null, featured: false, source: 'result', created_at: '2026-11-29T00:00:00Z',
  updated_at: '2026-11-29T00:00:00Z', edited_at: null,
};

type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let meBody: unknown = ME_ELIGIBLE;
let meStatus = 200;
let putStatus = 200;

const json = (status: number, body: unknown) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  resetReviewPageGuardForTests();
  toastHistory.list = [];
  path.current = '/tools/compress-video';
  calls = [];
  meBody = ME_ELIGIBLE;
  meStatus = 200;
  putStatus = 200;
  track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith('/reviews/me') && method === 'GET') return json(meStatus, meStatus === 404 ? { error: 'not found' } : meBody);
    if (url.endsWith('/reviews/me') && method === 'PUT') return putStatus === 200 ? json(200, SAVED) : json(putStatus, { error: 'boom' });
    if (url.endsWith('/reviews/prompt-events')) return new Response(null, { status: 204 });
    return json(404, {});
  });
});
afterEach(cleanup);

const onShown = vi.fn();

function Host({ trigger = false, readOnly = false, resultSurface }: { trigger?: boolean; readOnly?: boolean; resultSurface?: 'history' | 'tool_page' }) {
  const [qc] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <ReviewToolContext.Provider value={{ tool: 'compress-video', name: 'Compress Video' }}>
        <ReviewPromptStrip surface="result" trigger={trigger} jobId="job_1" readOnly={readOnly} resultSurface={resultSurface} onShown={onShown} />
      </ReviewToolContext.Provider>
    </QueryClientProvider>
  );
}

const eventsNamed = (name: string) => track.mock.calls.filter((c) => c[0] === name).map((c) => c[1]);
const promptEvents = () => calls.filter((c) => c.url.endsWith('/prompt-events')).map((c) => c.body);
const meFetched = () => waitFor(() => expect(calls.some((c) => c.url.endsWith('/reviews/me'))).toBe(true));

async function openStrip() {
  const view = render(<Host />);
  await meFetched();
  await waitFor(() => expect(postResultSlotHolder()).toEqual({ who: 'review', spent: false }));
  view.rerender(<Host trigger />);
  await screen.findByText(en.reviews.prompt.question);
  return view;
}

describe('ReviewPromptStrip: visibility', () => {
  it('stays closed before the moment, reserves the slot, then opens on the download', async () => {
    onShown.mockClear();
    const view = render(<Host />);
    await meFetched();
    await waitFor(() => expect(postResultSlotHolder()).toEqual({ who: 'review', spent: false }));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    // MM166: not shown yet, so the tool feedback line it replaces stays.
    expect(onShown).not.toHaveBeenCalled();
    // The upgrade nudge is now silent this session.
    expect(spendPostResultSlot('upgrade')).toBe(false);
    view.rerender(<Host trigger />);
    expect(await screen.findByRole('radiogroup')).toBeTruthy();
    expect(screen.getByTestId('review-strip').getAttribute('data-phase')).toBe('ask');
    // MM166: the host hears the strip opened, and hides the feedback line for this result.
    expect(onShown).toHaveBeenCalled();
    await waitFor(() => expect(promptEvents()).toEqual([{ action: 'shown', surface: 'result', job_id: 'job_1' }]));
    expect(eventsNamed('review_prompt_shown')).toEqual([{ surface: 'result', prompt_number: 1, tier: 'free' }]);
  });

  it('never renders on readOnly or history results, and never fetches there', async () => {
    render(<Host trigger readOnly />);
    cleanup();
    render(<Host trigger resultSurface="history" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    expect(calls).toEqual([]);
  });

  it('never renders on embed, /dr or /lab', async () => {
    for (const p of ['/embed/content-studio', '/dr/chat', '/lab']) {
      path.current = p;
      render(<Host trigger />);
      await new Promise((r) => setTimeout(r, 10));
      expect(screen.queryByTestId('review-strip')).toBeNull();
      cleanup();
    }
    expect(calls).toEqual([]);
  });

  it('hides everything when the routes are off (404)', async () => {
    meStatus = 404;
    render(<Host trigger />);
    await meFetched();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    expect(postResultSlotHolder()).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it('an ineligible account is never asked', async () => {
    meBody = { ...ME_ELIGIBLE, prompt: { eligible: false, reason: 'cooldown', next_eligible_at: null } };
    render(<Host trigger />);
    await meFetched();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    expect(promptEvents()).toEqual([]);
  });

  it('a page view that showed an error toast stays shut', async () => {
    const view = render(<Host />);
    await meFetched();
    toastHistory.list.push({ id: 9, type: 'error' });
    view.rerender(<Host trigger />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    expect(promptEvents()).toEqual([]);
  });

  it('an upgrade nudge already shown this session keeps it shut', async () => {
    expect(spendPostResultSlot('upgrade')).toBe(true);
    const view = render(<Host />);
    await meFetched();
    view.rerender(<Host trigger />);
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('review-strip')).toBeNull();
    expect(claimPostResultSlot('review')).toBe(false);
  });
});

describe('ReviewPromptStrip: answers', () => {
  it('"Not now" records not_now on the server and the dismissal event', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('button', { name: en.reviews.prompt.notNow }));
    await waitFor(() => expect(promptEvents().map((e) => e?.action)).toEqual(['shown', 'not_now']));
    expect(eventsNamed('review_prompt_dismissed')).toEqual([{ surface: 'result', action: 'not_now', prompt_number: 1 }]);
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('a star expands the composer in place, focuses the textarea and fires review_star_selected once', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['4'] }), { detail: 1 });
    const text = await screen.findByLabelText(en.reviews.composer.promptHigh);
    expect(screen.getByTestId('review-strip').getAttribute('data-phase')).toBe('compose');
    await waitFor(() => expect(document.activeElement).toBe(text));
    expect((text as HTMLTextAreaElement).placeholder).toBe('I used Compress Video to…');
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['5'] }), { detail: 1 });
    expect(eventsNamed('review_star_selected')).toEqual([{ surface: 'result', rating: 4 }]);
  });

  it('1-3 stars ask "What should we fix?" and offer support', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['2'] }), { detail: 1 });
    expect(await screen.findByLabelText(en.reviews.composer.promptLow)).toBeTruthy();
    const help = screen.getByRole('link', { name: en.reviews.composer.helpLink });
    expect(help.getAttribute('href')).toBe('/contact?subject=bug&tool=compress-video');
    fireEvent.click(help);
    expect(eventsNamed('review_help_clicked')).toEqual([{ rating: 2 }]);
  });

  it('posts a full review, then collapses to the posted line with Edit; payloads carry no text', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['5'] }), { detail: 1 });
    const words = 'Compressed my wedding film to a third of the size.';
    fireEvent.change(await screen.findByLabelText(en.reviews.composer.promptHigh), { target: { value: words } });
    fireEvent.change(screen.getByLabelText(en.reviews.composer.roleLabel), { target: { value: 'Wedding videographer' } });
    fireEvent.click(screen.getByRole('button', { name: en.reviews.composer.post }));
    expect(await screen.findByText(en.reviews.composer.posted)).toBeTruthy();
    expect(screen.getByRole('link', { name: en.reviews.composer.edit }).getAttribute('href')).toBe('/account?tab=profile&review=1');
    const put = calls.find((c) => c.method === 'PUT')!.body;
    expect(put).toEqual({
      rating: 5, body: words, role: 'Wedding videographer', tool: 'compress-video', job_id: 'job_1',
      display_mode: 'name_initial', consent_public: true, locale: 'en-us', source: 'result',
    });
    const submitted = eventsNamed('review_submitted');
    expect(submitted).toEqual([{ surface: 'result', rating: 5, has_text: true, consent_public: true, display_mode: 'name_initial', chars_bucket: '1-99', has_tool: true, is_edit: false }]);
    const everything = JSON.stringify(track.mock.calls);
    expect(everything).not.toContain('wedding film');
    expect(everything).not.toContain('Wedding videographer');
    expect(everything).not.toContain('Mitch');
    // Posted: the draft is gone.
    expect(window.sessionStorage.getItem('mm.reviewDraft')).toBeNull();
  });

  it('unchecked consent or star-only both post, as private feedback', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['4'] }), { detail: 1 });
    fireEvent.click(await screen.findByRole('checkbox', { name: en.reviews.composer.consent }));
    expect(screen.getByText(en.reviews.composer.privateNote)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: en.reviews.composer.post }));
    expect(await screen.findByText(en.reviews.composer.postedPrivate)).toBeTruthy();
    const put = calls.find((c) => c.method === 'PUT')!.body!;
    expect(put.consent_public).toBe(false);
    expect(put.body).toBeUndefined();
    expect(eventsNamed('review_submitted')[0]).toMatchObject({ has_text: false, consent_public: false, chars_bucket: '0' });
  });

  it('a too-short text is refused inline and nothing is sent', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['5'] }), { detail: 1 });
    fireEvent.change(await screen.findByLabelText(en.reviews.composer.promptHigh), { target: { value: 'Nice.' } });
    fireEvent.click(screen.getByRole('button', { name: en.reviews.composer.post }));
    expect(screen.getByRole('alert').textContent).toBe('Write at least 20 characters, or clear the text to post only your stars.');
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('a failed post keeps the text in the draft and says what to do', async () => {
    putStatus = 500;
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['5'] }), { detail: 1 });
    const words = 'This saved me an afternoon of fiddling with ffmpeg.';
    fireEvent.change(await screen.findByLabelText(en.reviews.composer.promptHigh), { target: { value: words } });
    fireEvent.click(screen.getByRole('button', { name: en.reviews.composer.post }));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(en.reviews.composer.errors.failed));
    expect(JSON.parse(window.sessionStorage.getItem('mm.reviewDraft')!)).toMatchObject({ text: words, rating: 5 });
    expect(eventsNamed('review_submitted')).toEqual([]);
  });

  it('Cancel after a star keeps the star as a private rating and records abandoned', async () => {
    await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['3'] }), { detail: 1 });
    const text = await screen.findByLabelText(en.reviews.composer.promptLow);
    fireEvent.keyDown(text, { key: 'Escape' });
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT')!.body!;
    expect(put).toMatchObject({ rating: 3, consent_public: false, source: 'result' });
    expect(put.body).toBeUndefined();
    expect(promptEvents().map((e) => e?.action)).toEqual(['shown', 'abandoned']);
    expect(eventsNamed('review_abandoned')).toEqual([{ surface: 'result', rating: 3 }]);
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('the draft survives a remount (sessionStorage) until it posts', async () => {
    const view = await openStrip();
    fireEvent.click(screen.getByRole('radio', { name: en.reviews.prompt.starLabels['5'] }), { detail: 1 });
    fireEvent.change(await screen.findByLabelText(en.reviews.composer.promptHigh), { target: { value: 'Half of my thoughts' } });
    await act(async () => view.unmount());
    expect(JSON.parse(window.sessionStorage.getItem('mm.reviewDraft')!)).toMatchObject({ text: 'Half of my thoughts' });
  });
});
