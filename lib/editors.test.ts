import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { locales } from '@/i18n/locales';
import { EDITORS, EDITORS_LABEL_KEY, editorDescriptorKey, editorForToolSlug } from './editors';

const LOCALES_DIR = join(__dirname, '..', 'i18n', 'locales');
const core = (code: string) =>
  JSON.parse(readFileSync(join(LOCALES_DIR, code.toLowerCase(), 'interface', '_core.json'), 'utf8')) as Record<string, unknown>;
const lookup = (bundle: Record<string, unknown>, key: string) =>
  key
    .replace(/^interface:/, '')
    .split('.')
    .reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], bundle);

describe('MM181 lib/editors.ts', () => {
  it('lists the four editors, in order, with their landing pages', () => {
    expect(EDITORS.map((e) => [e.id, e.brand, e.href])).toEqual([
      ['studio', 'Darkroom', '/tools/content-studio'],
      ['photo', 'Aperture', '/tools/aperture'],
      ['vector', 'Motion', '/tools/motion'],
      ['assistant', 'Medi', '/tools/medi'],
    ]);
  });

  it('English descriptors are the ticket’s four', () => {
    const en = core('en-US');
    expect(EDITORS.map((e) => lookup(en, editorDescriptorKey(e.id)))).toEqual([
      'Video editor',
      'Photo editor',
      'SVG animator',
      'AI copilot',
    ]);
    expect(lookup(en, EDITORS_LABEL_KEY)).toBe('Editors');
  });

  it.each(locales.filter((l) => l.code !== 'en-US').map((l) => [l.code]))(
    '%s translates every descriptor and the menu label (no English left, no brand inside)',
    (code) => {
      const en = core('en-US');
      const local = core(code);
      for (const key of [EDITORS_LABEL_KEY, ...EDITORS.map((e) => editorDescriptorKey(e.id))]) {
        const value = lookup(local, key);
        expect(typeof value, `${code} ${key}`).toBe('string');
        expect(value, `${code} ${key}`).not.toBe(lookup(en, key));
        for (const editor of EDITORS) expect(value as string, `${code} ${key}`).not.toContain(editor.brand);
      }
    },
  );

  it('finds an editor by its tool slug, and nothing for an ordinary tool', () => {
    expect(editorForToolSlug('medi')?.id).toBe('assistant');
    expect(editorForToolSlug('content-studio')?.id).toBe('studio');
    expect(editorForToolSlug('compress-video')).toBeUndefined();
  });
});
