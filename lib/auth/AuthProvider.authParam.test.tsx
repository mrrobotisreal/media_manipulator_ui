/**
 * MM176: `?auth=signin|signup` opens the sign-in window once for a signed-out visitor and the
 * parameter leaves the address bar; a signed-in visitor sees nothing. The real AuthProvider,
 * with Firebase's identity callback driven by the test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({
  identity: null as null | ((user: unknown) => void),
}));

vi.mock('@/lib/firebase', () => ({
  onAuthStateChange: (cb: (user: unknown) => void) => {
    h.identity = cb;
    return () => {};
  },
  signInWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithApple: vi.fn(),
  linkPendingCredential: vi.fn(),
  signOut: vi.fn(),
  signUpWithEmail: vi.fn(),
  getCurrentIdToken: vi.fn(async () => null),
  refreshIdentity: vi.fn(),
  sendVerificationEmail: vi.fn(),
}));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: vi.fn(), reset: vi.fn() },
  EVENTS: {},
  getSessionId: () => 'session-1',
}));
vi.mock('./accountApi', () => ({
  allowanceFor: () => 0,
  fetchAccount: vi.fn(() => new Promise(() => {})),
  fetchUsage: vi.fn(() => new Promise(() => {})),
}));
vi.mock('@/i18n/useLocalization', () => ({ useLocalization: () => ({ t: (k: string) => k }) }));
vi.mock('@/lib/lab/useLabSessionCookie', () => ({ useLabSessionCookie: () => {} }));
// The window itself is a lazy chunk; a marker stands in for it.
vi.mock('next/dynamic', () => ({ default: () => () => <div data-testid="auth-window" /> }));

import { AuthProvider, useAuth } from './AuthProvider';
import { readAuthParam, withoutAuthParam } from './authParam';

function Probe() {
  const auth = useAuth();
  return (
    <>
      <output data-testid="prompt">{JSON.stringify(auth?.prompt)}</output>
      <button type="button" onClick={() => auth?.closeAuth()}>
        close
      </button>
    </>
  );
}

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const prompt = () => JSON.parse(screen.getByTestId('prompt').textContent ?? 'null');
const identify = (user: unknown) => act(() => h.identity!(user));

beforeEach(() => {
  h.identity = null;
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('MM176: ?auth= opens the sign-in window', () => {
  it('opens it once for a signed-out visitor, on the sign-in tab, and drops the parameter', () => {
    window.history.replaceState(null, '', '/account?utm_source=grok&auth=signin#top');
    mount();
    // Nothing before Firebase has answered: the visitor may turn out to be signed in.
    expect(screen.queryByTestId('auth-window')).toBeNull();

    identify(null);
    expect(screen.getAllByTestId('auth-window')).toHaveLength(1);
    expect(prompt()).toMatchObject({ open: true, intent: 'signin', source: 'url' });
    expect(window.location.pathname).toBe('/account');
    expect(window.location.search).toBe('?utm_source=grok');
    expect(window.location.hash).toBe('#top');

    // A second identity answer (token refresh, sign-out later) never reopens it.
    fireEvent.click(screen.getByRole('button', { name: 'close' }));
    expect(screen.queryByTestId('auth-window')).toBeNull();
    identify(null);
    expect(prompt().open).toBe(false);
  });

  it('?auth=signup opens the sign-up tab', () => {
    window.history.replaceState(null, '', '/pricing?auth=signup');
    mount();
    identify(null);
    expect(prompt()).toMatchObject({ open: true, intent: 'signup', source: 'url' });
    expect(window.location.search).toBe('');
  });

  it('does nothing for a signed-in visitor, and still drops the parameter', () => {
    window.history.replaceState(null, '', '/account?auth=signin&tab=billing');
    mount();
    identify({ uid: 'u1', email: 'a@b.c' });
    expect(screen.queryByTestId('auth-window')).toBeNull();
    expect(prompt().open).toBe(false);
    expect(window.location.search).toBe('?tab=billing');
  });

  it('ignores any other value and leaves the URL alone', () => {
    window.history.replaceState(null, '', '/account?auth=admin');
    mount();
    identify(null);
    expect(screen.queryByTestId('auth-window')).toBeNull();
    expect(window.location.search).toBe('?auth=admin');
  });

  it('opens nothing without the parameter', () => {
    window.history.replaceState(null, '', '/account');
    mount();
    identify(null);
    expect(screen.queryByTestId('auth-window')).toBeNull();
  });
});

describe('authParam helpers', () => {
  it('reads only signin and signup', () => {
    expect(readAuthParam('?auth=signin')).toBe('signin');
    expect(readAuthParam('?x=1&auth=signup')).toBe('signup');
    expect(readAuthParam('?auth=upgrade')).toBeNull();
    expect(readAuthParam('')).toBeNull();
  });

  it('removes auth and keeps everything else', () => {
    expect(withoutAuthParam({ pathname: '/de/account', search: '?auth=signin', hash: '' })).toBe('/de/account');
    expect(withoutAuthParam({ pathname: '/account', search: '?a=1&auth=signin&b=2', hash: '#faq' })).toBe('/account?a=1&b=2#faq');
  });
});
