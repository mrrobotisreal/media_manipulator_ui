/**
 * MM194: AI video restoration's card and limits line read every number from
 * GET /api/video-restore/capabilities. Acceptance 2: the card renders the numbers of a mocked
 * response, renders without numbers when the request fails, and no component writes the clip
 * length or the model count as a literal.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { locales } from '@/i18n/locales';
import { getServerT } from '@/lib/i18n/server';
import type { RestoreCapabilities, RestoreModelInfo } from '@/lib/restoreTypes';
import { clipLengthInWords, restorationCardCopy, restorationLimitsFacts } from './restoreFeatureCopy';

const model = (id: RestoreModelInfo['id'], available = true): RestoreModelInfo => ({
  id,
  group: 'frame',
  displayName: id,
  scales: [2, 4],
  available,
  estSecondsPerFrame: 1,
});

/** Deliberately not today's server values, so a literal in the copy cannot pass. */
const caps = (over: Partial<RestoreCapabilities> = {}): RestoreCapabilities => ({
  enabled: true,
  maxClipSeconds: 12,
  recommendedClipSeconds: 8,
  maxFrames: 360,
  maxSourceWidth: 1280,
  maxSourceHeight: 720,
  maxUploadSizeBytes: 1024 ** 3,
  resultLinkTtlSeconds: 3600,
  models: [model('realesrgan'), model('swinir'), model('hat'), model('basicvsrpp', false), model('rvrt'), model('vrt', false)],
  ...over,
});

const en = getServerT('interface', 'en-US');

describe('MM194: the feature card copy', () => {
  it('the title counts the models the server has available, the body states its clip length', () => {
    const copy = restorationCardCopy(caps(), en, 'en-US')!;
    expect(copy.title).toBe('Compare 4 AI restoration models on your own clip');
    expect(copy.body).toBe("Pick up to 12 seconds of any video and watch each model's result next to the original.");
    expect(copy.badge).toBe('Free');
    expect(copy.cta).toBe('Compare models');
    expect(copy.live).toBe(true);
  });

  it('a whole number of minutes reads as minutes', () => {
    expect(restorationCardCopy(caps({ maxClipSeconds: 60 }), en, 'en-US')!.body).toContain('up to 1 minute of');
    expect(clipLengthInWords(90, 'en-US')).toBe('90 seconds');
    expect(clipLengthInWords(0, 'en-US')).toBeNull();
  });

  it('the request failed: the card still shows, with no number in it', () => {
    const copy = restorationCardCopy(null, en, 'en-US')!;
    expect(copy.live).toBe(false);
    expect(copy.title).toBe('Compare AI restoration models on your own clip');
    expect(`${copy.title} ${copy.body} ${copy.badge} ${copy.cta}`).not.toMatch(/\d/);
  });

  it('fewer than two models available: the title names no count', () => {
    const one = caps({ models: [model('realesrgan'), model('vrt', false)] });
    expect(restorationCardCopy(one, en, 'en-US')!.title).toBe('Compare AI restoration models on your own clip');
  });

  it('switched off on the server: no card at all', () => {
    expect(restorationCardCopy(caps({ enabled: false }), en, 'en-US')).toBeNull();
  });

  it.each(locales.filter((l) => l.code !== 'en-US').map((l) => [l.code]))(
    '%s: translated, with the server numbers and the right plural form, never an English or raw key',
    (code) => {
      const t = getServerT('interface', code);
      const copy = restorationCardCopy(caps(), t, code)!;
      const english = restorationCardCopy(caps(), en, 'en-US')!;
      for (const field of ['title', 'body', 'badge', 'cta'] as const) {
        expect(copy[field], field).not.toBe(english[field]);
        expect(copy[field], field).not.toMatch(/restorationFeature|\{\{/);
      }
      expect(copy.title).toContain('4');
      expect(copy.body).toContain('12');
      const fallback = restorationCardCopy(null, t, code)!;
      expect(`${fallback.title} ${fallback.body}`).not.toMatch(/\d/);
    },
  );

  it.each([
    ['ru-RU', 21],
    ['ru-RU', 3],
    ['ru-RU', 5],
    ['ar-SA', 2],
    ['ar-SA', 6],
    ['ar-SA', 11],
    ['he-IL', 2],
    ['uk-UA', 22],
  ] as const)('%s with %i models resolves a real plural form', (code, count) => {
    const ids: RestoreModelInfo['id'][] = ['realesrgan', 'swinir', 'hat', 'basicvsrpp', 'rvrt', 'vrt'];
    const many = caps({ models: Array.from({ length: count }, (_, i) => model(ids[i % ids.length])) });
    const t = getServerT('interface', code);
    const title = restorationCardCopy(many, t, code)!.title;
    expect(title).toContain(String(count));
    expect(title).not.toMatch(/restorationFeature|\{\{/);
    const facts = restorationLimitsFacts(many, t, code)!;
    expect(facts.find((f) => f.kind === 'models')!.text).toContain(String(count));
  });
});

describe('MM194 decision 4: the limits line', () => {
  it('clip length, source size, how many models, one AI job per run, in that order', () => {
    const facts = restorationLimitsFacts(caps(), en, 'en-US')!;
    expect(facts.map((f) => f.kind)).toEqual(['clip', 'source', 'models', 'aiJob']);
    expect(facts.map((f) => f.text)).toEqual([
      'Clips up to 12 seconds',
      'Source up to 1280 × 720',
      '4 models to compare',
      'One AI job per run',
    ]);
  });

  it('pixel sizes never group their digits', () => {
    const facts = restorationLimitsFacts(caps({ maxSourceWidth: 1920, maxSourceHeight: 1080 }), getServerT('interface', 'de-DE'), 'de-DE')!;
    expect(facts.find((f) => f.kind === 'source')!.text).toContain('1920');
  });

  it('MM236: the long-video fact when a plan has it, and the cost per started stretch', () => {
    const long = { offered: true, allowed: false, maxSeconds: 600, maxFrames: 18000, models: [], maxSourceWidth: 1280, maxSourceHeight: 720 };
    const facts = restorationLimitsFacts(caps({ aiJobSeconds: 12, long }), en, 'en-US')!;
    expect(facts.map((f) => f.kind)).toEqual(['clip', 'source', 'models', 'long', 'aiJob']);
    expect(facts.find((f) => f.kind === 'long')!.text).toBe('Whole videos up to 10 minutes on paid plans');
    expect(facts.find((f) => f.kind === 'aiJob')!.text).toBe('One AI job per started 12 seconds');
    // No plan has long mode: no fact.
    const none = restorationLimitsFacts(caps({ aiJobSeconds: 12, long: { ...long, offered: false, maxSeconds: 0 } }), en, 'en-US')!;
    expect(none.map((f) => f.kind)).not.toContain('long');
  });

  it('unknown capabilities: one number-free fact; switched off: no line', () => {
    const facts = restorationLimitsFacts(null, en, 'en-US')!;
    expect(facts).toEqual([{ kind: 'fallback', text: 'Short clips, AI jobs counted by length' }]);
    expect(restorationLimitsFacts(caps({ enabled: false }), en, 'en-US')).toBeNull();
  });
});

describe('MM194 acceptance 2: no literal limit in the components', () => {
  const ROOT = join(__dirname, '..');
  const FILES = [
    'components/restoration/restoration-feature-card.tsx',
    'components/restoration/restoration-limits-line.tsx',
    'lib/restoreFeatureCopy.ts',
  ];
  it.each(FILES)('%s writes no clip length, source size or model count', (file) => {
    const src = readFileSync(join(ROOT, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/\b(15|10|450|1920|1080|six|6)\b/i);
  });

  // MM236: the panel and its run plan read every limit from the server too (clip lengths per
  // plan, long-video limits, the AI-job unit, frame caps, source sizes). String literals are
  // dropped first, so Tailwind classes (p-10, h-2) do not count; code numbers do.
  const PANEL_FILES = [
    'lib/restoreRunPlan.ts',
    'components/video-restore/video-restore-panel.tsx',
    'components/video-restore/restore-upgrade-line.tsx',
    'components/video-restore/model-picker.tsx',
    'components/video-restore/snippet-selector.tsx',
  ];
  it.each(PANEL_FILES)('%s writes no restoration limit in code', (file) => {
    const src = readFileSync(join(ROOT, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
    expect(src).not.toMatch(/\b(15|10|30|300|450|600|900|1280|720|1920|1080|six)\b/i);
  });

  it('the English copy writes no number either', () => {
    const pages = JSON.parse(readFileSync(join(ROOT, 'i18n/locales/en-us/interface/pages.json'), 'utf8'));
    expect(JSON.stringify(pages.restorationFeature)).not.toMatch(/\d|\bsix\b/i);
  });
});
