/**
 * MM225: every dialog says what it is about, or says on purpose that its title is enough.
 *
 * Radix Dialog points each dialog's `aria-describedby` at its Description's id. With no
 * Description rendered the attribute points at nothing, a screen reader gets no description,
 * and Radix logs "Missing `Description` or `aria-describedby={undefined}`" every time the
 * dialog opens (in production too: Radix 1.1.16 has no development guard on the check).
 *
 * This scans the source of every Sheet, Dialog, AlertDialog and Drawer content element in
 * `components/`, `app/` and `views/`. Each must either render a Description inside it, or
 * set `aria-describedby` on the content (`{undefined}` when the title says it all). A
 * Description inside a condition counts only when the content also sets `aria-describedby`
 * for the case where it is absent.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

import { locales } from '@/i18n/locales';

const ROOT = join(__dirname, '..', '..');
const DIRS = ['components', 'app', 'views'];
/** The wrappers that define the content elements. */
const WRAPPERS = new Set(['components/ui/dialog.tsx', 'components/ui/sheet.tsx', 'components/ui/alert-dialog.tsx']);
/**
 * Content whose Description is rendered by a child component in the same file (the body
 * mounts only while the dialog is open). Each entry is checked to still render one.
 */
const CHILD_RENDERS_DESCRIPTION = new Set([
  'components/metadata/history-metadata-dialog.tsx',
  'components/metadata/metadata-diff-modal.tsx',
]);

const CONTENT = /<((?:Sheet|Dialog|AlertDialog|Drawer)Content|(?:Sheet|Dialog|AlertDialog)Primitive\.Content)\b/g;
const DESCRIPTION = /<(?:(?:Sheet|Dialog|AlertDialog|Drawer)Description|(?:Sheet|Dialog|AlertDialog)Primitive\.Description)\b/;

/** Index just past the `>` that closes the JSX opening tag starting at `from`. */
function endOfOpeningTag(src: string, from: number): number {
  let depth = 0;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i + 1;
  }
  return src.length;
}

/** `file:line` of every content element with no Description and no `aria-describedby`. */
function undescribedDialogs(src: string, file: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(CONTENT)) {
    const tag = m[1];
    const start = m.index!;
    const open = endOfOpeningTag(src, start + m[0].length);
    const openingTag = src.slice(start, open);
    if (openingTag.includes('aria-describedby')) continue;
    const close = src.indexOf(`</${tag}>`, open);
    const body = src.slice(open, close === -1 ? src.length : close);
    const d = DESCRIPTION.exec(body);
    const line = src.slice(0, start).split('\n').length;
    if (!d) {
      out.push(`${file}:${line}`);
      continue;
    }
    // A Description inside an open `{` (a condition, a map) is not always rendered.
    const before = body.slice(0, d.index);
    const unclosed = (before.match(/\{/g) ?? []).length - (before.match(/\}/g) ?? []).length;
    if (unclosed > 0) out.push(`${file}:${line} (conditional Description)`);
  }
  return out;
}

function* sources(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* sources(p);
    else if (name.endsWith('.tsx') && !/\.test\.tsx$/.test(name)) yield p;
  }
}

describe('MM225: dialogs have a Description or an explicit aria-describedby', () => {
  it('every Sheet/Dialog/AlertDialog/Drawer content in components/, app/ and views/', () => {
    const offenders: string[] = [];
    let seen = 0;
    for (const dir of DIRS) {
      for (const file of sources(join(ROOT, dir))) {
        const rel = relative(ROOT, file);
        if (WRAPPERS.has(rel)) continue;
        const src = readFileSync(file, 'utf8');
        if (!CONTENT.test(src)) continue;
        CONTENT.lastIndex = 0;
        seen++;
        if (CHILD_RENDERS_DESCRIPTION.has(rel)) {
          expect(DESCRIPTION.test(src), `${rel} is allowlisted but renders no Description`).toBe(true);
          continue;
        }
        offenders.push(...undescribedDialogs(src, rel));
      }
    }
    expect(seen).toBeGreaterThan(40);
    expect(offenders).toEqual([]);
  });

  it('flags a planted dialog with a title only, and a conditional Description', () => {
    const titleOnly = `<Dialog><DialogContent className="x"><DialogTitle>T</DialogTitle></DialogContent></Dialog>`;
    expect(undescribedDialogs(titleOnly, 'a.tsx')).toEqual(['a.tsx:1']);
    const conditional = `<Sheet>\n<SheetContent side="left">\n<SheetTitle>T</SheetTitle>\n{d && <SheetDescription>{d}</SheetDescription>}\n</SheetContent></Sheet>`;
    expect(undescribedDialogs(conditional, 'b.tsx')).toEqual(['b.tsx:2 (conditional Description)']);
  });

  it('accepts a Description, an explicit aria-describedby={undefined}, and a guarded condition', () => {
    const described = `<DialogContent><DialogTitle>T</DialogTitle><DialogDescription className="sr-only">D</DialogDescription></DialogContent>`;
    const opted = `<SheetContent side="right" aria-describedby={undefined}><SheetTitle>T</SheetTitle></SheetContent>`;
    const guarded = `<DialogContent {...(d ? {} : { 'aria-describedby': undefined })}><DialogTitle>T</DialogTitle>{d && <DialogDescription>{d}</DialogDescription>}</DialogContent>`;
    const primitive = `<DialogPrimitive.Content><DialogPrimitive.Title>T</DialogPrimitive.Title><DialogPrimitive.Description>D</DialogPrimitive.Description></DialogPrimitive.Content>`;
    for (const src of [described, opted, guarded, primitive]) expect(undescribedDialogs(src, 'c.tsx')).toEqual([]);
  });
});

describe('MM225: the two new descriptions are translated in every locale', () => {
  const read = (code: string, shard: string) =>
    JSON.parse(readFileSync(join(ROOT, 'i18n', 'locales', code.toLowerCase(), `${shard}.json`), 'utf8'));
  const KEYS: [shard: string, path: string[]][] = [
    ['accessibility/_core', ['topNav', 'menuDescription']],
    ['interface/panels', ['imageRestore', 'results', 'compareDescription']],
  ];
  const valueOf = (code: string, shard: string, path: string[]) =>
    path.reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], read(code, shard));

  it.each(locales.filter((l) => l.code !== 'en-US').map((l) => [l.code]))('%s', (code) => {
    for (const [shard, path] of KEYS) {
      const english = valueOf('en-US', shard, path);
      const value = valueOf(code, shard, path);
      expect(typeof value, `${shard}:${path.join('.')}`).toBe('string');
      expect((value as string).trim().length).toBeGreaterThan(0);
      expect(value, `${code} ${path.join('.')} is the English text`).not.toBe(english);
    }
  });
});
