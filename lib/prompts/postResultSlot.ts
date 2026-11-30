/**
 * One post-result prompt per browser session, shared by the review strip and the upgrade
 * nudge (design REVIEWS.md §3.4). Two asks at the moment someone has just downloaded a file
 * would irritate, so both claim this one slot.
 *
 *   - The review strip RESERVES the slot as soon as `GET /api/reviews/me` says the account is
 *     eligible (`claimPostResultSlot('review')`), which is before any download, and SPENDS it
 *     when the strip opens. Review eligibility is rare (at most three sessions per account,
 *     ever), so the nudge loses at most those sessions.
 *   - The upgrade nudge spends the slot when it toasts (`spendPostResultSlot('upgrade')`), so
 *     it keeps its old once-per-session budget.
 *
 * Blocked storage (private mode, a sandboxed frame) means neither prompt shows: the same
 * silent-on-blocked rule as `lib/auth/interstitialGate.ts`. Erring toward silence is the
 * right failure for a prompt.
 */

export type PostResultSlotHolder = 'review' | 'upgrade';

const KEY = 'mm.postResultSlot';
const SPENT = ':spent';

function read(): string | null | undefined {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return undefined;
  }
}

function write(value: string): boolean {
  try {
    window.sessionStorage.setItem(KEY, value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reserves the slot for `who` without using it. True when the slot is free (now reserved) or
 * already reserved by `who` and not yet spent; false when someone else holds it, it was spent,
 * or storage is blocked.
 */
export function claimPostResultSlot(who: PostResultSlotHolder): boolean {
  const current = read();
  if (current === undefined) return false;
  if (current === who) return true;
  if (current !== null) return false;
  return write(who);
}

/**
 * Uses the slot for `who`, once per session. True exactly once: when the slot was free or
 * reserved by `who`. False when someone else holds it, it is already spent, or storage is
 * blocked.
 */
export function spendPostResultSlot(who: PostResultSlotHolder): boolean {
  const current = read();
  if (current === undefined) return false;
  if (current !== null && current !== who) return false;
  return write(who + SPENT);
}

/** Who holds the slot this session (`null` when free or unreadable). Diagnostics and tests. */
export function postResultSlotHolder(): { who: PostResultSlotHolder; spent: boolean } | null {
  const current = read();
  if (!current) return null;
  const spent = current.endsWith(SPENT);
  const who = (spent ? current.slice(0, -SPENT.length) : current) as PostResultSlotHolder;
  return who === 'review' || who === 'upgrade' ? { who, spent } : null;
}
