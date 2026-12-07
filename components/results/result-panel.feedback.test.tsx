/**
 * MM166: the result panel mounts the tool feedback line under the actions on every fresh
 * result, and the review strip replaces it on the result the strip opens for (design
 * TOOL_FEEDBACK.md §2.2), through the strip's own state, not a second eligibility call.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import en from '@/i18n/locales/en-us/interface/components.json';
import { resetFeedbackApiForTests } from '@/lib/feedback/api';
import { describe as describeResult } from '@/lib/results/describe';
import { resetResultBlobCache } from '@/lib/results/useResultBlob';

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ usePathname: () => '/tools/compress-image', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/auth/authedFetch', () => ({ authedFetch: fetchMock }));
vi.mock('@/lib/firebase', () => ({ onAuthStateChange: () => () => undefined }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string, opts?: Record<string, string>) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);
      const text = typeof found === 'string' ? found : key;
      return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => opts?.[k] ?? '');
    },
    formatFileSize: (n: number) => `${n} B`,
    formatDate: () => 'Oct 24, 2026',
    formatTime: () => '9:00 AM',
    language: { code: 'en-US' },
    dir: 'ltr',
  }),
}));
vi.mock('@/lib/analytics', async () => {
  const actual = await vi.importActual<typeof import('@/lib/analytics')>('@/lib/analytics');
  return { ...actual, analytics: { track: vi.fn() }, useToolAnalytics: () => ({ track: vi.fn(), toolSlug: 'compress-image', setMediaKind: () => undefined }) };
});
// Previews load through the tracking-free inline route (never the download hook).
vi.mock('@/lib/results/previewFetch', () => ({ fetchResultPreview: async () => new Blob(['x']) }));
vi.mock('@/lib/results/save', () => ({ saveBlobToDisk: vi.fn() }));
// The strip's eligibility is its own business (review-prompt-strip.test.tsx); here a stand-in
// opens on demand and reports it the way the real one does.
vi.mock('@/components/reviews/review-prompt-strip', () => ({
  ReviewPromptStrip: ({ onShown }: { onShown?: () => void }) => (
    <button type="button" onClick={() => onShown?.()}>
      open strip
    </button>
  ),
}));

import { ResultPanel, resetPreviewedForTests } from './result-panel';

beforeEach(() => {
  resetFeedbackApiForTests();
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (String(url).includes('/feedback/')) return new Response(JSON.stringify({ feedback: null }), { status: 200 });
    return new Response(new Blob(['png']), { status: 200 });
  });
});
afterEach(() => {
  cleanup();
  resetResultBlobCache();
  resetPreviewedForTests();
});

const descriptor = describeResult({ job: { id: 'job_9', resultFileName: 'out.png', resultSizeBytes: 10 }, mode: 'convert' });

function mount(props: Partial<React.ComponentProps<typeof ResultPanel>> = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ResultPanel descriptor={descriptor} reviewSurface="result" {...props} />
    </QueryClientProvider>,
  );
}

describe('ResultPanel + tool feedback', () => {
  it('shows the thumbs line on a fresh result, and the strip replaces it', async () => {
    mount();
    expect(await screen.findByTestId('feedback-line')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'open strip' }));
    await waitFor(() => expect(screen.queryByTestId('feedback-line')).toBeNull());
  });

  it('never on a read-only (shared) or history result', async () => {
    mount({ readOnly: true, surface: 'shared' });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('feedback-line')).toBeNull();
    cleanup();
    mount({ surface: 'history' });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('feedback-line')).toBeNull();
    expect(fetchMock.mock.calls.filter((c) => String(c[0]).includes('/feedback/'))).toHaveLength(0);
  });

  it('feedback={false} opts out', async () => {
    mount({ feedback: false });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('feedback-line')).toBeNull();
  });
});
