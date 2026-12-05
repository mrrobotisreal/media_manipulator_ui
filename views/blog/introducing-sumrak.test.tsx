import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/image', () => ({
  default: (p: Record<string, unknown>) => <img src={String(p.src)} alt={String(p.alt)} />,
}));
vi.mock('@/components/analytics/content-read-tracker', () => ({ default: () => null }));
// The index's related-links strip is a client component that needs the app router.
vi.mock('@/components/related-links', () => ({ default: () => null }));

import IntroducingSumrak from './introducing-sumrak';
import BlogPage from '@/views/blog-index';
import { loadArticle } from '@/lib/blog/article-source';

const article = loadArticle('introducing-sumrak');

describe('/blog/introducing-sumrak page', () => {
  it('renders the whole article: headings, tables, code, formula, media', () => {
    const html = renderToStaticMarkup(<IntroducingSumrak locale="en-US" article={article} />);
    expect(html).toContain('Introducing: Сумрак (Sumrak)</h1>');
    expect(html).toContain('id="check-in-at-отель-сумрак"');
    expect(html.match(/<table/g)).toHaveLength(5);
    expect(html).toContain('&quot;ssa1p2-s12&quot;');
    expect(html).toContain('aria-label="readiness = (correct + 15) / (answered + 30)"');
    expect(html.match(/<video/g)).toHaveLength(5);
    expect(html).toContain('data-track="blog.video:introducing-sumrak:m8"');
    expect(html).toContain('<del>learning Russian</del>');
    expect(html).toContain('https://x.com/mitchwintrow/status/2124397245722435708');
    expect(html).toContain('I know which one I&#x27;m standing in now.');
    expect(html).not.toContain('data-testid="english-only-note"');
  });

  it('in another locale the chrome is translated and the body is marked English', () => {
    const html = renderToStaticMarkup(<IntroducingSumrak locale="ru-RU" article={article} />);
    expect(html).toContain('Эта статья на английском языке.');
    expect(html).toContain('Впервые опубликовано в X');
    expect(html).toContain('lang="en" dir="ltr" class="mx-auto mt-8 max-w-3xl"');
    expect(html).toContain('href="/ru/blog"');
  });

  it('is the first card on the blog index', () => {
    const html = renderToStaticMarkup(<BlogPage locale="en-US" />);
    const first = html.indexOf('/blog/introducing-sumrak');
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(html.indexOf('/blog/video/video-compression-guide'));
    expect(html).toContain('data-track="blog.card:introducing-sumrak"');
  });
});
