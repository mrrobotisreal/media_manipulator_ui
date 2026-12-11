import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as React from 'react';

import en from '@/i18n/locales/en-us/interface/components.json';

const track = vi.hoisted(() => vi.fn());
const fetchMock = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ current: null as null | { user: { uid: string; email: string | null } | null } }));
const path = vi.hoisted(() => ({ current: '/de' }));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean }) => {
    delete rest.prefetch;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));
vi.mock('next/navigation', () => ({ usePathname: () => path.current }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => auth.current }));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => `/de${p}` }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const k = key.replace(/^interface:/, '');
      const found = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, n: string) => String(opts?.[n] ?? ''));
    },
    dir: 'ltr',
    language: { code: 'de-DE' },
  }),
}));
vi.mock('@/lib/analytics', async (orig) => ({
  ...(await orig<typeof import('@/lib/analytics')>()),
  analytics: { track },
  getSessionId: () => 'sess-1',
}));

import { AppWaitlistForm } from './app-waitlist-form';
import { AppWaitlistFooterLine } from './app-waitlist-footer-line';

const s = en.appWaitlist;
let posted: Record<string, unknown>[] = [];
let answer: { status: number; body: unknown } = { status: 202, body: { status: 'accepted' } };

beforeEach(() => {
  auth.current = { user: null };
  path.current = '/de';
  posted = [];
  answer = { status: 202, body: { status: 'accepted' } };
  track.mockClear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url: string, init: RequestInit = {}) => {
    posted.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, '', '/');
});

function Harness({ placement = 'home' as const }: { placement?: 'home' | 'footer' }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <AppWaitlistForm placement={placement} lead={<p>{s.noteTitle}</p>} />
    </QueryClientProvider>
  );
}

const open = () => fireEvent.click(screen.getByRole('button', { name: s.notifyMe }));
const emailBox = () => screen.getByLabelText(s.emailLabel) as HTMLInputElement;
const send = () => fireEvent.click(screen.getByRole('button', { name: s.send }));
const allTracked = () => JSON.stringify(track.mock.calls);

describe('AppWaitlistForm (MM180)', () => {
  it('stays closed until "Notify me", then focuses the address and emits app_waitlist_opened', () => {
    render(<Harness />);
    expect(screen.queryByLabelText(s.emailLabel)).toBeNull();
    open();
    expect(document.activeElement).toBe(emailBox());
    expect((screen.getByRole('checkbox', { name: s.android }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: s.iphone }) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole('link', { name: s.privacyLink }).getAttribute('href')).toBe('/de/privacy-policy');
    expect(track).toHaveBeenCalledWith('app_waitlist_opened', { placement: 'home' }, { feature: 'app_waitlist' });
    expect(screen.queryByRole('button', { name: s.notifyMe })).toBeNull();
  });

  it('validates the address, then at least one phone, before sending anything', () => {
    render(<Harness />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'not-an-address' } });
    send();
    expect(screen.getByText(s.invalidEmail)).toBeTruthy();
    expect(emailBox().getAttribute('aria-invalid')).toBe('true');

    fireEvent.change(emailBox(), { target: { value: 'me@example.com' } });
    expect(screen.queryByText(s.invalidEmail)).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: s.android }));
    send();
    expect(screen.getByText(s.invalidPlatforms)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(track.mock.calls.some((c) => c[0] === 'app_waitlist_sent')).toBe(false);
  });

  it('sends, says "check your inbox to confirm" and never puts the address in analytics', async () => {
    render(<Harness placement="footer" />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'Someone@Example.com' } });
    fireEvent.click(screen.getByRole('checkbox', { name: s.iphone }));
    send();
    expect(await screen.findByTestId('app-waitlist-sent')).toBeTruthy();
    expect(screen.getByText(s.sentTitle)).toBeTruthy();
    expect(screen.getByText(/Someone@Example\.com/)).toBeTruthy();
    expect(posted[0]).toEqual({
      email: 'Someone@Example.com',
      platforms: ['android', 'ios'],
      locale: 'de-DE',
      source: 'footer',
      website: '',
    });
    expect(fetchMock.mock.calls[0][1].headers['X-MM-Session-ID']).toBe('sess-1');
    expect(track).toHaveBeenCalledWith(
      'app_waitlist_sent',
      { placement: 'footer', platforms: 'android_ios' },
      { feature: 'app_waitlist' },
    );
    expect(allTracked().toLowerCase()).not.toContain('example.com');
    expect(allTracked().toLowerCase()).not.toContain('someone');
  });

  it('fills in a signed-in visitor\'s address', () => {
    auth.current = { user: { uid: 'u1', email: 'owner@example.org' } };
    render(<Harness />);
    open();
    expect(emailBox().value).toBe('owner@example.org');
  });

  it('a refused send is an error that keeps what was typed', async () => {
    answer = { status: 502, body: { error: 'waitlist_send_failed' } };
    render(<Harness />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'me@example.com' } });
    send();
    expect(await screen.findByTestId('app-waitlist-error')).toBeTruthy();
    expect(screen.getByText(s.error)).toBeTruthy();
    expect(emailBox().value).toBe('me@example.com');
    expect(track.mock.calls.some((c) => c[0] === 'app_waitlist_sent')).toBe(false);
  });

  it('an API that is off, busy or not reachable says "try again later"', async () => {
    for (const next of [
      { status: 503, body: { error: 'waitlist_unavailable' } },
      { status: 429, body: null },
    ]) {
      answer = next;
      render(<Harness />);
      open();
      fireEvent.change(emailBox(), { target: { value: 'me@example.com' } });
      send();
      expect(await screen.findByTestId('app-waitlist-try_later')).toBeTruthy();
      expect(screen.getByText(s.tryLater)).toBeTruthy();
      cleanup();
    }
    fetchMock.mockImplementation(async () => {
      throw new TypeError('Failed to fetch');
    });
    render(<Harness />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'me@example.com' } });
    send();
    expect(await screen.findByTestId('app-waitlist-try_later')).toBeTruthy();
  });

  it('a 400 on the address marks the field', async () => {
    answer = { status: 400, body: { error: 'invalid_waitlist', field: 'email' } };
    render(<Harness />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'me@example.com' } });
    send();
    expect(await screen.findByText(s.invalidEmail)).toBeTruthy();
  });

  it('a filled honeypot looks sent to the bot and is never tracked', async () => {
    const { container } = render(<Harness />);
    open();
    fireEvent.change(emailBox(), { target: { value: 'bot@example.com' } });
    (container.querySelector('input[name="website"]') as HTMLInputElement).value = 'https://spam.example';
    send();
    await screen.findByTestId('app-waitlist-sent');
    expect(posted[0].website).toBe('https://spam.example');
    expect(track.mock.calls.some((c) => c[0] === 'app_waitlist_sent')).toBe(false);
  });

  it('shows the confirm and unsubscribe link states on the home note and drops them from the URL', async () => {
    window.history.replaceState(null, '', '/de/?waitlist=confirmed');
    render(<Harness />);
    expect((await screen.findByTestId('app-waitlist-link-state')).textContent).toBe(s.linkConfirmed);
    expect(window.location.search).toBe('');
    cleanup();

    window.history.replaceState(null, '', '/?waitlist=removed');
    render(<Harness />);
    expect((await screen.findByTestId('app-waitlist-link-state')).textContent).toBe(s.linkRemoved);
    cleanup();

    // The footer copy does not repeat it.
    window.history.replaceState(null, '', '/?waitlist=expired');
    render(<Harness placement="footer" />);
    await act(async () => {});
    expect(screen.queryByTestId('app-waitlist-link-state')).toBeNull();
  });
});

describe('AppWaitlistFooterLine', () => {
  const renderLine = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AppWaitlistFooterLine />
      </QueryClientProvider>,
    );

  it('renders its line and "Notify me" on ordinary pages', () => {
    path.current = '/de/pricing';
    renderLine();
    expect(screen.getByText(s.footerLine)).toBeTruthy();
    expect(screen.getByRole('button', { name: s.notifyMe })).toBeTruthy();
  });

  it('renders nothing on /lab, the editors and translator deployments', async () => {
    for (const p of ['/lab', '/de/lab', '/tools/content-studio', '/tools/aperture', '/tools/motion', '/tools/medi']) {
      path.current = p;
      const { container } = renderLine();
      expect(container.innerHTML, p).toBe('');
      cleanup();
    }
    path.current = '/';
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
    const { container } = renderLine();
    await waitFor(() => expect(container.innerHTML).toBe(''));
  });
});
