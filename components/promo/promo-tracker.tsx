'use client';

import * as React from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { X } from 'lucide-react';

import { fireConfetti } from '@/components/magicui/confetti';
import { analytics, EVENTS } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { promoAttribution } from './promo-attribution';

/**
 * /sign-up's mount-time work (MM145): `promo_page_viewed` once, from the resolved landing
 * touch, and the one celebration the page has.
 *
 * Confetti fires once (regardless of reduced motion, (Mitch, 2026-11-28)), when either:
 *   - a visitor creates an account WHILE on this page (signed out at mount, then a user
 *     whose Firebase creation time is within the last two minutes; a returning user who
 *     signs in does not count), or
 *   - the page is opened with `?checkout=success` (the query is stripped afterwards, so a
 *     refresh does not celebrate twice).
 */
const NEW_ACCOUNT_WINDOW_MS = 2 * 60 * 1000;

export function PromoTracker() {
  const sent = React.useRef(false);
  React.useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const { campaign, item, has_attribution } = promoAttribution();
    analytics.track(EVENTS.PROMO_PAGE_VIEWED, {
      ...(campaign ? { campaign } : {}),
      ...(item ? { item } : {}),
      has_attribution,
    });
  }, []);
  return null;
}

export function PromoCelebration({
  labels,
}: {
  labels: { welcomeTitle: string; welcomeBody: string; successTitle: string; successBody: string; dismiss: string };
}) {
  const auth = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [note, setNote] = React.useState<'welcome' | 'success' | null>(null);
  const celebrated = React.useRef(false);
  // Whether the visitor was signed out when the page first knew; null until auth resolves.
  const signedOutAtStart = React.useRef<boolean | null>(null);

  const celebrate = React.useCallback((kind: 'welcome' | 'success') => {
    if (celebrated.current) return;
    celebrated.current = true;
    setNote(kind);
    void fireConfetti();
  }, []);

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('checkout') !== 'success') return;
    celebrate('success');
    params.delete('checkout');
    const rest = params.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [celebrate, pathname, router]);

  const user = auth?.user ?? null;
  const loading = auth?.loading ?? true;
  React.useEffect(() => {
    if (loading) return;
    if (signedOutAtStart.current === null) {
      signedOutAtStart.current = !user;
      return;
    }
    if (!signedOutAtStart.current || !user) return;
    const created = Date.parse(user.metadata?.creationTime ?? '');
    if (Number.isFinite(created) && Date.now() - created < NEW_ACCOUNT_WINDOW_MS) celebrate('welcome');
  }, [loading, user, celebrate]);

  if (!note) return null;
  return (
    <div
      role="status"
      className="mb-8 flex items-start justify-between gap-3 rounded-lg border border-success/40 bg-surface-1 px-4 py-3"
      data-testid="promo-celebration"
    >
      <span className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold text-foreground">
          {note === 'success' ? labels.successTitle : labels.welcomeTitle}
        </span>
        <span className="text-sm text-muted-foreground">
          {note === 'success' ? labels.successBody : labels.welcomeBody}
        </span>
      </span>
      <button
        type="button"
        onClick={() => setNote(null)}
        aria-label={labels.dismiss}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
