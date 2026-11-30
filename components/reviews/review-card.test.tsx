/**
 * MM153: the review card (design REVIEWS.md §4.5) in every attribution mode, with RTL text,
 * the language-tag rule and the plan badge rule.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { fixtureReviews } from './reviews.fixtures';
import { monogramTone, ReviewCard, reviewInitials, type ReviewCardLabels } from './review-card';

const labels: ReviewCardLabels = {
  stars: '{{rating}} out of 5 stars',
  anonymous: 'Anonymous',
  used: 'Used',
  language: 'Written in {{language}}',
  plan: { premium: 'Premium', pro: 'Pro' },
};
const [base] = fixtureReviews(1);
const render = (over: Partial<typeof base> = {}, pageLocale = 'en-US') =>
  renderToStaticMarkup(<ReviewCard review={{ ...base, ...over }} labels={labels} toolName="Compress Video" pageLocale={pageLocale} />);

describe('ReviewCard', () => {
  it('is a figure with a blockquote and a figcaption', () => {
    const html = render();
    expect(html).toMatch(/<figure[^>]*>[\s\S]*<blockquote[\s\S]*<\/blockquote>[\s\S]*<figcaption[\s\S]*<\/figcaption><\/figure>/);
  });

  it('name + initial: monogram initials, name, role and the plan badge', () => {
    const html = render({ display_name: 'Mitch W.', role: 'Wedding videographer', tier: 'pro' });
    expect(html).toContain('>MW<');
    expect(html).toContain('Mitch W.');
    expect(html).toContain('Wedding videographer');
    expect(html).toContain('>Pro<');
  });

  it('first name only: one initial', () => {
    const html = render({ display_name: 'Priya', role: null, tier: 'premium' });
    expect(html).toContain('>P<');
    expect(html).toContain('>Premium<');
  });

  it('anonymous: neutral glyph, "Anonymous", no initials', () => {
    const html = render({ display_name: null });
    expect(html).toContain('data-monogram="anonymous"');
    expect(html).toContain('Anonymous');
  });

  it('free shows no plan badge', () => {
    const html = render({ tier: 'free' });
    expect(html).not.toContain('data-slot="badge"');
  });

  it('stars are announced as text; the icons are hidden', () => {
    const html = render({ rating: 4 });
    expect(html).toContain('<span class="sr-only">4 out of 5 stars</span>');
    expect(html.match(/lucide-star[^"]*" aria-hidden="true"/g)).toHaveLength(5);
    expect(html.match(/lucide-star[^"]*fill-current/g)).toHaveLength(4);
  });

  it('quote direction follows its text (RTL review on an English page)', () => {
    const html = render({ body: 'أداة رائعة لتفريغ الفيديو إلى نص.', locale: 'ar-sa' });
    expect(html).toMatch(/<blockquote lang="ar-sa" dir="auto"/);
    expect(html).toContain('data-review-language="ar-sa"');
    expect(html).toContain('Written in Arabic');
  });

  it('no language tag when the review shares the page language', () => {
    expect(render({ locale: 'en-gb' })).not.toContain('data-review-language');
    expect(render({ locale: 'de-de' }, 'de-DE')).not.toContain('data-review-language');
  });

  it('the proof line names the tool and the month', () => {
    const html = render({ created_at: '2026-11-15T12:00:00Z' });
    expect(html).toContain('data-review-proof');
    expect(html).toContain('Used');
    expect(html).toContain('Compress Video');
    expect(html).toMatch(/<time datetime="2026-11-15T12:00:00Z"/i);
    expect(html).toContain('Nov 2026');
  });

  it('monogram tone is stable per id and uses both tints', () => {
    expect(monogramTone('a')).toBe(monogramTone('a'));
    expect(new Set(fixtureReviews(18).map((r) => monogramTone(r.id)))).toEqual(new Set(['coral', 'teal']));
    expect(reviewInitials('سارة م.')).toBe('سم');
  });
});
