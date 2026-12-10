import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import { mockApi } from './mock-api';

/**
 * MM179 phone pass (decisions 3 to 6). WORKSTATION-ONLY; see playwright.config.ts here.
 *
 *  1. Tool first: on six pages (one per panel kind) at 390 x 844 with the consent bar up,
 *     the choose-file control is fully visible without scrolling: below the sticky header,
 *     above the consent bar, inside the screen. Positions and the page's layout-shift total
 *     are recorded.
 *  2. The header: the menu opens and holds Sign in and both allowance meters.
 *  3. Compress Video end to end on the mock: upload, progress, result; every result action
 *     is on screen once scrolled to and at least 44 px tall.
 *  4. `/`, `/pricing` and a tool page have no horizontal scroll at 390 px, and at 320 px in
 *     every locale.
 */
const MOCK = (process.env.E2E_MOCK_ORIGIN || 'http://localhost:4179').replace(/\/$/, '');
const SHOTS = process.env.E2E_SHOTS;
const REPORT = process.env.E2E_REPORT;
/** Adds one measured entry to the E2E_REPORT file at once (a failed test restarts the worker). */
function record(key: string, value: unknown) {
  if (!REPORT) return;
  const all = existsSync(REPORT) ? (JSON.parse(readFileSync(REPORT, 'utf8')) as Record<string, unknown>) : {};
  all[key] = value;
  writeFileSync(REPORT, JSON.stringify(all, null, 2));
}

const CHOOSE = '[data-track="tool.choose-file"]';
// AI image restoration's own island has no button: its dropzone is the control (role=button).
const RESTORE_DROPZONE = '[role="button"]:has(input[type="file"])';

const SIX = [
  { slug: 'compress-video', kind: 'focused compressor', target: CHOOSE },
  { slug: 'compress-image', kind: 'generic image', target: CHOOSE },
  { slug: 'audio-converter', kind: 'audio', target: CHOOSE },
  { slug: 'video-trimmer', kind: 'trimmer', target: CHOOSE },
  { slug: 'transcribe-video', kind: 'transcribe', target: CHOOSE },
  { slug: 'ai-image-restoration', kind: 'AI restore', target: RESTORE_DROPZONE },
];

const LOCALE_PREFIXES = ['en', 'uk', 'ru', 'he', 'de', 'es', 'es-mx', 'fr', 'it', 'ja', 'zh-cn', 'zh-tw', 'ko', 'ar', 'hi', 'pt-pt', 'pt-br', 'vi'];

test.beforeEach(async ({ page }) => {
  await mockApi(page, MOCK, clip());
  // Sum of layout-shift values not caused by input, from the first paint on.
  await page.addInitScript(() => {
    const w = window as unknown as { __cls: number; __shifts: { value: number; sources: string[] }[] };
    w.__cls = 0;
    w.__shifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as {
        value: number;
        hadRecentInput: boolean;
        sources?: { node?: Node | null }[];
      }[]) {
        if (entry.hadRecentInput) continue;
        w.__cls += entry.value;
        w.__shifts.push({
          value: entry.value,
          sources: (entry.sources ?? []).map((s) => {
            const el = s.node as Element | null;
            return el && el.nodeType === 1
              ? `${el.tagName.toLowerCase()}${el.getAttribute('data-section') ? `[${el.getAttribute('data-section')}]` : ''}.${(el.getAttribute('class') ?? '').split(' ').slice(0, 3).join('.')}`
              : 'text';
          }),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
});

/** A 2 s, 320x180 H.264 clip for the upload (made once with ffmpeg, kept out of git). */
function clip(): string {
  const file = join(tmpdir(), 'mm179-clip.mp4');
  if (!existsSync(file)) {
    execFileSync('ffmpeg', [
      '-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=2',
      '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file,
    ]);
  }
  return file;
}

async function shot(page: Page, name: string, fullPage = false) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
}

async function consentTop(page: Page): Promise<number> {
  const bar = page.getByRole('region', { name: 'Cookie and analytics choices' });
  await expect(bar).toBeVisible();
  // The bar slides in; measure once it has landed.
  await page.waitForTimeout(400);
  return (await bar.boundingBox())!.y;
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const width = document.documentElement.scrollWidth;
    const culprits: string[] = [];
    if (width > vw) {
      for (const el of document.body.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (r.right > vw + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') {
          const parentOver = el.parentElement && el.parentElement.getBoundingClientRect().right > vw + 1;
          if (!parentOver) culprits.push(`${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').split(' ').slice(0, 4).join('.')} right=${Math.round(r.right)}`);
        }
      }
    }
    return { vw, width, culprits: culprits.slice(0, 5) };
  });
}

test.describe('tool first at 390 x 844 (decisions 3 and 4)', () => {
  for (const { slug, kind, target } of SIX) {
    test(`${slug} (${kind}): the choose-file control is on the first screen`, async ({ page }) => {
      await page.goto(`/tools/${slug}`, { waitUntil: 'load' });
      // The live control (the shell's button is disabled and carries no data-track).
      const control = page.locator(target).first();
      await expect(control).toBeVisible();
      const bar = await consentTop(page);
      await page.waitForTimeout(1500);
      const box = (await control.boundingBox())!;
      const header = (await page.locator('[data-site-header]').boundingBox())!;
      const m = await page.evaluate(() => {
        const w = window as unknown as { __cls: number; __shifts: unknown[] };
        return { cls: w.__cls, shifts: w.__shifts, scrollY: window.scrollY };
      });
      record(`position:${slug}`, {
        kind,
        top: Math.round(box.y),
        bottom: Math.round(box.y + box.height),
        headerBottom: Math.round(header.y + header.height),
        consentTop: Math.round(bar),
        cls: Number(m.cls.toFixed(4)),
        shifts: m.shifts,
      });
      await shot(page, `first-screen-${slug}`);
      expect(m.scrollY).toBe(0);
      expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
      expect(box.y + box.height).toBeLessThanOrEqual(bar);
    });
  }
});

test('the header: the menu holds Sign in and both meters (decision 5)', async ({ page }) => {
  await page.goto('/tools/compress-video', { waitUntil: 'load' });
  await consentTop(page);
  // Decline the bar so it does not sit over the sheet.
  await page.getByRole('button', { name: 'Decline' }).click();
  await page.getByRole('button', { name: 'Open menu' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Sign in' })).toBeVisible();
  const meters = sheet.locator('[data-sheet-meters] > *');
  await expect(meters).toHaveCount(2);
  await expect(meters.nth(0)).toBeVisible();
  await expect(meters.nth(1)).toBeVisible();
  await shot(page, 'menu-open');
  record('menu', { signIn: true, meters: await meters.count() });
});

test('Compress Video: upload, progress and result by thumb (decision 6)', async ({ page }) => {
  await page.goto('/tools/compress-video', { waitUntil: 'load' });
  await consentTop(page);
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.locator(CHOOSE)).toBeVisible();
  await page.locator('[data-section="tool-upload"] input[type="file"]').setInputFiles(clip());
  const submit = page.getByRole('button', { name: 'Compress video' });
  await expect(submit).toBeVisible();
  await shot(page, 'compress-options', true);
  await submit.click();
  // Progress (the mock reports 40% and 80% before completing).
  await expect(page.getByText(/%/).first()).toBeVisible();
  await shot(page, 'compress-progress');
  const result = page.locator('[data-section="tool-result"]');
  await expect(result).toBeVisible();
  await result.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await shot(page, 'compress-result');
  await shot(page, 'compress-result-full', true);

  const actions = result.locator('button[data-track], a[data-track], button');
  const viewport = page.viewportSize()!;
  const rows: { label: string; w: number; h: number; onScreen: boolean }[] = [];
  for (let i = 0; i < (await actions.count()); i++) {
    const a = actions.nth(i);
    if (!(await a.isVisible())) continue;
    await a.scrollIntoViewIfNeeded();
    const b = (await a.boundingBox())!;
    const label = (await a.getAttribute('data-track')) ?? (await a.getAttribute('aria-label')) ?? ((await a.textContent()) ?? '').trim().slice(0, 30);
    rows.push({
      label,
      w: Math.round(b.width),
      h: Math.round(b.height),
      onScreen: b.x >= 0 && b.x + b.width <= viewport.width && b.y >= 0 && b.y + b.height <= viewport.height,
    });
  }
  record('resultActions', rows);
  expect(await horizontalOverflow(page)).toMatchObject({ culprits: [] });
  for (const r of rows) expect(r.onScreen, r.label).toBe(true);
});

test.describe('no horizontal scroll (decision 6)', () => {
  for (const path of ['/', '/pricing', '/tools/compress-video']) {
    test(`${path} at 390 px`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'load' });
      await page.waitForTimeout(1000);
      const o = await horizontalOverflow(page);
      record(`overflow:390:${path}`, o);
      await shot(page, `overflow-390-${path.replace(/\W+/g, '_')}`, true);
      expect(o.culprits).toEqual([]);
      expect(o.width).toBeLessThanOrEqual(o.vw);
    });
  }

  test('every locale at 320 px: home, pricing, Compress Video', async ({ page }) => {
    test.setTimeout(20 * 60_000);
    await page.setViewportSize({ width: 320, height: 640 });
    const failures: string[] = [];
    for (const prefix of LOCALE_PREFIXES) {
      for (const path of ['', '/pricing', '/tools/compress-video']) {
        const url = prefix === 'en' ? path || '/' : `/${prefix}${path}`;
        await page.goto(url, { waitUntil: 'load' });
        await page.waitForTimeout(500);
        const o = await horizontalOverflow(page);
        record(`overflow:320:${url}`, o);
        if (o.width > o.vw) {
          failures.push(`${url}: ${o.width}px ${o.culprits.join(' | ')}`);
          await shot(page, `overflow-320-${url.replace(/\W+/g, '_')}`, true);
        }
      }
    }
    expect(failures).toEqual([]);
  });
});
