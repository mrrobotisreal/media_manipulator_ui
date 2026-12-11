import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { locales } from '@/i18n/locales';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));
vi.mock('next/image', () => ({
  // eslint-disable-next-line jsx-a11y/alt-text
  default: (props: Record<string, unknown>) => <img {...(props as React.ImgHTMLAttributes<HTMLImageElement>)} />,
}));
vi.mock('@/components/related-links', () => ({ default: () => null }));
vi.mock('@/components/promo/lazy-border-beam', () => ({ LazyBorderBeam: () => null }));

import HomeContent from './home-content';
import AboutPage from '@/views/about';
import { AI_NOTE_ID } from './ai-fine-print';

const pages = (dir: string) =>
  JSON.parse(readFileSync(join(__dirname, '..', '..', 'i18n', 'locales', dir, 'interface', 'pages.json'), 'utf8'));
const en = pages('en-us');
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();

/** The marker, the note and their wiring, in one rendered page. */
function checkFinePrint(html: string, prefix: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const markers = doc.querySelectorAll('[data-ai-note-marker]');
  const notes = doc.querySelectorAll('[data-ai-note]');
  expect(markers.length).toBe(1);
  expect(notes.length).toBe(1);
  const marker = markers[0] as HTMLAnchorElement;
  const note = notes[0] as HTMLElement;
  // The marker jumps to the note and is described by it; its own name is real text (sr-only).
  expect(marker.getAttribute('href')).toBe(`#${AI_NOTE_ID}`);
  expect(marker.getAttribute('aria-describedby')).toBe(AI_NOTE_ID);
  expect(note.id).toBe(AI_NOTE_ID);
  expect(marker.querySelector('.sr-only')?.textContent?.trim().length).toBeGreaterThan(5);
  // The note is visible paragraph text (not a tooltip), and links to How it works' file table.
  expect(note.tagName).toBe('P');
  expect(note.querySelector('a')?.getAttribute('href')).toBe(`${prefix}/how-it-works#your-files`);
  return { marker, note };
}

describe('MM228: the fine print under "no third-party AI on your files"', () => {
  it('home: the promise keeps its strength and the note names Medi, Anthropic and what is never sent', () => {
    const html = renderToStaticMarkup(<HomeContent locale="en-US" />);
    const { note } = checkFinePrint(html, '');
    expect(text(html)).toContain('No third-party AI on your files.');
    expect(text(html)).toContain('your files are never sent to an outside AI provider');
    const n = text(note.innerHTML);
    for (const fact of ['Medi', 'OpenRouter', "Anthropic's Claude", 'only to answer you or make your edit', 'original files', "account's name or email", 'IP address', 'not used to train models', 'AI app you connect yourself']) {
      expect(n).toContain(fact);
    }
    // The note sits inside the "What we don't do" panel, after its list.
    const section = html.slice(html.indexOf('data-section="home-what-we-dont"'));
    expect(section.indexOf('data-ai-note=""')).toBeGreaterThan(section.indexOf('</ul>'));
  });

  it('about: the same marker and note under the local-AI card, and no site-wide "no third-party AI" sentence left', () => {
    const html = renderToStaticMarkup(<AboutPage locale="en-US" />);
    checkFinePrint(html, '');
    expect(html).not.toContain('no third-party AI integrations');
    expect(html).not.toContain('runs entirely on infrastructure we own');
  });

  it.each(locales.map((l) => [l.code, l.prefix] as const))('%s: marker, note and link render, with no raw tag', (code, prefix) => {
    const dir = code.toLowerCase();
    for (const html of [renderToStaticMarkup(<HomeContent locale={code} />), renderToStaticMarkup(<AboutPage locale={code} />)]) {
      expect(html).not.toMatch(/&lt;\/?(fn|link|strong)&gt;/);
      checkFinePrint(html, code === 'en-US' ? '' : `/${prefix}`);
    }
    if (code === 'en-US') return;
    // Translated: the note, its marker name and the promise differ from English.
    const loc = pages(dir).homeContent.whatWeDont;
    expect(loc.aiNote).not.toBe(en.homeContent.whatWeDont.aiNote);
    expect(loc.aiNoteRef).not.toBe(en.homeContent.whatWeDont.aiNoteRef);
    expect(loc.items[0]).not.toBe(en.homeContent.whatWeDont.items[0]);
    expect(loc.items[0]).toContain('<fn></fn>');
    expect(pages(dir).about.whyChoose.localAi.body).toContain('<fn></fn>');
    expect(loc.aiNote).toMatch(/<link>[^<]+<\/link>/);
  });
});
