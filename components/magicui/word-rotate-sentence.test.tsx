/**
 * MM148: the hero subtitle's Word Rotate. The plain static sentence is in the DOM once, as
 * sr-only text (screen readers, crawlers, the prerendered HTML); the rotating copy is
 * aria-hidden and reserves the widest word's width so nothing shifts.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';

import { WordRotateSentence } from './word-rotate-sentence';
import { splitTemplate } from '@/components/home/hero-subtitle';

afterEach(cleanup);

const SUBTITLE = 'Clean up image, video, and audio files in your browser.';
const props = {
  label: SUBTITLE,
  before: 'Clean up ',
  after: ' files in your browser.',
  words: ['image', 'video', 'audio'],
};

describe('WordRotateSentence (MM148)', () => {
  it('keeps the full static sentence as sr-only text', () => {
    render(<p data-testid="p"><WordRotateSentence {...props} /></p>);
    const sr = screen.getByText(SUBTITLE);
    expect(sr.className).toBe('sr-only');
    expect(sr.closest('[aria-hidden="true"]')).toBeNull();
  });

  it('hides the rotating copy from assistive tech', () => {
    render(<WordRotateSentence {...props} />);
    expect(screen.getByTestId('word-rotate-visible').getAttribute('aria-hidden')).toBe('true');
  });

  it('server-renders the static sentence and a still first word (no motion in SSR)', () => {
    const html = renderToStaticMarkup(<WordRotateSentence {...props} />);
    expect(html).toContain(`<span class="sr-only">${SUBTITLE}</span>`);
    // Every word is laid out invisibly in the frame (fixed width), plus the visible first word.
    for (const w of props.words) expect(html).toContain(`>${w}</span>`);
    expect(html.match(/invisible/g)?.length).toBe(3);
    expect(html).toContain('Clean up ');
  });

  it('splitTemplate splits a translated template around its placeholder', () => {
    expect(splitTemplate('Clean up \u2063 files.')).toEqual(['Clean up ', ' files.']);
    expect(splitTemplate('no placeholder')).toBeNull();
  });
});
