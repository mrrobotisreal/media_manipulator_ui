/**
 * MM208 (from MM184's spike test), MM209: Darkroom's "AI app" control links the tab only for an
 * account with a connected app, and offers "Connect an AI app" only while MCP_PUBLIC is on. It renders nothing and asks nothing inside the CreaTV embed or signed out,
 * renders nothing against a closed connector (404) or with no app connected, and never links then.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ auth: null as unknown, link: vi.fn(() => null as unknown) }));

vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'test-id-token' }));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'test-session', analytics: { track: vi.fn() }, EVENTS: {} }));
vi.mock('@/lib/auth/visitorHeader', () => ({ visitorHeader: () => ({}) }));
vi.mock('@/lib/connector/useConnectorLink', () => ({ useConnectorLink: h.link }));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('@/i18n/useLocalization', async () => {
  const en = (await import('@/i18n/locales/en-us/interface/tools.json')).default as Record<string, unknown>;
  const t = (key: string, opts?: Record<string, unknown>) => {
    const v = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
    return (typeof v === 'string' ? v : key).replace(/\{\{(\w+)\}\}/g, (_, k: string) => String(opts?.[k] ?? ''));
  };
  return { useLocalization: () => ({ t }) };
});

import { useConnectorActivity } from '@/lib/connector/activity';
import { ConnectorLinkControl } from './connector-link';

function mount(embedded = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConnectorLinkControl projectId="proj-1" embedded={embedded} />
    </QueryClientProvider>,
  );
}

function fakeFetch(statusCode: number, status: unknown = { enabled: true, connectedApps: 1, links: [] }) {
  const f = vi.fn(async (input: string) => {
    if (input.endsWith('/connector/status')) {
      return statusCode === 200 ? new Response(JSON.stringify(status), { status: 200 }) : new Response('404 page not found', { status: statusCode });
    }
    return new Response('404 page not found', { status: 404 });
  });
  vi.stubGlobal('fetch', f);
  return f;
}

afterEach(() => {
  cleanup();
  useConnectorActivity.getState().reset();
  vi.unstubAllGlobals();
  h.link.mockClear();
  h.link.mockImplementation(() => null);
});

const neverLinked = () => expect(h.link.mock.calls.every((c) => (c as unknown[])[1] === false)).toBe(true);

describe('ConnectorLinkControl (MM208)', () => {
  it('renders nothing and asks nothing signed out or inside the embed', async () => {
    const f = fakeFetch(200);
    h.auth = { user: null, limits: null };
    const { container } = mount();
    h.auth = { user: { uid: 'u1' }, limits: null };
    const embedded = mount(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
    expect(embedded.container.innerHTML).toBe('');
    expect(f).not.toHaveBeenCalled();
    neverLinked();
  });

  it('renders nothing against a closed connector (404) or with no app connected, and never links', async () => {
    const f = fakeFetch(404);
    h.auth = { user: { uid: 'u1' }, limits: null };
    const closed = mount();
    await waitFor(() => expect(f).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(closed.container.innerHTML).toBe('');
    cleanup();
    fakeFetch(200, { enabled: true, connectedApps: 0, links: [] });
    const none = mount();
    await new Promise((r) => setTimeout(r, 30));
    expect(none.container.innerHTML).toBe('');
    neverLinked();
  });

  it('with a connected app: links the tab, shows its state and links to Connected apps', async () => {
    fakeFetch(200);
    h.auth = { user: { uid: 'u1' }, limits: null };
    h.link.mockImplementation(() => ({ kind: 'linked', linkId: 'l1' }));
    mount();
    const toggle = await screen.findByTestId('connector-link-toggle');
    expect(h.link).toHaveBeenLastCalledWith('proj-1', true, false, 0);
    expect(toggle.textContent).toContain('(linked)');
    fireEvent.click(toggle);
    expect(await screen.findByText('Linked. Your connected AI app works on this tab.')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Stop$/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Manage connected apps' }).getAttribute('href')).toBe('/account?tab=privacy');
    // Operators only (public false): no "Connect an AI app" steps.
    expect(screen.queryByTestId('connector-connect')).toBeNull();
  });

  it('MM209 decision 7: with MCP_PUBLIC on and no app yet, offers "Connect an AI app" (beta) with the address and steps, and links nothing', async () => {
    fakeFetch(200, { enabled: true, public: true, address: 'https://api.example.test/connector/mcp', connectedApps: 0, links: [] });
    h.auth = { user: { uid: 'u1' }, limits: null };
    mount();
    const toggle = await screen.findByTestId('connector-link-toggle');
    expect(toggle.textContent).toContain('Connect an AI app');
    expect(toggle.textContent).toContain('Beta');
    neverLinked();
    fireEvent.click(toggle);
    const panel = await screen.findByTestId('connector-connect');
    expect(panel.textContent).toContain('https://api.example.test/connector/mcp');
    expect(panel.textContent).toContain('Customize → Connectors → Add → Add custom connector');
    expect(panel.textContent).toContain('Add custom MCP server');
    expect(panel.textContent).toContain('cannot delete a project, start an export, or change your account or billing');
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('an address that is not https is never shown', async () => {
    fakeFetch(200, { enabled: true, public: true, address: 'javascript:alert(1)', connectedApps: 0, links: [] });
    h.auth = { user: { uid: 'u1' }, limits: null };
    mount();
    fireEvent.click(await screen.findByTestId('connector-link-toggle'));
    const panel = await screen.findByTestId('connector-connect');
    expect(panel.textContent).not.toContain('javascript');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });
});
