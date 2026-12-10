/**
 * MM187: the live-token formatters of the comparison pages (lib/alternatives/live.ts). Wording
 * only: every value comes from GET /api/tiers, and anything that cannot be filled is null so the
 * copy falls back to its number-free sentence.
 */
import { describe, expect, it } from 'vitest';

import { fillTokens, formatList, hoursInWords, resolveToken, secondsInWords } from '@/lib/alternatives/live';
import { tiersFixture } from '@/lib/billing/test-utils';
import type { TiersResponse } from '@/lib/auth/accountApi';

const ctx = { tiers: tiersFixture() as unknown as TiersResponse, inputFormats: ['jpg', 'jpeg', 'png', 'webp'] };

describe('MM187: live token formatting', () => {
  it('writes a length limit in words', () => {
    expect(secondsInWords(300)).toBe('5 minutes');
    expect(secondsInWords(60)).toBe('1 minute');
    expect(secondsInWords(1200)).toBe('20 minutes');
    expect(secondsInWords(3600)).toBe('1 hour');
    expect(secondsInWords(7200)).toBe('2 hours');
    expect(secondsInWords(90)).toBe('90 seconds');
    expect(secondsInWords(0)).toBeNull();
    expect(secondsInWords(Number.NaN)).toBeNull();
  });

  it('fills each kind of token from the served tiers', () => {
    expect(resolveToken('anonymous.maxVideoSeconds', ctx)).toBe('5 minutes');
    expect(resolveToken('free.maxVideoSeconds', ctx)).toBe('20 minutes');
    expect(resolveToken('anonymous.maxFileBytes', ctx)).toBe('200 MB');
    expect(resolveToken('anonymous.resultRetentionHours', ctx)).toBe('24 hours');
    expect(resolveToken('free.resultRetentionHours', ctx)).toBe('7 days');
    expect(resolveToken('anonymous.maxOutputHeight', ctx)).toBe('1080');
    expect(resolveToken('premium.studioProjects', ctx)).toBe(null);
    expect(resolveToken('price.premium.yearly', ctx)).toBe('$90');
    expect(resolveToken('tool.inputFormats', ctx)).toBe('JPG, PNG or WebP');
    expect(hoursInWords(1)).toBe('1 hour');
    expect(formatList([])).toBeNull();
  });

  it('a template with one unfillable token is not filled at all', () => {
    expect(fillTokens('{anonymous.exportsPerDay} a day', ctx)).toBe('5 a day');
    expect(fillTokens('{anonymous.exportsPerDay} a day, {nobody.opsPerDay}', ctx)).toBeNull();
    expect(fillTokens('{anonymous.maxVideoSeconds}', { tiers: null, inputFormats: [] })).toBeNull();
  });
});
