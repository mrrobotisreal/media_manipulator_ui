// @vitest-environment node
/**
 * MM221: the browser loader fetches one face at a time, refuses bytes that do not hash to the
 * manifest (a corrupt or substituted file never reaches HarfBuzz), and shapes once the faces the
 * text needs are in. Engines come from the npm packages here (the browser imports them by URL).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { textParamsSchema } from '@/lib/photo/photoTypes';
import { ensureFaces, loadFontFace, resetBrowserTextForTests, setTextEnginesForTests, shapeLayerParams, shapeLayerParamsAsync } from './browserText';
import { PHOTO_FONT_FACES } from './fontManifest.generated';
import { nodeEngines } from './nodeFaces';

const FONT_DIR = join(__dirname, '..', '..', '..', 'public', 'fonts', 'photo');
const served = (tamper = false) =>
  vi.fn(async (url: string) => {
    const file = String(url).split('/').pop() as string;
    if (!PHOTO_FONT_FACES.some((f) => f.file === file)) return new Response(null, { status: 404 });
    const buf = new Uint8Array(readFileSync(join(FONT_DIR, file)));
    if (tamper) buf[buf.length - 1] ^= 1;
    return new Response(buf, { status: 200 });
  }) as unknown as typeof fetch;

const box = { x: 0.5, y: 0.5, w: 0.6, h: 0.12, rotate: 0 };

beforeEach(async () => {
  resetBrowserTextForTests();
  setTextEnginesForTests(await nodeEngines());
});
afterEach(() => resetBrowserTextForTests());

describe('browser text loader', () => {
  it('says which faces are missing, fetches them, then shapes', async () => {
    const params = textParamsSchema.parse({ text: 'Hello שלום', family: 'Montserrat', weight: 700 });
    const first = shapeLayerParams({ params, box, aspect: 1.5 });
    expect(first && !first.ok && first.missing).toEqual([{ family: 'Montserrat', weight: 700 }]);
    const fetchImpl = served();
    const r = await shapeLayerParamsAsync({ params, box, aspect: 1.5 }, fetchImpl);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.shaped.fonts.map((f) => f.family)).toEqual(['Montserrat', 'Noto Sans Hebrew']);
    expect((fetchImpl as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(2);
  });

  it('refuses a font whose bytes do not match the manifest', async () => {
    expect(await loadFontFace('Inter', 400, served(true))).toBe(false);
    expect(await ensureFaces([{ family: 'Inter', weight: 400 }], served(true))).toBe(false);
    const r = shapeLayerParams({ params: textParamsSchema.parse({ text: 'x' }), box, aspect: 1 });
    expect(r && r.ok).toBe(false);
  });

  it('fetches a face once however many layers ask', async () => {
    const fetchImpl = served();
    await Promise.all([loadFontFace('Lora', 400, fetchImpl), loadFontFace('Lora', 400, fetchImpl), loadFontFace('Lora', 400, fetchImpl)]);
    expect((fetchImpl as unknown as { mock: { calls: unknown[] } }).mock.calls.length).toBe(1);
  });
});
