/**
 * MM177 decision 1: one "N of N … left today" chip per tool panel.
 *
 * The embedded panel used to render a chip above the format box AND mount a focused panel
 * (SpecializedToolShell: Compress Video, the trimmers, extract audio, …) that renders its own
 * beside its upload box, so ~18 tool pages said it twice. This walks every tool slug, renders
 * the live panel in its empty state with every focused panel mounted for real, and counts
 * chips, both while the tier resolves (skeletons) and once it has (signed in, so the voice
 * and summarize panels render theirs too). The server shell is checked the same way.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { createI18nInstance } from '@/i18n';
import { TOOL_PAGES } from '@/content/toolPages';

// Every code-split focused panel renders for real (registered after the imports below, so
// the mock factory never imports a module that itself uses next/dynamic); the converter
// forms, which only mount once a file is chosen, stay stubs.
const registry = vi.hoisted(() => ({ real: {} as Record<string, React.ComponentType<Record<string, unknown>>> }));
vi.mock('next/dynamic', async () => {
  const { createElement } = await import('react');
  return {
    default: (loader: () => Promise<unknown>) => {
      const src = String(loader);
      return function Dynamic(props: Record<string, unknown>) {
        const hit = Object.entries(registry.real).find(([k]) => src.includes(k));
        return hit ? createElement(hit[1], props) : null;
      };
    },
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tools/compress-video',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string } & Record<string, unknown>) => (
    <a href={href} {...(rest as Record<string, string>)}>
      {children}
    </a>
  ),
}));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => p }));

const h = vi.hoisted(() => ({ auth: null as unknown }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useUpgradeAction: () => ({ run: vi.fn(), visible: false, busy: false }) }));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: vi.fn() },
  EVENTS: new Proxy({}, { get: (_t, k) => String(k) }),
  normalizeMediaKind: (k: string) => k,
  safeFileExtension: (n: string) => n.slice(n.lastIndexOf('.')),
  ToolAnalyticsProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  trackFileChoice: () => undefined,
  useToolAnalytics: () => ({ track: () => undefined, setMediaKind: () => undefined }),
}));
vi.mock('@/lib/useConvertFile', () => ({ default: () => ({ mutate: vi.fn(), isPending: false, uploadProgress: 0 }) }));
vi.mock('@/lib/useTranscribeFile', () => ({ default: () => ({ mutate: vi.fn(), isPending: false, uploadProgress: 0 }) }));
vi.mock('@/lib/useGetJobStatus', () => ({ default: () => ({ data: undefined }) }));
// The voice and summarize panels render their chip once their engine says it is up.
vi.mock('@/lib/useVoices', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/useVoices')>()),
  useVoicesCapabilities: () => ({
    isPending: false,
    data: {
      enabled: true,
      warm: true,
      engines: {},
      languages: ['en'],
      designLanguages: ['en'],
      presets: [],
      shiftPresets: [],
      signedIn: true,
      limits: { voicesSaved: 1, voicesMaxSeconds: 60, voicesConvert: true, voicesConvertMaxSeconds: 60, textMaxChars: 1000 },
      tier: 'free',
    },
  }),
  useVoices: () => ({ data: undefined }),
}));
vi.mock('@/lib/useSummarize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/useSummarize')>()),
  useSummarizeCapabilities: () => ({
    isLoading: false,
    isError: false,
    data: {
      enabled: true,
      vlmModel: 'v',
      summaryModel: 's',
      deep: false,
      deepTiers: [],
      maxFramesByTier: { free: 8, premium: 16, pro: 32 },
      outputLanguages: ['auto'],
    },
  }),
}));

import EmbeddedToolPanel from '@/components/embedded-tool-panel';
import AudioWaveformPanel from '@/components/audio-waveform-panel';
import CaptionTranslatorPanel from '@/components/caption-translator-panel';
import ExtractAudioPanel from '@/components/extract-audio-panel';
import ExtractFramesPanel from '@/components/extract-frames-panel';
import ExtractVideoOnlyPanel from '@/components/extract-video-only-panel';
import MetadataInspectPanel from '@/components/metadata/metadata-inspect-panel';
import StitchAudioToVideoPanel from '@/components/stitch-audio-to-video-panel';
import SummarizePanel from '@/components/summarize-panel';
import VideoCompressorPanel from '@/components/video-compressor-panel';
import VideoTransformPanel from '@/components/video-transform-panel';
import VideoTrimmerPanel from '@/components/video-trimmer-panel';
import VoiceChangerPanel from '@/components/voices/voice-changer-panel';
import VoiceCloningPanel from '@/components/voices/voice-cloning-panel';
import VoiceDesignerPanel from '@/components/voices/voice-designer-panel';
import { ToolPanelShell } from '@/components/tools/tool-panel-shell';
import { getToolPanelShellLabels } from '@/components/tools/tool-panel-shell-labels';
import { SPECIALIZED_DROPZONES, describePanelChrome, panelHasOwnChip } from '@/components/tools/panel-chrome';
import panelsEn from '@/i18n/locales/en-us/interface/panels.json';

Object.assign(registry.real, {
  'audio-waveform-panel': AudioWaveformPanel,
  'caption-translator-panel': CaptionTranslatorPanel,
  'extract-audio-panel': ExtractAudioPanel,
  'extract-frames-panel': ExtractFramesPanel,
  'extract-video-only-panel': ExtractVideoOnlyPanel,
  'metadata-inspect-panel': MetadataInspectPanel,
  'stitch-audio-to-video-panel': StitchAudioToVideoPanel,
  'summarize-panel': SummarizePanel,
  'video-compressor-panel': VideoCompressorPanel,
  'video-transform-panel': VideoTransformPanel,
  'video-trimmer-panel': VideoTrimmerPanel,
  'voice-changer-panel': VoiceChangerPanel,
  'voice-cloning-panel': VoiceCloningPanel,
  'voice-designer-panel': VoiceDesignerPanel,
} as unknown as Record<string, React.ComponentType<Record<string, unknown>>>);

afterEach(cleanup);

const ROOT = join(__dirname, '..', '..');

/**
 * Tool pages that mount their own panel instead of the embedded one: the dedicated routes the
 * `[slug]` page refuses (read from that page, so a new one is picked up) and the Aperture
 * adjustment pages (a photo drop zone, no chip).
 */
const STATIC_ROUTE_SLUGS = new Set(
  [
    ...(/STATIC_ROUTE_SLUGS = new Set\(\[([^\]]*)\]\)/.exec(
      readFileSync(join(ROOT, 'app/(localized)/[lang]/tools/[slug]/page.tsx'), 'utf8'),
    )?.[1] ?? '').matchAll(/'([^']+)'/g),
  ].map((m) => m[1]),
);
const customPanel = (slug: string) =>
  STATIC_ROUTE_SLUGS.has(slug) || TOOL_PAGES.find((t) => t.slug === slug)?.embed.preset?.kind === 'photo';
const EMBEDDED = TOOL_PAGES.filter((t) => !customPanel(t.slug));

function i18n() {
  const inst = createI18nInstance('en-US');
  inst.addResourceBundle('en-US', 'interface', panelsEn, true, true);
  return inst;
}

const ALLOWANCE: Record<string, number> = { ops: 30, ai_ops: 10, export: 10 };
const RESOLVING = { loading: true, user: null, tier: 'anonymous', limits: null, usage: {}, resetsAt: null, allowanceOf: () => 0, openAuth: vi.fn() };
const SIGNED_IN = {
  loading: false,
  user: { uid: 'u1' },
  tier: 'free',
  limits: { maxFileBytes: 1024 ** 3 },
  usage: { ops: 0, ai_ops: 0, export: 0 },
  resetsAt: null,
  allowanceOf: (m: string) => ALLOWANCE[m] ?? 0,
  openAuth: vi.fn(),
};

const chips = (root: ParentNode) =>
  root.querySelectorAll('[data-testid="quota-chip"], [data-testid="quota-chip-skeleton"]').length;

function renderLive(page: (typeof TOOL_PAGES)[number]) {
  const { container } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nextProvider i18n={i18n()}>
        <EmbeddedToolPanel toolSlug={page.slug} {...page.embed} />
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return container;
}

describe('MM177: one quota chip per tool panel', () => {
  it('walks every tool page that mounts the embedded panel', () => {
    expect(STATIC_ROUTE_SLUGS.size).toBeGreaterThan(0);
    expect(EMBEDDED.length).toBeGreaterThan(80);
  });

  it.each(EMBEDDED.map((t) => t.slug))('%s: the empty live panel renders at most one chip', (slug) => {
    const page = TOOL_PAGES.find((t) => t.slug === slug)!;
    const chrome = describePanelChrome(page.embed);
    // The pages that used to show two: a SpecializedToolShell panel's chip is the only one.
    const shellPanel = !!chrome.specializedPanel && !!SPECIALIZED_DROPZONES[chrome.specializedPanel];

    h.auth = RESOLVING;
    const resolving = chips(renderLive(page));
    cleanup();
    h.auth = SIGNED_IN;
    const resolved = chips(renderLive(page));

    expect(resolving, 'while the tier resolves').toBeLessThanOrEqual(1);
    // Signed in on a counted plan, every tool page states its allowance exactly once.
    expect(resolved, 'signed in').toBe(1);
    // The pages that used to show two: SpecializedToolShell's chip is the one, from the start.
    if (shellPanel) expect(resolving).toBe(1);
  });

  it.each(EMBEDDED.map((t) => t.slug))('%s: the server shell reserves at most one chip', (slug) => {
    const page = TOOL_PAGES.find((t) => t.slug === slug)!;
    const { container } = render(
      <ToolPanelShell labels={getToolPanelShellLabels(page.embed, 'en-US')} {...page.embed} />,
    );
    expect(chips(container)).toBeLessThanOrEqual(1);
  });

  it('turns the panel chip off exactly for the focused panels that render their own', () => {
    for (const task of Object.keys(SPECIALIZED_DROPZONES)) expect(panelHasOwnChip(task as never), task).toBe(true);
    for (const task of ['voice_clone', 'voice_design', 'voice_convert', 'summarize_video', 'summarize_audio']) {
      expect(panelHasOwnChip(task as never), task).toBe(true);
    }
    // No chip of their own: the panel keeps its chip for these.
    for (const task of ['inspect_metadata', 'caption_translator', 'stitch_audio_to_video', 'compress_video', 'convert']) {
      expect(panelHasOwnChip(task as never), task).toBe(false);
    }
    expect(panelHasOwnChip(null)).toBe(false);
  });

  it('the custom tool panels (restoration, document scan) render one chip each', () => {
    for (const file of [
      'components/image-restore/image-restore-panel.tsx',
      'components/video-restore/video-restore-panel.tsx',
      'components/document-scan/document-scan-panel.tsx',
    ]) {
      const src = readFileSync(join(ROOT, file), 'utf8');
      expect(src.match(/<QuotaChip\b/g)?.length ?? 0, file).toBe(1);
    }
  });
});
