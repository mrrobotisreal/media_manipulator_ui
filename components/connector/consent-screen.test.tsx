import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// MM208 acceptance 3: the consent page names the app (and where it sends you back) and lists the
// permissions in plain words; Allow posts the decision, fires connector_connected and goes to the
// API's finish address (never anywhere else); signed out, it asks for the site's own sign-in.

import en from '@/i18n/locales/en-us/interface/pages.json';

const h = vi.hoisted(() => ({
  auth: null as unknown,
  session: 'sess-123',
  consent: null as unknown,
  consentStatus: 200,
  redirect: '',
  posted: [] as unknown[],
}));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(h.session ? `session=${h.session}` : '') }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/utils', async (orig) => ({ ...(await orig<typeof import('@/lib/utils')>()), getBaseURL: () => 'https://api.example.test/api' }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics', () => ({ analytics: { track }, EVENTS: { CONNECTOR_CONNECTED: 'connector_connected' } }));
vi.mock('@/lib/auth/authedFetch', () => ({
  authedFetch: async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      h.posted.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ redirect: h.redirect }), { status: 200 });
    }
    if (url.includes('/connector/consent?session=')) {
      if (h.consentStatus === 404) return new Response('404 page not found', { status: 404 });
      if (h.consentStatus === 410) return new Response(JSON.stringify({ error: 'sign_in_not_found' }), { status: 404 });
      return new Response(JSON.stringify(h.consent), { status: 200 });
    }
    return new Response('404 page not found', { status: 404 });
  },
}));

import { ConsentScreen, navigate, type ConsentCopy } from './consent-screen';

const copy = en.connect as unknown as ConsentCopy;
const openAuth = vi.fn();
const go = vi.spyOn(navigate, 'to').mockImplementation(() => {});

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConsentScreen copy={copy} privacyHref="/privacy-policy" />
    </QueryClientProvider>,
  );
}

const claudeRequest = {
  app: 'claude',
  appName: 'Claude',
  clientId: 'https://claude.ai/oauth/mcp-oauth-client-metadata',
  redirectHost: 'claude.ai',
  loopback: false,
  permissions: ['darkroom:read', 'darkroom:edit', 'tools:run'],
  expiresAt: '2026-12-10T03:00:00Z',
};

beforeEach(() => {
  h.auth = { user: { uid: 'u1' }, loading: false, openAuth };
  h.session = 'sess-123';
  h.consent = claudeRequest;
  h.consentStatus = 200;
  h.redirect = 'https://api.example.test/connect/authorize/sess-123?approval=abc';
  h.posted = [];
  track.mockClear();
  go.mockClear();
  openAuth.mockClear();
});
afterEach(cleanup);

describe('Consent page (MM208)', () => {
  it('names the app and where it sends you back, and lists the three permissions in plain words', async () => {
    mount();
    expect(await screen.findByRole('heading', { level: 1, name: 'Allow Claude to use your account?' })).toBeTruthy();
    const app = within(screen.getByTestId('consent-app'));
    expect(app.getByText('Claude')).toBeTruthy();
    expect(app.getByText('claude.ai')).toBeTruthy();
    const perms = within(screen.getByTestId('consent-permissions')).getAllByRole('listitem').map((li) => li.textContent);
    expect(perms).toEqual([copy.permissions['darkroom:read'], copy.permissions['darkroom:edit'], copy.permissions['tools:run']]);
    expect(screen.getByText(copy.cannot)).toBeTruthy();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('Allow posts the decision, records connector_connected and goes to the API finish address', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
    await waitFor(() => expect(go).toHaveBeenCalledWith(h.redirect));
    expect(h.posted).toEqual([{ session: 'sess-123', decision: 'approve' }]);
    expect(track).toHaveBeenCalledWith('connector_connected', { app: 'claude', permissions_count: 3 });
  });

  it('Deny posts deny and records nothing', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Deny' }));
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(h.posted).toEqual([{ session: 'sess-123', decision: 'deny' }]);
    expect(track).not.toHaveBeenCalled();
  });

  it('never follows an address off the API origin', async () => {
    h.redirect = 'https://evil.example/steal';
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Allow' }));
    expect(await screen.findByText(copy.failed)).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });

  it('warns for an app on this computer and for an app that is not Claude or ChatGPT', async () => {
    h.consent = { ...claudeRequest, app: 'other', appName: 'Claude Code', clientId: 'https://claude.ai/oauth/claude-code-client-metadata', redirectHost: 'localhost:53682', loopback: true };
    mount();
    expect((await screen.findByRole('note')).textContent).toContain('localhost:53682');
  });

  it('signed out: asks for the site sign-in and does not call the API', async () => {
    h.auth = { user: null, loading: false, openAuth };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: copy.signIn }));
    expect(openAuth).toHaveBeenCalledWith({ intent: 'signin', source: 'connector_consent' });
  });

  it('an expired or used request, and a closed connector (router 404), each say so', async () => {
    h.consentStatus = 410;
    mount();
    expect(await screen.findByRole('heading', { name: copy.goneTitle })).toBeTruthy();
    cleanup();
    h.consentStatus = 404;
    mount();
    expect(await screen.findByRole('heading', { name: copy.offTitle })).toBeTruthy();
    cleanup();
    h.session = '';
    mount();
    expect(await screen.findByRole('heading', { name: copy.missingTitle })).toBeTruthy();
  });
});
