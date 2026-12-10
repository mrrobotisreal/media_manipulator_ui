/**
 * MM185: the compress-video page has one section per size preset (no separate pages), each with
 * its anchor, its number and a "Use this size" link that selects the panel's chip.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/components/tools/tool-analytics-boundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/tools/embedded-tool-panel-client', () => ({
  default: () => <section data-section="tool-panel" data-testid="panel-island" />,
}));
vi.mock('@/components/history/recent-strip', () => ({ RecentStrip: () => null }));
vi.mock('@/components/ad-banner', () => ({ default: () => null }));
vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => null }));

import ToolLandingPage from './tool-landing-page';
import { SizePresetLink } from './size-preset-link';
import { PRESET_HASH_EVENT } from '@/components/video-compressor-panel';
import { getLocalizedToolBySlug } from '@/i18n/toolPageContent';
import { TOOL_PAGES } from '@/content/toolPages';
import { VIDEO_SIZE_PRESETS } from '@/lib/compressPresets';
import { tiersFixture } from '@/lib/billing/test-utils';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => tiersFixture() })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function doc(slug: string, locale = 'en-US') {
  const tool = getLocalizedToolBySlug(slug, locale)!;
  const html = renderToStaticMarkup(<ToolLandingPage tool={tool} locale={locale} />);
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('MM185: preset sections on /tools/compress-video', () => {
  it('renders one section per preset with its anchor, heading number and link', () => {
    const d = doc('compress-video');
    for (const preset of VIDEO_SIZE_PRESETS) {
      const section = d.getElementById(preset.id);
      expect(section, preset.id).not.toBeNull();
      expect(section!.querySelector('h3')!.textContent).toContain(String(preset.megabytes));
      const link = section!.querySelector(`a[href="#${preset.id}"]`);
      expect(link?.getAttribute('data-track')).toBe(`tool.size-preset:${preset.id}`);
    }
  });

  it('every locale renders the same three anchors', () => {
    for (const locale of ['de-DE', 'ru-RU', 'uk-UA', 'ja-JP', 'ar-SA']) {
      const d = doc('compress-video', locale);
      expect(VIDEO_SIZE_PRESETS.map((p) => Boolean(d.getElementById(p.id))), locale).toEqual([true, true, true]);
    }
  });

  it('only compress-video has preset sections (no page farm)', () => {
    expect(TOOL_PAGES.filter((t) => t.sizePresets?.length).map((t) => t.slug)).toEqual(['compress-video']);
    expect(doc('compress-image').querySelector('[data-section="tool-size-presets"]')).toBeNull();
  });

  it('the copy names the chip sizes the panel uses', () => {
    const tool = TOOL_PAGES.find((t) => t.slug === 'compress-video')!;
    for (const preset of VIDEO_SIZE_PRESETS) {
      const s = tool.sizePresets!.find((x) => x.id === preset.id)!;
      expect(s.heading).toContain(`${preset.megabytes} MB`);
      expect(tool.faq.some((f) => f.answer.includes(`${preset.megabytes} MB`))).toBe(true);
    }
  });
});

describe('MM185: "Use this size" selects the chip', () => {
  it('writes the anchor and tells the panel, without a page jump', () => {
    window.history.replaceState(null, '', '/tools/compress-video');
    const heard = vi.fn();
    window.addEventListener(PRESET_HASH_EVENT, heard);
    render(<SizePresetLink id="whatsapp">Use this size</SizePresetLink>);
    fireEvent.click(screen.getByText('Use this size'));
    expect(window.location.hash).toBe('#whatsapp');
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener(PRESET_HASH_EVENT, heard);
  });
});
