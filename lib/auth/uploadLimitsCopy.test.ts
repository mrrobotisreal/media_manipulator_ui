import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type { TierLimits } from './accountApi';
import {
  formatRetentionPeriod,
  formatUploadLength,
  formatUploadSize,
  lengthKindForAccept,
  splitAtRetention,
  uploadLimitsCopy,
  uploadLimitsSizers,
  type UploadLimitsTranslate,
} from './uploadLimitsCopy';

// Mock limits for the tests only: deliberately NOT the production values, so a test can never
// pass because a production number leaked into the code.
const MB = 1024 ** 2;
const GUEST: TierLimits = {
  opsPerDay: 7,
  aiOpsPerDay: 2,
  exportsPerDay: 1,
  maxFileBytes: 150 * MB,
  maxVideoSeconds: 420,
  maxOutputHeight: 720,
  maxLadderHeight: 720,
  studioProjects: 1,
  priorityGpu: false,
  resultRetentionHours: 36,
  adsRemoved: false,
};
const FREE: TierLimits = {
  ...GUEST,
  opsPerDay: 30,
  aiOpsPerDay: 6,
  maxFileBytes: 3 * 1024 ** 3,
  maxVideoSeconds: 7200,
  resultRetentionHours: 4320,
};

// A transparent `t`: "key{a=b}" so the tests see exactly which keys and values were used.
const t: UploadLimitsTranslate = (key, values) =>
  values ? `${key}{${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(',')}}` : key;

describe('uploadLimitsCopy', () => {
  it('guest, video tool: size, length, daily everyday jobs, deletion window, no account needed', () => {
    const copy = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(copy.state).toBe('guest');
    expect(copy.text).toBe(
      [
        'interface:upgradeSurfaces.fileLimit{size=150 MB}',
        'interface:authModal.plans.maxVideoLength{duration=7 min}',
        'interface:planSummary.ops{value=7}',
        'interface:uploadLimits.guestDeleted{period=36 hours}',
        'interface:uploadLimits.noAccount',
      ].join(' · '),
    );
  });

  it('signed in: the plan numbers, and "kept for the time you chose" instead of the guest window', () => {
    const copy = uploadLimitsCopy({ limits: FREE, tier: 'free', ready: true, length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(copy.state).toBe('account');
    expect(copy.text).toBe(
      [
        'interface:upgradeSurfaces.fileLimit{size=3 GB}',
        'interface:authModal.plans.maxVideoLength{duration=2 hr}',
        'interface:planSummary.ops{value=30}',
        'interface:uploadLimits.accountKept',
      ].join(' · '),
    );
    // The plan's resultRetentionHours is the server default, never a promise for a signed-in user.
    expect(copy.text).not.toContain('180');
    expect(copy.text).not.toContain('guestDeleted');
    expect(copy.text).not.toContain('noAccount');
  });

  it('image tool: no length; AI tool: the AI allowance', () => {
    const image = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: null, metric: 'ops', locale: 'en-US', t });
    expect(image.text).not.toContain('Length');
    expect(image.text).not.toContain('min');
    const ai = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: null, metric: 'ai_ops', locale: 'en-US', t });
    expect(ai.text).toContain('interface:planSummary.aiOps{value=2}');
    expect(ai.text).not.toContain('planSummary.ops{');
  });

  it('audio and mixed tools state their length with their own phrase (the API caps audio with maxVideoSeconds)', () => {
    const audio = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: 'audio', metric: 'ops', locale: 'en-US', t });
    expect(audio.text).toContain('interface:uploadLimits.audioLength{duration=7 min}');
    const media = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: 'media', metric: 'ops', locale: 'en-US', t });
    expect(media.text).toContain('interface:uploadLimits.mediaLength{duration=7 min}');
  });

  it('no daily number when the box spends none, the allowance is unlimited, or zero', () => {
    const none = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: null, metric: null, locale: 'en-US', t });
    expect(none.text).not.toContain('planSummary');
    const op = uploadLimitsCopy({ limits: { ...FREE, opsPerDay: -1 }, tier: 'operator', ready: true, length: null, metric: 'ops', locale: 'en-US', t });
    expect(op.text).not.toContain('planSummary');
    const zero = uploadLimitsCopy({ limits: { ...GUEST, aiOpsPerDay: 0 }, tier: 'anonymous', ready: true, length: null, metric: 'ai_ops', locale: 'en-US', t });
    expect(zero.text).not.toContain('planSummary');
  });

  it('unknown limits (resolving, or the request failed): the retention sentence only, no number', () => {
    for (const input of [
      { limits: null, ready: true },
      { limits: GUEST, ready: false },
      { limits: null, ready: false },
    ]) {
      const copy = uploadLimitsCopy({ ...input, tier: 'anonymous', length: 'video', metric: 'ops', locale: 'en-US', t });
      expect(copy).toEqual({ state: 'pending', text: 'interface:common.retentionPromiseShort', retention: 'interface:common.retentionPromiseShort' });
      expect(copy.text).not.toMatch(/\d/);
    }
  });

  it('a zero or missing cap prints no fact for it', () => {
    const copy = uploadLimitsCopy({
      limits: { ...GUEST, maxFileBytes: 0, maxVideoSeconds: 0, resultRetentionHours: 0 },
      tier: 'anonymous',
      ready: true,
      length: 'video',
      metric: 'ops',
      locale: 'en-US',
      t,
    });
    expect(copy.text).toBe(['interface:planSummary.ops{value=7}', 'interface:uploadLimits.noAccount'].join(' · '));
  });
});

describe('keepsFiles: false (metadata inspector, the file is deleted once read)', () => {
  it('states no retention for a guest or an account, and nothing while pending', () => {
    const guest = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: null, metric: null, keepsFiles: false, locale: 'en-US', t });
    expect(guest.text).toBe(['interface:upgradeSurfaces.fileLimit{size=150 MB}', 'interface:uploadLimits.noAccount'].join(' · '));
    const account = uploadLimitsCopy({ limits: FREE, tier: 'free', ready: true, length: null, metric: null, keepsFiles: false, locale: 'en-US', t });
    expect(account.text).toBe('interface:upgradeSurfaces.fileLimit{size=3 GB}');
    const pending = uploadLimitsCopy({ limits: null, tier: 'anonymous', ready: true, length: null, metric: null, keepsFiles: false, locale: 'en-US', t });
    expect(pending).toEqual({ state: 'pending', text: '', retention: null });
    const { guest: g, account: a } = uploadLimitsSizers({ length: null, metric: null, keepsFiles: false, locale: 'en-US', t });
    expect(g).not.toContain('guestDeleted');
    expect(a).not.toContain('accountKept');
  });
});

describe('MM193: the retention fact, for the link to "What happens to your file"', () => {
  it('guest: the "deleted after" phrase; signed in: "kept for the time you chose"; pending: the whole sentence', () => {
    const guest = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(guest.retention).toBe('interface:uploadLimits.guestDeleted{period=36 hours}');
    expect(splitAtRetention(guest)).toEqual({
      before: 'interface:upgradeSurfaces.fileLimit{size=150 MB} · interface:authModal.plans.maxVideoLength{duration=7 min} · interface:planSummary.ops{value=7} · ',
      fact: 'interface:uploadLimits.guestDeleted{period=36 hours}',
      after: ' · interface:uploadLimits.noAccount',
    });
    const account = uploadLimitsCopy({ limits: FREE, tier: 'free', ready: true, length: null, metric: 'ops', locale: 'en-US', t });
    expect(account.retention).toBe('interface:uploadLimits.accountKept');
    expect(splitAtRetention(account)?.after).toBe('');
    const pending = uploadLimitsCopy({ limits: null, tier: 'anonymous', ready: false, length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(splitAtRetention(pending)).toEqual({ before: '', fact: 'interface:common.retentionPromiseShort', after: '' });
  });

  it('no link where no retention is stated (metadata inspector), or when the fact is missing from the text', () => {
    const inspector = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: null, metric: null, keepsFiles: false, locale: 'en-US', t });
    expect(inspector.retention).toBeNull();
    expect(splitAtRetention(inspector)).toBeNull();
    expect(splitAtRetention({ text: 'a · b', retention: 'c' })).toBeNull();
  });
});

describe('formatting goes through Intl, in the page locale', () => {
  it('sizes in binary units', () => {
    expect(formatUploadSize(150 * MB, 'en-US')).toBe('150 MB');
    expect(formatUploadSize(1.5 * 1024 ** 3, 'en-US')).toBe('1.5 GB');
    expect(formatUploadSize(1.5 * 1024 ** 3, 'de-DE')).toMatch(/^1,5\sGB$/);
    expect(formatUploadSize(0, 'en-US')).toBeNull();
    expect(formatUploadSize(Number.NaN, 'en-US')).toBeNull();
  });

  it('lengths in short units, localized', () => {
    expect(formatUploadLength(420, 'en-US')).toBe('7 min');
    expect(formatUploadLength(10800, 'en-US')).toBe('3 hr');
    expect(formatUploadLength(45, 'en-US')).toBe('45 sec');
    expect(formatUploadLength(420, 'ru-RU')).toBe('7 мин');
    expect(formatUploadLength(-1, 'en-US')).toBeNull();
  });

  it('retention spelled out', () => {
    expect(formatRetentionPeriod(36, 'en-US')).toBe('36 hours');
    expect(formatRetentionPeriod(72, 'en-US')).toBe('3 days');
    expect(formatRetentionPeriod(0, 'en-US')).toBeNull();
  });

  it('right-to-left: Arabic gets its own unit words with Western digits (as the chip and meters print)', () => {
    const size = formatUploadSize(150 * MB, 'ar-SA')!;
    expect(size).toMatch(/150/);
    expect(size).not.toMatch(/MB/);
    const length = formatUploadLength(420, 'ar-SA')!;
    expect(length).toMatch(/7/);
    expect(length).not.toMatch(/min/);
  });

  it('an unknown locale falls back to en-US instead of throwing', () => {
    expect(formatUploadSize(150 * MB, 'xx-invalid-@@')).toBe('150 MB');
  });
});

describe('lengthKindForAccept', () => {
  it.each([
    ['video/*', 'video'],
    ['audio/*', 'audio'],
    ['video/*,audio/*', 'media'],
    ['image/*,video/*,audio/*', 'media'],
    ['image/*', null],
    ['application/pdf', null],
    [undefined, null],
  ])('%s -> %s', (accept, kind) => {
    expect(lengthKindForAccept(accept)).toBe(kind);
  });
});

describe('uploadLimitsSizers (height reserve)', () => {
  it('holds every fact the state can show plus the upsell link, with placeholder numbers', () => {
    const { guest, account } = uploadLimitsSizers({ length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(guest).toContain('fileLimit{');
    expect(guest).toContain('maxVideoLength{');
    expect(guest).toContain('planSummary.ops{');
    expect(guest).toContain('guestDeleted{');
    expect(guest).toContain('noAccount');
    expect(guest.endsWith('interface:upgradeSurfaces.fileLimitMoreFree')).toBe(true);
    expect(account).toContain('accountKept');
    expect(account.endsWith('interface:upgradeSurfaces.fileLimitMorePremium')).toBe(true);
  });

  it('the sizer is at least as long as any real line of the same state', () => {
    const { guest, account } = uploadLimitsSizers({ length: 'video', metric: 'ops', locale: 'en-US', t });
    const g = uploadLimitsCopy({ limits: GUEST, tier: 'anonymous', ready: true, length: 'video', metric: 'ops', locale: 'en-US', t });
    const a = uploadLimitsCopy({ limits: FREE, tier: 'free', ready: true, length: 'video', metric: 'ops', locale: 'en-US', t });
    expect(guest.length).toBeGreaterThan(g.text.length);
    expect(account.length).toBeGreaterThan(a.text.length);
  });
});

describe('no plan number is a literal (MM178 acceptance 3)', () => {
  const source = readFileSync(join(__dirname, 'uploadLimitsCopy.ts'), 'utf8');
  // Comments may name units; code may not carry a plan value in any string it builds.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const strings = code.match(/'[^'\n]*'|`[^`]*`|"[^"\n]*"/g) ?? [];

  it.each(['200 MB', '5 min', '24 hours', '24 hr', '24 h'])('"%s" does not appear in the module', (needle) => {
    expect(source.toLowerCase()).not.toContain(needle.toLowerCase());
  });

  it('no string literal in the code holds a digit', () => {
    expect(strings.filter((s) => /\d/.test(s))).toEqual([]);
  });

  it('the only numeric literals are units and the sizer placeholder', () => {
    const numbers = (code.match(/(?<![\w.])\d+(?:\.\d+)?(?![\w.])/g) ?? []).map(Number);
    const allowed = new Set([0, 1, 2, 3, 24, 48, 60, 1024, 3600, 8888]); // 3: 1024 ** 3
    expect(numbers.filter((n) => !allowed.has(n))).toEqual([]);
    // Neither production guest value is a number in the code.
    expect(numbers).not.toContain(200);
    expect(numbers).not.toContain(5);
  });
});
