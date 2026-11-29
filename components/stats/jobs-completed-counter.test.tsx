import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (_key: string, opts?: { value?: string }) => `${opts?.value ?? ''} jobs completed`,
    language: { code: 'en-US' },
  }),
}));

import {
  HOME_COUNTER_MIN,
  isPublicStats,
  JobsCompletedCounter,
  splitAround,
} from './jobs-completed-counter';

function renderWith(fetchImpl: typeof fetch) {
  vi.stubGlobal('fetch', fetchImpl);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <JobsCompletedCounter variant="footer" />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('JobsCompletedCounter (MM145 decision 8)', () => {
  it('shows the live count, locale-formatted, with the full sentence as its accessible text', async () => {
    renderWith(vi.fn(async () => new Response(JSON.stringify({ jobsCompleted: 1649, asOf: '2026-11-28T00:00:00Z' }))));
    await waitFor(() => expect(screen.getByTestId('jobs-counter-footer')).toBeTruthy());
    expect(screen.getByText('1,649 jobs completed')).toBeTruthy();
  });

  it('renders nothing on an error', async () => {
    const fetchMock = vi.fn(async () => new Response('nope', { status: 500 }));
    const { container } = renderWith(fetchMock);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing while loading and never a fake 0', async () => {
    const { container } = renderWith(vi.fn(() => new Promise<Response>(() => {})));
    expect(container.innerHTML).toBe('');
  });

  it('rejects malformed or zero bodies', () => {
    expect(isPublicStats({ jobsCompleted: 0, asOf: 'x' })).toBe(false);
    expect(isPublicStats({ jobsCompleted: '12', asOf: 'x' })).toBe(false);
    expect(isPublicStats({ jobsCompleted: Number.NaN, asOf: 'x' })).toBe(false);
    expect(isPublicStats({ jobsCompleted: 12 })).toBe(false);
    expect(isPublicStats(null)).toBe(false);
    expect(isPublicStats({ jobsCompleted: 12, asOf: 'x' })).toBe(true);
  });

  it('splits the sentence around the number for the ticker', () => {
    expect(splitAround('⁣ jobs completed')).toEqual(['', ' jobs completed']);
    expect(splitAround('Выполнено задач: ⁣')).toEqual(['Выполнено задач: ', '']);
  });

  it('keeps the home-page threshold Mitch set', () => {
    expect(HOME_COUNTER_MIN).toBe(1000);
  });
});
