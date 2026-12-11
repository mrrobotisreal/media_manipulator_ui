/**
 * MM231: a tool page's format chip is a promise. On every page whose panel shows one
 * ("Recommended output: X" or "Output locked: X"), the server shell's chip, the live panel's
 * chip, the format the form has selected once a file is chosen, and the `format` it submits
 * all name the same thing.
 *
 * Found by Grok (2026-12-10): /tools/convert-video-to-animated-gif said "Recommended output:
 * GIF" but selected and sent MP4. The page sets `defaultOutputFormat`; the video forms only
 * read `defaultVideoOutputFormat`, while the chip read both.
 *
 * The forms and focused panels are the real ones (next/dynamic resolved to the real module);
 * only the three upload hooks are replaced, so a submit records its options instead of
 * reaching the network.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { createI18nInstance } from '@/i18n';
import { TOOL_PAGES, type ToolPageContent } from '@/content/toolPages';
import { describePanelChrome } from './panel-chrome';
import { ToolPanelShell } from './tool-panel-shell';
import { getToolPanelShellLabels } from './tool-panel-shell-labels';

const modules = vi.hoisted(() => ({ real: {} as Record<string, React.ComponentType<Record<string, unknown>>> }));

vi.mock('next/dynamic', async () => {
  const { createElement } = await import('react');
  return {
    default: (loader: () => Promise<unknown>) => {
      const src = String(loader);
      return function Dynamic(props: Record<string, unknown>) {
        const hit = Object.entries(modules.real).find(([k]) => new RegExp(`/${k}(\\.tsx)?['"]`).test(src));
        return hit ? createElement(hit[1], props) : null;
      };
    },
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tools/x',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));
vi.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({ loading: false, user: null, tier: 'anonymous', limits: null, usage: {}, allowanceOf: () => 0 }),
}));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useUpgradeAction: () => ({ run: vi.fn(), visible: false, busy: false }) }));
vi.mock('@/components/account/upgrade-surfaces', () => ({ useUpgradeNudge: () => () => undefined }));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: vi.fn() },
  EVENTS: new Proxy({}, { get: (_t, k) => String(k) }),
  normalizeMediaKind: (k: string) => k,
  safeFileExtension: (n: string) => n.slice(n.lastIndexOf('.')),
  ToolAnalyticsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  trackFileChoice: () => undefined,
  useToolAnalytics: () => ({ track: () => undefined, setMediaKind: () => undefined }),
  reportError: () => undefined,
}));
const submitted = vi.hoisted(() => {
  const calls: Array<Record<string, unknown>> = [];
  const hook = () => ({
    mutate: (input: { options: Record<string, unknown> }) => {
      calls.push(input.options);
    },
    isPending: false,
    uploadProgress: 0,
  });
  return { calls, hook };
});
vi.mock('@/lib/useConvertFile', () => ({ default: submitted.hook }));
vi.mock('@/lib/useTranscribeFile', () => ({ default: submitted.hook }));
vi.mock('@/lib/useSpecializedMediaTool', () => ({ default: submitted.hook }));
vi.mock('@/lib/useGetJobStatus', () => ({ default: () => ({ data: undefined }) }));
// Heavy children that hold no format state.
vi.mock('@/components/media-trim-modal', () => ({ default: () => null }));
vi.mock('@/components/results/result-panel', () => ({ ResultPanel: () => null }));

import EmbeddedToolPanel from '@/components/embedded-tool-panel';
import panelsEn from '@/i18n/locales/en-us/interface/panels.json';

beforeAll(async () => {
  // Radix/Segmented measure themselves; jsdom has no ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // Every code-split piece the panel can mount, keyed by its module file name.
  const names = [
    'image-conversion-form', 'pdf-conversion-form', 'video-conversion-form', 'audio-conversion-form',
    'transcribe-form', 'video-transcode-form', 'extract-audio-panel', 'extract-video-only-panel',
    'video-compressor-panel', 'video-trimmer-panel', 'video-transform-panel',
  ];
  for (const n of names) modules.real[n] = (await import(`@/components/${n}.tsx`)).default as never;
}, 60_000);

afterEach(() => {
  cleanup();
  submitted.calls.length = 0;
});

function i18n() {
  const inst = createI18nInstance('en-US');
  inst.addResourceBundle('en-US', 'interface', panelsEn, true, true);
  return inst;
}

/** The text of the chip's format `<code>` (recommended or locked), or null. */
function chipFormat(root: HTMLElement): string | null {
  const codes = [...root.querySelectorAll('div.border-primary\\/30 p')]
    .filter((p) => /Recommended output|Output locked/.test(p.textContent ?? ''))
    .map((p) => p.querySelector('code')?.textContent?.trim().toLowerCase() ?? null);
  return codes[0] ?? null;
}

/** A file the page's form takes as its own kind. */
function fileFor(page: ToolPageContent): File {
  const kind = page.embed.defaultMediaKind;
  if (kind === 'pdf') return new File(['%PDF-1.4'], 'in.pdf', { type: 'application/pdf' });
  if (kind === 'audio') return new File(['x'], 'in.wav', { type: 'audio/wav' });
  if (kind === 'image') return new File(['x'], 'in.png', { type: 'image/png' });
  return new File(['x'], 'in.mp4', { type: 'video/mp4' });
}

/**
 * The value the form shows as its output format: the format `<select>` (generic forms use
 * `name="format"`; the focused panels' only format select is the first select in the form
 * whose options include the chip's format), or the checked transcription radio.
 */
function selectedFormat(root: HTMLElement, chip: string): string | null {
  const named = root.querySelector<HTMLSelectElement>('select[name="format"]');
  if (named) return named.value;
  const radio = root.querySelector<HTMLInputElement>('input[name="transcribe-format"]:checked');
  if (radio) return radio.value;
  const sel = [...root.querySelectorAll<HTMLSelectElement>('form select')].find((s) =>
    [...s.options].some((o) => o.value === chip || o.value === API_FORMAT[chip]),
  );
  return sel ? sel.value : null;
}

/** The chip names a format the way people say it; where the API's value differs, map it. */
const API_FORMAT: Record<string, string> = {
  // convert-audio-to-m4a: the chip says what the page promises; the audio form's value is aac.
  m4a: 'aac',
};

/**
 * Fill what a focused panel needs before it will submit (a trim end, a resize width, a crop
 * box). The generic forms submit as they open; their numbers have schema bounds of their own.
 */
function satisfy(form: HTMLFormElement, page: ToolPageContent) {
  if (!describePanelChrome(page.embed).specializedPanel) return;
  // Increasing values, so a start/end pair is a valid range.
  const numbers = [...form.querySelectorAll<HTMLInputElement>('input[type="number"]')];
  numbers.forEach((n, i) => {
    if (n.value === '' || n.value === '0') fireEvent.change(n, { target: { value: String(100 * (i + 1)) } });
  });
}

const pagesWithChip = TOOL_PAGES.filter((p) => {
  const c = describePanelChrome(p.embed);
  return Boolean(c.recommendedFormat || c.lockedOutputDisplay);
});

describe('MM231: the format chip, the selected format and the submitted format agree', () => {
  it('covers the pages that show a chip', () => {
    expect(pagesWithChip.length).toBeGreaterThan(60);
    expect(pagesWithChip.map((p) => p.slug)).toContain('convert-video-to-animated-gif');
  });

  it.each(pagesWithChip.map((p) => [p.slug, p] as const))('%s', async (_slug, page) => {
    const props = { toolSlug: page.slug, ...page.embed };
    const chrome = describePanelChrome(page.embed);
    const promised = (chrome.lockedOutputDisplay ?? chrome.recommendedFormat)!.toLowerCase();

    // 1. The server shell (what the prerendered HTML shows).
    const { container: shellBox } = render(
      <ToolPanelShell labels={getToolPanelShellLabels(page.embed, 'en-US')} {...props} />,
    );
    expect(chipFormat(shellBox), 'shell chip').toBe(promised);
    cleanup();

    // 2. The live panel, before and after a file is chosen.
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nextProvider i18n={i18n()}>
          <EmbeddedToolPanel {...props} />
        </I18nextProvider>
      </QueryClientProvider>,
    );
    expect(chipFormat(container), 'live chip').toBe(promised);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input, 'file input').toBeTruthy();
    await act(async () => {
      fireEvent.change(input, { target: { files: [fileFor(page)] } });
    });
    const form = container.querySelector('form') as HTMLFormElement | null;
    expect(form, 'a form after the file is chosen').toBeTruthy();

    const want = API_FORMAT[promised] ?? promised;
    expect(selectedFormat(container, promised), 'selected format').toBe(want);

    // 3. What it sends.
    satisfy(form!, page);
    await act(async () => {
      fireEvent.submit(form!);
    });
    await vi.waitFor(() => expect(submitted.calls.length, 'submitted').toBeGreaterThan(0));
    expect(submitted.calls[0].format, 'submitted format').toBe(want);
  });
});
