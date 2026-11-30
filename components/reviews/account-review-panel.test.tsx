import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';

import components from '@/i18n/locales/en-us/interface/components.json';
import pages from '@/i18n/locales/en-us/interface/pages.json';

const track = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({
  current: {
    loading: false,
    tier: 'free',
    emailVerified: true as boolean | null,
    user: { uid: 'u1', displayName: 'Mitch Wintrow', emailVerified: true } as { uid: string; displayName: string; emailVerified: boolean } | null,
    openAuth: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ usePathname: () => '/account', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { getHistory: () => [], success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: fetchMock }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => auth.current }));
vi.mock('@/lib/firebase', () => ({ onAuthStateChange: () => () => undefined }));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], components);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
    },
    dir: 'ltr',
    language: { code: 'en-US' },
    formatDate: () => 'Nov 2026',
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics')>()), analytics: { track } }));

import { AccountReviewPanel } from './account-review-panel';

const copy = pages.account.review;
const REVIEW = {
  id: 'r1', rating: 4, body: 'Turned a shaky phone clip into something I could post.', locale: 'en-us', tool: 'stabilize-video', job_id: null,
  display_mode: 'name_initial', display_name: 'Mitch W.', role: 'Hobbyist', tier_at_submit: 'pro', consent_public: true,
  status: 'pending', reject_reason: null, featured: false, source: 'result', created_at: '2026-11-29T00:00:00Z',
  updated_at: '2026-11-29T00:00:00Z', edited_at: null,
};
const me = (review: unknown, completed = 3) => ({
  review,
  prompt: { eligible: false, reason: review ? 'has_review' : 'not_qualified', next_eligible_at: null },
  qualification: { completed_jobs: completed, distinct_days: 1, account_age_hours: 10 },
});

type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let meStatus = 200;
let meBody: unknown = me(null);

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  calls = [];
  meStatus = 200;
  meBody = me(null);
  track.mockClear();
  auth.current = { ...auth.current, emailVerified: true, user: { uid: 'u1', displayName: 'Mitch Wintrow', emailVerified: true } };
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(String(init.body)) : null });
    if (method === 'GET') return new Response(JSON.stringify(meStatus === 404 ? {} : meBody), { status: meStatus });
    if (method === 'PUT') return new Response(JSON.stringify({ ...REVIEW, ...(JSON.parse(String(init.body))), status: 'pending' }), { status: 200 });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  });
});
afterEach(cleanup);

function Host(props: Partial<React.ComponentProps<typeof AccountReviewPanel>>) {
  const [qc] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return (
    <QueryClientProvider client={qc}>
      <AccountReviewPanel copy={copy} toolNames={{ 'stabilize-video': 'Stabilize Video' }} {...props} />
    </QueryClientProvider>
  );
}

const eventsNamed = (name: string) => track.mock.calls.filter((c) => c[0] === name).map((c) => c[1]);

describe('AccountReviewPanel', () => {
  it('renders nothing while the review routes are off (404)', async () => {
    meStatus = 404;
    const { container } = render(<Host />);
    await waitFor(() => expect(calls.length).toBe(1));
    await new Promise((r) => setTimeout(r, 10));
    expect(container.textContent).toBe('');
  });

  it('without a review: an invitation and Write a review, which opens the composer (source account)', async () => {
    render(<Host />);
    expect(await screen.findByText(copy.inviteBody)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.write }));
    fireEvent.click(screen.getByRole('radio', { name: components.reviews.prompt.starLabels['5'] }), { detail: 1 });
    fireEvent.change(await screen.findByLabelText(components.reviews.composer.promptHigh), { target: { value: 'Clean results every single time I use it.' } });
    fireEvent.click(screen.getByRole('button', { name: components.reviews.composer.post }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    expect(calls.find((c) => c.method === 'PUT')!.body).toMatchObject({ source: 'account', rating: 5 });
    expect(eventsNamed('review_star_selected')).toEqual([{ surface: 'account', rating: 5 }]);
    // Passive surface: never a prompt event.
    expect(calls.some((c) => c.url.endsWith('/prompt-events'))).toBe(false);
  });

  it('pending: the card, "Waiting for approval", Edit and Delete', async () => {
    meBody = me(REVIEW);
    render(<Host />);
    expect(await screen.findByText(REVIEW.body)).toBeTruthy();
    expect(screen.getByText('Mitch W.')).toBeTruthy();
    expect(screen.getByText('Stabilize Video')).toBeTruthy();
    expect(screen.getByText('Pro')).toBeTruthy();
    expect(screen.getByText(components.reviews.status.pending)).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.edit })).toBeTruthy();
    expect(screen.getByRole('button', { name: copy.delete })).toBeTruthy();
  });

  it('approved + featured, rejected with its reason, and private feedback status lines', async () => {
    meBody = me({ ...REVIEW, status: 'approved', featured: true });
    render(<Host />);
    expect(await screen.findByText(components.reviews.status.featured)).toBeTruthy();
    cleanup();
    meBody = me({ ...REVIEW, status: 'rejected', reject_reason: 'personal_info' });
    render(<Host />);
    expect(await screen.findByText('Not published: it shares personal information')).toBeTruthy();
    expect(screen.getByRole('button', { name: components.reviews.status.resubmit })).toBeTruthy();
    cleanup();
    meBody = me({ ...REVIEW, status: 'private', consent_public: false, body: null });
    render(<Host />);
    expect(await screen.findByText(components.reviews.status.private)).toBeTruthy();
    expect(screen.getByText(copy.card.starsOnly)).toBeTruthy();
  });

  it('Edit prefills the review and posts it as an edit', async () => {
    meBody = me(REVIEW);
    render(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: copy.edit }));
    const text = (await screen.findByLabelText(components.reviews.composer.promptHigh)) as HTMLTextAreaElement;
    expect(text.value).toBe(REVIEW.body);
    fireEvent.click(screen.getByRole('button', { name: components.reviews.composer.post }));
    await waitFor(() => expect(eventsNamed('review_submitted')).toHaveLength(1));
    expect(eventsNamed('review_submitted')[0]).toMatchObject({ is_edit: true, surface: 'account', has_tool: true });
  });

  it('Delete asks first, then deletes and fires review_deleted with no props', async () => {
    meBody = me(REVIEW);
    render(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: copy.delete }));
    expect(await screen.findByText(copy.deleteTitle)).toBeTruthy();
    const confirm = screen.getAllByRole('button', { name: copy.deleteConfirm }).at(-1)!;
    fireEvent.click(confirm);
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    await waitFor(() => expect(eventsNamed('review_deleted')).toEqual([{}]));
    expect(await screen.findByText(copy.inviteBody)).toBeTruthy();
  });
});

describe('AccountReviewPanel: the ?review=1 deep link', () => {
  it('opens the composer directly with source link', async () => {
    render(<Host deepLink />);
    fireEvent.click(await screen.findByRole('radio', { name: components.reviews.prompt.starLabels['4'] }), { detail: 1 });
    fireEvent.click(await screen.findByRole('button', { name: components.reviews.composer.post }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ source: 'link', rating: 4 }));
  });

  it('with no completed job: an honest message, no composer', async () => {
    meBody = me(null, 0);
    render(<Host deepLink />);
    expect(await screen.findByText(copy.link.needsJobBody)).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('unverified: asks to verify and never reads the review', async () => {
    auth.current = { ...auth.current, emailVerified: false, user: { uid: 'u1', displayName: 'Mitch Wintrow', emailVerified: false } };
    render(<Host deepLink />);
    expect(await screen.findByText(copy.link.verifyBody)).toBeTruthy();
    expect(calls).toEqual([]);
  });
});
