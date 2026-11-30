import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { claimPostResultSlot, postResultSlotHolder, spendPostResultSlot } from './postResultSlot';

beforeEach(() => window.sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('post-result slot (design REVIEWS.md §3.4)', () => {
  it('review first: an eligible review reserves the slot and the upgrade nudge stays silent all session', () => {
    expect(claimPostResultSlot('review')).toBe(true);
    expect(spendPostResultSlot('upgrade')).toBe(false);
    // The review strip opens later, on the download.
    expect(spendPostResultSlot('review')).toBe(true);
    expect(spendPostResultSlot('upgrade')).toBe(false);
    expect(postResultSlotHolder()).toEqual({ who: 'review', spent: true });
  });

  it('upgrade first: a nudge already shown this session keeps the review strip shut', () => {
    expect(spendPostResultSlot('upgrade')).toBe(true);
    expect(claimPostResultSlot('review')).toBe(false);
    expect(spendPostResultSlot('review')).toBe(false);
    expect(postResultSlotHolder()).toEqual({ who: 'upgrade', spent: true });
  });

  it('the review reservation is idempotent and spends exactly once', () => {
    expect(claimPostResultSlot('review')).toBe(true);
    expect(claimPostResultSlot('review')).toBe(true);
    expect(spendPostResultSlot('review')).toBe(true);
    expect(spendPostResultSlot('review')).toBe(false);
    expect(claimPostResultSlot('review')).toBe(false);
  });

  it('the upgrade nudge keeps its once-per-session budget when no review is in play', () => {
    expect(spendPostResultSlot('upgrade')).toBe(true);
    expect(spendPostResultSlot('upgrade')).toBe(false);
  });

  it('blocked storage: neither prompt shows', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(claimPostResultSlot('review')).toBe(false);
    expect(spendPostResultSlot('review')).toBe(false);
    expect(spendPostResultSlot('upgrade')).toBe(false);
    expect(postResultSlotHolder()).toBeNull();
  });

  it('a write that throws counts as not shown', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(claimPostResultSlot('review')).toBe(false);
    expect(spendPostResultSlot('upgrade')).toBe(false);
  });
});
