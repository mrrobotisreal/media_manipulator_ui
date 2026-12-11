import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// MM208 acceptance 3: Account → Privacy & data → "Connected apps" lists each app with its
// permissions and dates, and Disconnect (through ConfirmDialog) ends it at the API, fires
// connector_revoked and removes the row. Absent while the connector is closed (router 404).

vi.mock('@/i18n/useLocalization', async () => (await import('@/components/account/test-utils')).localizationMock());
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics', () => ({ analytics: { track }, EVENTS: { CONNECTOR_REVOKED: 'connector_revoked' } }));

type Grant = {
  id: string;
  app: 'claude' | 'chatgpt' | 'other';
  appName: string;
  redirectHost: string;
  permissions: string[];
  connectedAt: string;
  lastUsedAt: string | null;
};

const server = vi.hoisted(() => ({
  grants: [] as Grant[],
  closed: false,
  calls: [] as Array<{ method: string; url: string }>,
}));

vi.mock('@/lib/auth/authedFetch', () => ({
  authedFetch: async (url: string, init?: RequestInit) => {
    const method = (init?.method ?? 'GET').toUpperCase();
    server.calls.push({ method, url });
    if (server.closed) return new Response('404 page not found', { status: 404 });
    const id = url.match(/\/connector\/grants\/([^/?]+)$/)?.[1];
    if (method === 'GET' && url.endsWith('/connector/grants')) return new Response(JSON.stringify({ grants: server.grants }), { status: 200 });
    if (method === 'DELETE' && id) {
      server.grants = server.grants.filter((g) => g.id !== id);
      return new Response(JSON.stringify({ revoked: true }), { status: 200 });
    }
    return new Response('404 page not found', { status: 404 });
  },
}));

import { copy } from '@/components/account/test-utils';
import { ConnectedApps } from './connected-apps';

function mount() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ConnectedApps copy={copy} uid="u1" />
    </QueryClientProvider>,
  );
}

const claude: Grant = {
  id: '11111111-1111-4111-8111-111111111111',
  app: 'claude',
  appName: 'Claude',
  redirectHost: 'claude.ai',
  permissions: ['darkroom:read', 'darkroom:edit', 'tools:run'],
  connectedAt: '2026-12-09T20:00:00Z',
  lastUsedAt: '2026-12-10T08:00:00Z',
};
const chatgpt: Grant = {
  id: '22222222-2222-4222-8222-222222222222',
  app: 'chatgpt',
  appName: 'ChatGPT',
  redirectHost: 'chatgpt.com',
  permissions: ['darkroom:read'],
  connectedAt: '2026-12-08T20:00:00Z',
  lastUsedAt: null,
};

beforeEach(() => {
  server.grants = [claude, chatgpt];
  server.closed = false;
  server.calls = [];
  track.mockClear();
});
afterEach(cleanup);

describe('Connected apps (MM208)', () => {
  it('lists each app with what it may do, when it was connected and last used', async () => {
    mount();
    const rows = await screen.findAllByTestId('connected-app');
    expect(rows).toHaveLength(2);
    const first = within(rows[0]);
    expect(first.getByText('Claude')).toBeTruthy();
    expect(first.getByText('See your Darkroom projects')).toBeTruthy();
    expect(first.getByText('Edit the open project')).toBeTruthy();
    expect(first.getByText('Run tools')).toBeTruthy();
    expect(first.getByText(/Connected D\(2026-12-09\) · Last used D\(2026-12-10\)/)).toBeTruthy();
    expect(first.getByText('Returns to claude.ai')).toBeTruthy();
    expect(within(rows[1]).getByText(/Not used yet/)).toBeTruthy();
  });

  it('Disconnect asks first, then ends the app at the API, records it and removes the row', async () => {
    mount();
    const rows = await screen.findAllByTestId('connected-app');
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Disconnect' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Disconnect Claude?')).toBeTruthy();
    expect(server.calls.some((c) => c.method === 'DELETE')).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() => expect(screen.getAllByTestId('connected-app')).toHaveLength(1));
    expect(server.calls).toContainEqual({ method: 'DELETE', url: expect.stringContaining(`/connector/grants/${claude.id}`) });
    expect(track).toHaveBeenCalledWith('connector_revoked', { app: 'claude', entry: 'account' });
    expect(screen.queryByText('Claude')).toBeNull();
    expect(screen.getByText('ChatGPT')).toBeTruthy();
  });

  it('is absent while the connector is closed to this account (404) and when nothing is connected', async () => {
    server.closed = true;
    const closed = mount();
    await waitFor(() => expect(server.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(closed.container.innerHTML).toBe('');
    cleanup();
    server.closed = false;
    server.grants = [];
    const none = mount();
    await new Promise((r) => setTimeout(r, 30));
    expect(none.container.innerHTML).toBe('');
  });
});
