/**
 * The Сумрак post: Mitch's X Article hosted in full. The words are his, so the guard is that the
 * body here is the published text (docs/x-articles/sumrak/PUBLISHED.md) word for word, every
 * insert has a file, and the parser keeps what the page needs.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INTRODUCING_SUMRAK } from '@/content/blog/introducing-sumrak';
import { articleHeadings, fractionText, headingId, parseArticle, parseFraction, readMinutes } from './article';
import { loadArticle, readArticleSource } from './article-source';

const ROOT = join(__dirname, '..', '..');
const article = loadArticle('introducing-sumrak');

/** Words only: drops comments, Markdown markers and the italics re-split (the one allowed form change). */
const words = (md: string) =>
  md
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\[\[[^\]]*\]\]/g, ' ')
    .replace(/[*_>#`~|-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');

describe('introducing-sumrak post', () => {
  it('has the published title and every section', () => {
    expect(article.title).toBe("The language app I wanted didn’t exist. So I built it & now I'm hooked. Introducing: Сумрак (Sumrak)");
    const headings = articleHeadings(article);
    expect(headings[0]).toBe('The sun rises in the East... East Europe');
    expect(headings).toContain('Check in at Отель «Сумрак»');
    expect(headings.at(-1)).toBe('Twilight comes twice');
    expect(headings).toHaveLength(15);
  });

  it('is the published text, word for word (when the workspace copy is present)', () => {
    const published = join(ROOT, '..', '..', 'docs', 'x-articles', 'sumrak', 'PUBLISHED.md');
    if (!existsSync(published)) return; // CI has only this repo
    expect(words(readArticleSource('introducing-sumrak'))).toBe(words(readFileSync(published, 'utf8')));
  });

  it('every media insert maps to a file in public/', () => {
    const ids = article.segments.filter((s) => s.kind === 'media').map((s) => (s as { id: string }).id);
    expect(ids).toHaveLength(22);
    const media = INTRODUCING_SUMRAK.media as Record<string, { src: string; poster?: string; alt: string }>;
    for (const id of ids) {
      const m = media[id];
      expect(m, id).toBeTruthy();
      expect(m.alt.length, id).toBeGreaterThan(20);
      expect(existsSync(join(ROOT, 'public', m.src)), m.src).toBe(true);
      if (m.poster) expect(existsSync(join(ROOT, 'public', m.poster)), m.poster).toBe(true);
    }
    for (const img of [INTRODUCING_SUMRAK.cover, INTRODUCING_SUMRAK.banner]) expect(existsSync(join(ROOT, 'public', img.src))).toBe(true);
  });

  it('keeps the readiness formula as a fraction', () => {
    const formula = article.segments.find((s) => s.kind === 'formula') as { tex: string };
    const f = parseFraction(formula.tex)!;
    expect(fractionText(f)).toBe('readiness = (correct + 15) / (answered + 30)');
  });

  it('reads in about 25 minutes', () => {
    expect(readMinutes(article)).toBeGreaterThanOrEqual(20);
    expect(readMinutes(article)).toBeLessThanOrEqual(30);
  });
});

describe('parseArticle', () => {
  it('drops the cover and comments, splits media and formulas', () => {
    const p = parseArticle('<!-- x -->\n[[ COVER | c.jpg ]]\n# T\n\nA\n\n[[ M1 | a.mp4 | Cap ]]\n$$a = \\frac{b}{c}$$\nB');
    expect(p.title).toBe('T');
    expect(p.segments).toEqual([
      { kind: 'markdown', text: 'A' },
      { kind: 'media', id: 'M1', caption: 'Cap' },
      { kind: 'formula', tex: 'a = \\frac{b}{c}' },
      { kind: 'markdown', text: 'B' },
    ]);
  });

  it('heading ids keep Cyrillic', () => {
    expect(headingId('Check in at Отель «Сумрак»')).toBe('check-in-at-отель-сумрак');
  });
});
