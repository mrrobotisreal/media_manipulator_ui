import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import { locales } from '@/i18n/locales';
import { getServerT } from '@/lib/i18n/server';
import type { YourFilesRow } from '@/components/how-it-works/your-files-section';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The beams are a client island mounted after idle; not under test here.
vi.mock('@/components/how-it-works/journey-beams', () => ({ JourneyBeams: () => null }));

import HowItWorksPage from './how-it-works';

/** The section's markup, from its opening tag to the next top-level section. */
function yourFiles(html: string): string {
  const start = html.indexOf('id="your-files"');
  expect(start).toBeGreaterThan(-1);
  const from = html.lastIndexOf('<section', start);
  const end = html.indexOf('data-section="how-failures"', start);
  return html.slice(from, end);
}

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

const ROW_COUNT = 8;
const CELLS: Array<keyof YourFilesRow> = ['tool', 'examples', 'uploaded', 'where', 'others', 'deleted'];

describe('MM193: "What happens to your file" on /how-it-works', () => {
  const html = renderToStaticMarkup(<HowItWorksPage locale="en-US" />);
  const section = yourFiles(html);

  it('is one section with id="your-files", replacing the old privacy and "where it runs" sections', () => {
    expect(html.match(/id="your-files"/g)).toHaveLength(1);
    expect(section).toMatch(/^<section[^>]*id="your-files"/);
    expect(section).toContain('data-section="how-your-files"');
    // The sticky header is 56-64 px: the anchor lands below it.
    expect(section).toMatch(/^<section[^>]*class="[^"]*\bscroll-mt-24\b/);
    expect(html).not.toContain('data-section="how-privacy"');
    expect(html).not.toContain('data-section="how-where"');
    expect(text(section)).toContain('What happens to your file');
  });

  it('holds one table: 8 tool rows (row headers) by 4 columns, with a caption', () => {
    expect(section.match(/<table/g)).toHaveLength(1);
    expect(section).toMatch(/<caption[^>]*>[^<]{20,}<\/caption>/);
    expect(section.match(/<th scope="col"/g)).toHaveLength(5);
    expect(section.match(/<th scope="row"/g)).toHaveLength(ROW_COUNT);
    expect(section.match(/<td /g)).toHaveLength(ROW_COUNT * 4);
    const tools = text(section);
    for (const tool of ['Converter tools', 'AI tools', 'Transcription and summaries', 'Voice tools', 'Darkroom', 'Aperture', 'Motion', 'Medi']) {
      expect(tools).toContain(tool);
    }
  });

  it('three notes under it (own GPU server, deletion, what Medi sends) and the Privacy Policy link', () => {
    for (const key of ['gpu', 'deletion', 'medi']) expect(section).toContain(`data-your-files-note="${key}"`);
    expect(section).toMatch(/<a href="\/privacy-policy"[^>]*data-track="how.your-files:privacy"[^>]*>Privacy Policy<\/a>/);
  });

  it('the Medi section has an id and links to the table (tracked)', () => {
    expect(html).toMatch(/<section[^>]*id="medi"[^>]*data-section="how-medi"/);
    const medi = html.slice(html.indexOf('id="medi"'));
    expect(medi).toMatch(/<a href="\/how-it-works#your-files"[^>]*data-track="how.medi:your-files"/);
  });

  it('a reviewed locale opens on the same anchor with its own links', () => {
    const ru = renderToStaticMarkup(<HowItWorksPage locale="ru-RU" />);
    expect(ru.match(/id="your-files"/g)).toHaveLength(1);
    expect(yourFiles(ru)).toContain('href="/ru/privacy-policy"');
    expect(ru).toContain('href="/ru/how-it-works#your-files"');
  });
});

/**
 * Decision 5's wording rules, over every locale's rendered section and the English source.
 * "No third-party AI" may appear only qualified by "for the media tools" (or the converter
 * tools) and with Medi beside it; no plan number is a literal in the section's code.
 */
describe('MM193 wording rules (decision 5, acceptance 4)', () => {
  const en = text(yourFiles(renderToStaticMarkup(<HowItWorksPage locale="en-US" />)));

  it('"no third-party" appears only with "for the media tools" in the same sentence, and Medi beside it', () => {
    const sentences = en.split(/(?<=[.!?])\s+/);
    const hits = sentences.filter((s) => /no third-party|third-party AI/i.test(s));
    expect(hits.length).toBeGreaterThan(0);
    for (const s of hits) expect(s).toMatch(/for the media tools/i);
    expect(en).toMatch(/Medi is the one exception/);
  });

  it('the guard itself fails on an unqualified sentence', () => {
    const bad = 'Your files never go to a third-party AI provider.';
    expect(/for the media tools/i.test(bad)).toBe(false);
  });

  it('"nothing is uploaded" appears only in the Motion row, where it is true', () => {
    const t = getServerT('interface', 'en-US');
    const rows = t('howItWorks.yourFiles.rows', { returnObjects: true }) as YourFilesRow[];
    const claims = rows.filter((r) => /^Nothing\b/.test(r.uploaded)).map((r) => r.tool);
    expect(claims).toEqual(['Motion']);
    expect(en).not.toMatch(/nothing is uploaded/i);
  });

  it('"after 24 hours" is said of guests only; signed-in users choose', () => {
    for (const m of en.matchAll(/[^.]*after 24 hours[^.]*\./g)) expect(m[0]).toMatch(/Guests|Without an account/);
    expect(en).toMatch(/Signed in: after the time you choose/);
  });

  it('names no competitor', () => {
    expect(en).not.toMatch(/ProMedia|OnMyDevice|OfflaneAI|BrowsersKit|remove\.bg|CapCut|Canva|Kapwing|Veed|Clideo|Adobe/i);
  });

  it('no plan number is a literal in the section or the view code', () => {
    for (const file of ['components/how-it-works/your-files-section.tsx', 'views/how-it-works.tsx']) {
      const code = readFileSync(join(process.cwd(), file), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/.*$/gm, '')
        .replace(/className="[^"]*"/g, '')
        .replace(/'[^']*\b(?:w|size|mt|mb|px|py|pt|pb|gap|gap-x|gap-y)-[^']*'/g, '');
      expect(code, file).not.toMatch(/\b\d+\s*(?:MB|GB|KB|min|minutes|hours|hr|seconds)\b/i);
      expect(code, file).not.toMatch(/\b(?:opsPerDay|aiOpsPerDay|maxFileBytes|maxVideoSeconds)\b/);
    }
  });

  it('the strings carry no plan limit: no file size or daily allowance in any locale', () => {
    for (const l of locales) {
      const s = text(yourFiles(renderToStaticMarkup(<HowItWorksPage locale={l.code} />)));
      expect(s, l.code).not.toMatch(/\d+\s*(?:MB|GB|Mo|Go|МБ|ГБ)\b/);
    }
  });
});

describe('MM193 locales: every locale renders the table in its own language', () => {
  const t = (code: string) => getServerT('interface', code);
  const enRows = t('en-US')('howItWorks.yourFiles.rows', { returnObjects: true }) as YourFilesRow[];

  it.each(locales.filter((l) => l.code !== 'en-US').map((l) => [l.code]))('%s: 8 rows, no English cell, no raw key', (code) => {
    const rows = t(code)('howItWorks.yourFiles.rows', { returnObjects: true }) as YourFilesRow[];
    expect(rows).toHaveLength(ROW_COUNT);
    rows.forEach((row, i) => {
      for (const cell of CELLS) {
        expect(row[cell], `${code} row ${i} ${cell}`).toBeTruthy();
        // Brand and product names may stay as they are (the tool column of the editor rows).
        const brandOnly = cell === 'tool' && ['Darkroom', 'Aperture', 'Motion', 'Medi'].includes(enRows[i].tool);
        if (!brandOnly) expect(row[cell], `${code} row ${i} ${cell}`).not.toBe(enRows[i][cell]);
      }
    });
    for (const key of ['title', 'intro', 'caption', 'providers', 'gpu.title', 'gpu.body', 'deletion.title', 'deletion.body', 'medi.title', 'medi.body', 'policy']) {
      const value = t(code)(`howItWorks.yourFiles.${key}`);
      expect(value, `${code} ${key}`).not.toBe(t('en-US')(`howItWorks.yourFiles.${key}`));
      expect(value, `${code} ${key}`).not.toContain('howItWorks.');
    }
    expect(t(code)('howItWorks.yourFiles.policy'), code).toMatch(/<link>[^<]+<\/link>/);
    expect(t(code)('howItWorks.medi.yourFilesLink'), code).not.toBe(t('en-US')('howItWorks.medi.yourFilesLink'));
  });
});
