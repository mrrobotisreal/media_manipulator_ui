import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@/components/pricing/pricing-tracker', () => ({
  PricingTracker: () => null,
  PricingUpgradeLink: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock('@/components/pricing/currency-toggle', () => ({
  CurrencyToggle: ({ placement }: { placement: string }) => <div data-testid="currency-toggle" data-placement={placement} />,
}));
// MM147: the client islands added around the matrix (counter, beam, closing band).
vi.mock('@/components/stats/jobs-completed-counter', () => ({ JobsCompletedCounter: () => null }));
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => <span data-testid="border-beam" /> }));
vi.mock('@/components/pricing/pricing-final-band', () => ({
  PricingFinalBand: ({ labels, hasPro }: { labels: Record<string, string>; hasPro: boolean }) => (
    <div data-testid="pricing-final-band" data-has-pro={String(hasPro)}>{labels.premium}</div>
  ),
}));
vi.mock('@/components/pricing/premium-cta', async () => {
  const { formatPrice } = await import('@/lib/billing/price');
  type Prices = Record<'usd' | 'eur', { monthly?: number; yearly?: number }>;
  return {
    CheckoutCancelledNote: () => null,
    PricingIntervalToggle: () => <div data-testid="interval-toggle" />,
    // Echo what the island receives, formatted the way the island formats it (MM69).
    PlanPricing: ({ plan, labels, purchasable, prices }: { plan: string; labels: Record<string, string>; purchasable: boolean; prices: Prices }) => (
      <div data-plan-island={plan} data-purchasable={String(purchasable)}>
        {(['usd', 'eur'] as const).map((c) => `${formatPrice(prices[c].monthly ?? 0, c)}${labels.perMonth} ${formatPrice(prices[c].yearly ?? 0, c)}${labels.perYear}`).join(' | ')} {labels.yearlyBonus}
      </div>
    ),
  };
});

import PricingView from './pricing';
import type { TiersResponse, TierLimits } from '@/lib/auth/accountApi';
import { tiersFixture } from '@/lib/billing/test-utils';

const limits = (hours: number): TierLimits => ({
  opsPerDay: 5, aiOpsPerDay: 1, exportsPerDay: 1, maxFileBytes: 200 * 1024 * 1024, maxVideoSeconds: 300,
  maxOutputHeight: 1080, maxLadderHeight: 1080, studioProjects: 1, priorityGpu: false,
  resultRetentionHours: hours, adsRemoved: false,
});
const data: TiersResponse = {
  tiers: [
    { tier: 'anonymous', limits: limits(24) },
    { tier: 'free', limits: limits(4320) },
    { tier: 'premium', limits: limits(4320) },
  ],
  premiumPurchasable: true,
  premiumPriceUSD: 7,
  premiumPriceYearlyUSD: 70,
};

describe('pricing page retention wording (MM26)', () => {
  it('drops the "Results kept for" row and prints the You-choose line', () => {
    const html = renderToStaticMarkup(<PricingView data={data} />);
    expect(html).not.toContain('Results kept for');
    expect(html).not.toMatch(/6 months|180 days/);
    expect(html).toContain('You choose: 24 hours to 2 years');
    expect(html).toContain('Guests without an account: 24 hours');
  });

  it.each(['de-DE', 'es-ES', 'he-IL', 'ru-RU', 'uk-UA'])('%s renders the retention note without the old row', (loc) => {
    const html = renderToStaticMarkup(<PricingView data={data} locale={loc} />);
    expect(html).toContain('data-testid="pricing-retention-note"');
    expect(html).not.toContain('Results kept for');
  });
});

describe('three-column pricing (MM40 decision 1)', () => {
  const served = tiersFixture();
  const html = renderToStaticMarkup(<PricingView data={served} />);

  it('renders Free, Premium and Pro panels plus the anonymous strip, and four table columns', () => {
    for (const tier of ['free', 'premium', 'pro']) expect(html).toContain(`data-testid="pricing-panel-${tier}"`);
    expect(html).toContain('data-testid="pricing-anonymous"');
    for (const tier of ['anonymous', 'free', 'premium', 'pro']) expect(html).toContain(`data-tier="${tier}" data-row="opsPerDay"`);
    expect(html).toContain('data-plan-island="premium"');
    expect(html).toContain('data-plan-island="pro"');
  });

  it('MM147: Premium is the recommended panel with the beam, Free and the anonymous strip stay quiet, the band closes the page', () => {
    expect(html).toMatch(/data-testid="pricing-panel-premium"[^>]*><span data-testid="border-beam"><\/span>/);
    expect(html.match(/data-testid="border-beam"/g)).toHaveLength(1);
    expect(html).toContain('data-testid="premium-badge"');
    expect(html).toContain('>Recommended</span>');
    expect(html).toMatch(/class="[^"]*bg-transparent[^"]*" data-testid="pricing-panel-free"/);
    expect(html).toMatch(/class="[^"]*bg-transparent[^"]*" data-testid="pricing-anonymous"/);
    expect(html).toMatch(/class="[^"]*bg-surface-raised[^"]*" data-testid="pricing-panel-pro"/);
    expect(html).toMatch(/data-testid="pricing-final-band" data-has-pro="true">Upgrade to Premium</);
    expect(html.indexOf('pricing-final-band')).toBeGreaterThan(html.lastIndexOf('<dt'));
    expect(html).toMatch(/^<div class="mm-motion-always /);
  });

  it('badges Pro "Best for Motion" and shows one shared interval toggle with the currency toggle beside it', () => {
    expect(html).toContain('data-testid="pro-badge"');
    expect(html).toContain('Best for Motion');
    expect(html.match(/data-testid="interval-toggle"/g)).toHaveLength(1);
    // MM69: one USD / EUR toggle in the same row.
    expect(html).toMatch(/data-testid="pricing-toggles"[^>]*><div data-testid="interval-toggle"><\/div><div data-testid="currency-toggle" data-placement="pricing">/);
  });

  it('prices both paid columns from the served numerals in both currencies, months free derived', () => {
    expect(html).toMatch(/data-plan-island="premium"[^>]*>\$9\/mo \$90\/yr \| €9\/mo €90\/yr 2 months free/);
    expect(html).toMatch(/data-plan-island="pro"[^>]*>\$17\/mo \$170\/yr \| €17\/mo €170\/yr 2 months free/);
  });

  it('MM69: reads prices.eur when the API sends it, the legacy *USD fields otherwise', () => {
    const served2 = { ...tiersFixture(), defaultCurrency: 'eur' as const, prices: {
      usd: { premiumMonthly: 9, premiumYearly: 90, proMonthly: 17, proYearly: 170 },
      eur: { premiumMonthly: 11, premiumYearly: 110, proMonthly: 19, proYearly: 190 },
    } };
    const out = renderToStaticMarkup(<PricingView data={served2} />);
    expect(out).toMatch(/data-plan-island="premium"[^>]*>\$9\/mo \$90\/yr \| €11\/mo €110\/yr/);
    expect(out).toMatch(/data-plan-island="pro"[^>]*>\$17\/mo \$170\/yr \| €19\/mo €190\/yr/);
  });

  it('passes proPurchasable through: the island renders "not available" when false', () => {
    const off = renderToStaticMarkup(<PricingView data={tiersFixture({ proPurchasable: false })} />);
    expect(off).toContain('data-plan-island="pro" data-purchasable="false"');
    expect(off).toContain('data-plan-island="premium" data-purchasable="true"');
  });

  it('every limit cell is the served value (Pro ops 700, AI 200, Motion 30/25)', () => {
    const cell = (tier: string, row: string) => {
      const m = html.match(new RegExp(`data-tier="${tier}" data-row="${row}"><span[^>]*>([^<]*)<`));
      return m?.[1];
    };
    expect(cell('pro', 'opsPerDay')).toBe('700');
    expect(cell('pro', 'aiOpsPerDay')).toBe('200');
    expect(cell('pro', 'exportsPerDay')).toBe('700');
    expect(cell('premium', 'opsPerDay')).toBe('300');
    expect(cell('pro', 'vectorExportsPerDay')).toBe('30');
    expect(cell('pro', 'vectorProjects')).toBe('25');
    expect(cell('anonymous', 'vectorProjects')).toBe('1, local only');
    expect(cell('premium', 'studioProjects')).toBe('Unlimited');
    expect(cell('pro', 'maxFileBytes')).toBe('5 GB');
  });

  it('MM100: the three Aperture rows are the served photo fields; the anonymous project is browser-only', () => {
    const photoHtml = renderToStaticMarkup(<PricingView data={tiersFixture({ withPhoto: true })} />);
    const cell = (tier: string, row: string) => photoHtml.match(new RegExp(`data-tier="${tier}" data-row="${row}"><span[^>]*>([^<]*)<`))?.[1];
    expect(cell('anonymous', 'photoProjects')).toBe('1, in this browser only');
    expect(cell('free', 'photoProjects')).toBe('5');
    expect(cell('premium', 'photoProjects')).toBe('50');
    expect(cell('pro', 'photoProjects')).toBe('Unlimited');
    expect(cell('free', 'photoMaxMegapixels')).toBe('12 MP');
    expect(cell('pro', 'photoMaxMegapixels')).toBe('120 MP');
    expect(cell('anonymous', 'photoBatch')).toBe('Not available');
    expect(cell('free', 'photoBatch')).toBe('3');
    expect(cell('premium', 'photoBatch')).toBe('10');
    expect(cell('pro', 'photoBatch')).toBe('25');
    expect(photoHtml).toContain('Saved Aperture projects');
    expect(photoHtml).toContain('What does Aperture cost?');
    expect(photoHtml).toContain('one AI job');
  });

  it('MM118: the Darkroom export formats row lists each tier\'s served formats', () => {
    const anon = ['mp4', 'mp3', 'wav', 'h264', 'aac', 'pcm_s16le'];
    const fixture = tiersFixture();
    const sets: Record<string, [string[], boolean]> = {
      anonymous: [anon, false],
      free: [[...anon, 'hevc'], false],
      premium: [[...anon, 'hevc', 'mov', 'mkv'], true],
      pro: [[...anon, 'hevc', 'mov', 'mkv'], true],
    };
    const withStudio = { ...fixture, tiers: fixture.tiers.map((x) => ({ ...x, limits: { ...x.limits, studioFormats: sets[x.tier][0], studioAdvanced: sets[x.tier][1] } })) };
    const html = renderToStaticMarkup(<PricingView data={withStudio} />);
    const cell = (tier: string) => html.match(new RegExp(`data-tier="${tier}" data-row="studioFormats"><span[^>]*>([^<]*)<`))?.[1];
    expect(cell('anonymous')).toBe('MP4 (H.264), MP3, WAV');
    expect(cell('free')).toBe('MP4 (H.264, H.265), MP3, WAV');
    expect(cell('premium')).toBe('MP4 (H.264, H.265), MOV (H.264, H.265), MKV (H.264, H.265), MP3, WAV · Advanced settings');
    expect(html).toContain('Darkroom export formats');
    // MM119: Premium's served set gains WebM, .opus, VP9, Vorbis and embedded captions.
    const mm119 = [...anon, 'hevc', 'mov', 'mkv', 'webm', 'opus', 'vp9', 'vorbis', 'subs_embedded'];
    const withMM119 = { ...fixture, tiers: fixture.tiers.map((x) => ({ ...x, limits: { ...x.limits, studioFormats: x.tier === 'premium' ? mm119 : sets[x.tier][0], studioAdvanced: sets[x.tier][1] } })) };
    const html119 = renderToStaticMarkup(<PricingView data={withMM119} />);
    const cell119 = html119.match(/data-tier="premium" data-row="studioFormats"><span[^>]*>([^<]*)</)?.[1];
    expect(cell119).toBe('MP4 (H.264, H.265), MOV (H.264, H.265), MKV (H.264, H.265, VP9), WebM (VP9), MP3, WAV, Opus · Opus, Vorbis audio · Embedded captions · Advanced settings');
    // MM120: Pro's served set adds AV1, ProRes, FLAC and 24-bit PCM: the Pro column names them.
    const mm120 = [...mm119, 'flac', 'av1', 'prores', 'pcm_s24le'];
    const withMM120 = { ...fixture, tiers: fixture.tiers.map((x) => ({ ...x, limits: { ...x.limits, studioFormats: x.tier === 'pro' ? mm120 : x.tier === 'premium' ? mm119 : sets[x.tier][0], studioAdvanced: sets[x.tier][1] } })) };
    const html120 = renderToStaticMarkup(<PricingView data={withMM120} />);
    const proCell = html120.match(/data-tier="pro" data-row="studioFormats"><span[^>]*>([^<]*)</)?.[1];
    expect(proCell).toBe(
      'MP4 (H.264, H.265, AV1), MOV (H.264, H.265, ProRes 422), MKV (H.264, H.265, VP9, AV1), WebM (VP9, AV1), MP3, WAV, Opus, FLAC · Opus, Vorbis audio · Lossless FLAC, PCM 24-bit · Embedded captions · Advanced settings',
    );
    expect(html120.match(/data-tier="premium" data-row="studioFormats"><span[^>]*>([^<]*)</)?.[1]).toBe(cell119);
    // An API before MM118 hides the row.
    expect(renderToStaticMarkup(<PricingView data={fixture} />)).not.toContain('data-row="studioFormats"');
  });

  it('MM100: a payload without photo fields hides the Aperture rows and does not crash', () => {
    const out = renderToStaticMarkup(<PricingView data={tiersFixture()} />);
    for (const row of ['photoProjects', 'photoMaxMegapixels', 'photoBatch']) expect(out).not.toContain(`data-row="${row}"`);
    expect(out).toContain('data-row="opsPerDay"');
  });

  it('MM236: the two restoration rows are the served lengths; a plan without long mode says so', () => {
    const withRestore = tiersFixture();
    const served: Record<string, [number, number]> = { anonymous: [12, 0], free: [24, 0], premium: [24, 180], pro: [24, 420] };
    for (const entry of withRestore.tiers) {
      const [clip, long] = served[entry.tier];
      Object.assign(entry.limits, { restoreClipSeconds: clip, restoreLongSeconds: long });
    }
    const out = renderToStaticMarkup(<PricingView data={withRestore} />);
    const cell = (tier: string, row: string) => out.match(new RegExp(`data-tier="${tier}" data-row="${row}"><span[^>]*>([^<]*)<`))?.[1];
    expect(cell('anonymous', 'restoreClipSeconds')).toBe('12 sec');
    expect(cell('free', 'restoreClipSeconds')).toBe('24 sec');
    expect(cell('free', 'restoreLongSeconds')).toBe('Not available');
    expect(cell('premium', 'restoreLongSeconds')).toBe('3 min');
    expect(cell('pro', 'restoreLongSeconds')).toBe('7 min');
    expect(out).toContain('AI video restoration clip');
    expect(out).toContain('Long video restoration');
    // An API before MM236: no restoration rows.
    const old = renderToStaticMarkup(<PricingView data={tiersFixture()} />);
    expect(old).not.toContain('data-row="restoreClipSeconds"');
    expect(old).not.toContain('data-row="restoreLongSeconds"');
  });

  it('a changed table changes the page: nothing is a literal', () => {
    const retuned = tiersFixture();
    const pro = retuned.tiers.find((x) => x.tier === 'pro')!.limits;
    pro.opsPerDay = 1234;
    pro.exportsPerDay = 1235;
    pro.vectorExportsPerDay = 77;
    retuned.proPriceUSD = 21;
    const out = renderToStaticMarkup(<PricingView data={retuned} />);
    expect(out).toContain('>1234<');
    expect(out).toContain('>77<');
    expect(out).toContain('$21/mo');
    expect(out).not.toContain('>700<');
  });

  it('MM209: the AI app connector row shows only while features.connector is on, from the served numbers', () => {
    const withConnector = tiersFixture();
    const calls: Record<string, number> = { anonymous: 0, free: 11, premium: 222, pro: -1 };
    for (const entry of withConnector.tiers) (entry.limits as TierLimits).connectorCallsPerDay = calls[entry.tier];
    const cell = (out: string, tier: string) => out.match(new RegExp(`data-tier="${tier}" data-row="connectorCallsPerDay"><span[^>]*>([^<]*)<`))?.[1];

    // Operators only (MCP_PUBLIC off), or an API that did not answer /features: no row.
    for (const features of [undefined, { connector: false }]) {
      expect(renderToStaticMarkup(<PricingView data={withConnector} features={features} />)).not.toContain('data-row="connectorCallsPerDay"');
    }
    const on = renderToStaticMarkup(<PricingView data={withConnector} features={{ connector: true }} />);
    expect(on).toContain('AI app connector calls per day (beta)');
    expect(cell(on, 'anonymous')).toBe('Sign in to use');
    expect(cell(on, 'free')).toBe('11');
    expect(cell(on, 'premium')).toBe('222');
    expect(cell(on, 'pro')).toBe('Unlimited');
    // An API from before MM208 serves no field: no row even with the switch on.
    expect(renderToStaticMarkup(<PricingView data={tiersFixture()} features={{ connector: true }} />)).not.toContain('data-row="connectorCallsPerDay"');
  });

  it('an API without Motion fields or a Pro row degrades: no Motion rows, no Pro column', () => {
    const out = renderToStaticMarkup(<PricingView data={data} />);
    expect(out).not.toContain('data-row="vectorExportsPerDay"');
    expect(out).not.toContain('data-plan-island="pro"');
    expect(out).not.toContain('pricing-motion-note');
  });

  it('uses logical properties only (RTL-safe for Hebrew)', () => {
    const he = renderToStaticMarkup(<PricingView data={served} locale="he-IL" />);
    expect(he).toContain('data-plan-island="pro"');
    expect(he).not.toMatch(/\b(text-left|text-right|pl-\d|pr-\d|ml-\d|mr-\d|left-\d|right-\d)\b/);
  });
});

describe('no numeric literal for limits or prices in views/pricing.tsx (MM40 acceptance 2)', () => {
  const source = readFileSync(join(__dirname, 'pricing.tsx'), 'utf8')
    // Comments may cite numbers; code may not.
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    // Tailwind classes carry numbers (bg-premium/15, py-12); they are styling, not limits.
    .replace(/className=("[^"]*"|\{[^}]*\})/g, '');

  it('names no price and no limit value', () => {
    for (const n of ['8', '80', '15', '150', '300', '700', '60', '120', '100', '200', '1080', '1440', '2160']) {
      expect(source).not.toMatch(new RegExp(`[^\\w.-]${n}[^\\w.%-]`));
    }
    expect(source).not.toMatch(/\$\d/);
    expect(source).not.toMatch(/'\$'|`\$\$\{/);
  });
});

describe('MM153: the reviews marquee slot', () => {
  it('sits after the tier panels and the table, before the FAQ; nothing renders without it', () => {
    const html = renderToStaticMarkup(<PricingView data={tiersFixture()} reviews={<section data-testid="reviews-slot" />} />);
    const table = html.indexOf('data-testid="pricing-table"');
    const slot = html.indexOf('data-testid="reviews-slot"');
    const faq = html.indexOf('Frequently asked') >= 0 ? html.indexOf('Frequently asked') : html.indexOf('<dl class="mt-5 grid gap-5">');
    expect(table).toBeGreaterThan(-1);
    expect(slot).toBeGreaterThan(table);
    expect(faq).toBeGreaterThan(slot);
    expect(renderToStaticMarkup(<PricingView data={tiersFixture()} />)).not.toContain('reviews-slot');
  });
});

describe('MM176: the FAQ anchor', () => {
  it('the questions section is #faq, with a scroll margin that clears the sticky header', () => {
    const html = renderToStaticMarkup(<PricingView data={tiersFixture()} />);
    const section = /<section[^>]*data-section="pricing-faq"[^>]*>/.exec(html)?.[0] ?? '';
    expect(section).toContain('id="faq"');
    // The header is h-14 (56px) / md:h-16 (64px); scroll-mt-24 is 96px.
    expect(section).toMatch(/\bscroll-mt-24\b/);
    expect(html.match(/id="faq"/g)).toHaveLength(1);
  });
});
