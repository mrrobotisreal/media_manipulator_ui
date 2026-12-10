/**
 * MM184: the agent spike's toolbar popover is safe against an API without the spike (404 → nothing
 * renders, no link opens), hidden from non-operators and the CreaTV embed (no request at all), and
 * shows the connector address once.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const h = vi.hoisted(() => ({ auth: null as unknown, link: vi.fn(() => null) }));

vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'test-id-token' }));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'test-session' }));
vi.mock('@/lib/auth/visitorHeader', () => ({ visitorHeader: () => ({}) }));
vi.mock('@/lib/mcpSpike/useMcpSpikeLink', () => ({ useMcpSpikeLink: h.link }));

import { AgentSpikePopover } from './agent-spike';

function mount(embedded = false) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AgentSpikePopover projectId="proj-1" embedded={embedded} />
    </QueryClientProvider>,
  );
}

function fakeFetch(statusCode: number, status: unknown = { enabled: true, hasToken: false, links: [] }) {
  const f = vi.fn(async (input: string, init?: RequestInit) => {
    if (input.endsWith('/mcp-spike/status')) {
      return statusCode === 200 ? new Response(JSON.stringify(status), { status: 200 }) : new Response('404 page not found', { status: statusCode });
    }
    if (input.endsWith('/mcp-spike/token') && init?.method === 'POST') {
      return new Response(JSON.stringify({ url: 'https://api.example/api/mcp-spike/mcp/generated-in-test', createdAt: '2026-12-09T20:00:00Z' }), { status: 200 });
    }
    return new Response('404 page not found', { status: 404 });
  });
  vi.stubGlobal('fetch', f);
  return f;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  h.link.mockClear();
});

describe('AgentSpikePopover (MM184)', () => {
  it('renders nothing and asks nothing for a non-operator or inside the embed', async () => {
    const f = fakeFetch(200);
    h.auth = { tier: 'premium', limits: null };
    const { container } = mount();
    h.auth = { tier: 'operator', limits: null };
    const embedded = mount(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
    expect(embedded.container.innerHTML).toBe('');
    expect(f).not.toHaveBeenCalled();
    expect(h.link).toHaveBeenCalled();
    expect(h.link.mock.calls.every((c) => (c as unknown[])[1] === false)).toBe(true);
  });

  it('renders nothing against an API without the spike (404), and never links', async () => {
    const f = fakeFetch(404);
    h.auth = { tier: 'operator', limits: null };
    const { container } = mount();
    await waitFor(() => expect(f).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
    expect(h.link.mock.calls.every((c) => (c as unknown[])[1] === false)).toBe(true);
  });

  it('for an operator with the spike on: links the tab and shows a new address once', async () => {
    fakeFetch(200);
    h.auth = { tier: 'operator', limits: null };
    mount();
    const toggle = await screen.findByTestId('agent-spike-toggle');
    expect(h.link).toHaveBeenLastCalledWith('proj-1', true, false, 0);
    fireEvent.click(toggle);
    fireEvent.click(await screen.findByRole('button', { name: 'Make an address' }));
    const field = (await screen.findByLabelText('Connector address')) as HTMLInputElement;
    expect(field.value).toBe('https://api.example/api/mcp-spike/mcp/generated-in-test');
    // Closing the panel forgets it.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByLabelText('Connector address')).toBeNull());
  });
});
