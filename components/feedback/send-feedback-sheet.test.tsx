import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';

import en from '@/i18n/locales/en-us/interface/components.json';
import { resetFeedbackApiForTests } from '@/lib/feedback/api';
import { GENERAL_DRAFT_KEY } from '@/lib/feedback/rules';

const track = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ current: null as null | { user: { uid: string } | null } }));

vi.mock('next/navigation', () => ({ usePathname: () => '/de/tools/compress-video', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: fetchMock }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => auth.current }));
vi.mock('@/lib/useMediaQuery', () => ({ useMediaQuery: () => false }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
    },
    dir: 'ltr',
    language: { code: 'de-DE' },
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  analytics: { track },
}));

import { SendFeedbackSheet } from './send-feedback-sheet';

let posted: Record<string, unknown>[] = [];
let status = 201;

beforeEach(() => {
  resetFeedbackApiForTests();
  window.sessionStorage.clear();
  auth.current = { user: null };
  posted = [];
  status = 201;
  track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init: RequestInit = {}) => {
    posted.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(status === 201 ? { id: 'g1' } : { error: 'rate_limited' }), { status });
  });
});
afterEach(() => cleanup());

function Harness({ entry = 'footer' as const }: { entry?: 'footer' | 'account' }) {
  const [open, setOpen] = React.useState(true);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <button type="button" onClick={() => setOpen(true)}>reopen</button>
      <SendFeedbackSheet open={open} onOpenChange={setOpen} entry={entry} />
    </QueryClientProvider>
  );
}

const textBox = () => screen.getByLabelText('Your feedback') as HTMLTextAreaElement;

describe('SendFeedbackSheet', () => {
  it('opens with Idea selected, shows "Sent from" and emits general_feedback_opened', async () => {
    render(<Harness />);
    expect(await screen.findByText('Sent from: /tools/compress-video')).toBeTruthy();
    expect((screen.getByRole('radio', { name: 'Idea' }) as HTMLInputElement).checked).toBe(true);
    expect(track.mock.calls.filter((c) => c[0] === 'general_feedback_opened')[0][1]).toEqual({ entry: 'footer' });
  });

  it('validates 10 characters before sending', async () => {
    render(<Harness />);
    fireEvent.change(await screen.findByLabelText('Your feedback'), { target: { value: 'too   short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    // 'too short' is 9 characters once whitespace is collapsed.
    expect(await screen.findByText('Write at least 10 characters.')).toBeTruthy();
    expect(posted).toHaveLength(0);
  });

  it('keeps the draft in sessionStorage across closing and reopening, clears it on send', async () => {
    render(<Harness />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Problem' }));
    fireEvent.change(textBox(), { target: { value: 'The export button does nothing' } });
    expect(JSON.parse(window.sessionStorage.getItem(GENERAL_DRAFT_KEY)!)).toMatchObject({ kind: 'problem', text: 'The export button does nothing' });
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByLabelText('Your feedback')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'reopen' }));
    expect((await screen.findByLabelText('Your feedback') as HTMLTextAreaElement).value).toBe('The export button does nothing');
    expect((screen.getByRole('radio', { name: 'Problem' }) as HTMLInputElement).checked).toBe(true);

    fireEvent.change(screen.getByLabelText("Email (optional, if you'd like a reply)"), { target: { value: 'me@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByTestId('send-feedback-sent')).toBeTruthy();
    expect(posted[0]).toEqual({
      general_kind: 'problem', body: 'The export button does nothing', reply_email: 'me@example.com',
      page_path: '/tools/compress-video', locale: 'de-DE', surface: 'footer', website: '',
    });
    expect(window.sessionStorage.getItem(GENERAL_DRAFT_KEY)).toBeNull();
    const sent = track.mock.calls.filter((c) => c[0] === 'general_feedback_sent')[0][1];
    expect(sent).toEqual({ entry: 'footer', general_kind: 'problem', chars_bucket: '1-99' });
    expect(JSON.stringify(track.mock.calls)).not.toContain('export button');
    expect(JSON.stringify(track.mock.calls)).not.toContain('example.com');
    // Closes on the visitor's action, not a timer.
    await act(async () => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByTestId('send-feedback-sent')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByTestId('send-feedback-sent')).toBeNull());
  });

  it('signed-in accounts get no email field and never send one', async () => {
    auth.current = { user: { uid: 'u1' } };
    render(<Harness entry="account" />);
    fireEvent.change(await screen.findByLabelText('Your feedback'), { target: { value: 'Please add WebP to GIF' } });
    expect(screen.queryByLabelText("Email (optional, if you'd like a reply)")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await screen.findByTestId('send-feedback-sent');
    expect(posted[0]).not.toHaveProperty('reply_email');
    expect(posted[0].surface).toBe('account');
  });

  it('a 429 says so and keeps the draft', async () => {
    status = 429;
    render(<Harness />);
    fireEvent.change(await screen.findByLabelText('Your feedback'), { target: { value: 'One more idea for you' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    expect(await screen.findByText("That's a lot of feedback for one hour. Try again a little later.")).toBeTruthy();
    expect(window.sessionStorage.getItem(GENERAL_DRAFT_KEY)).not.toBeNull();
  });
});
