'use client';

import React from 'react';
import Link from 'next/link';

import { analytics, EVENTS } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useUpgradeAction } from '@/lib/billing/useUpgradeAction';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { formatRestoreLength, type RestoreUpgradeLine as Line } from '@/lib/restoreRunPlan';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';

/**
 * MM236 decision 11: a quiet line under the snippet selector when the selection sits at the
 * caller's limit (or they asked for the locked Long video switch) and a higher plan allows
 * more. It states the caller's real limit and the next plan's real number from /api/tiers.
 * Nothing blocks and nothing counts down. Anonymous -> the signup modal and free -> Checkout
 * (useUpgradeAction, which fires `upgrade_cta_clicked`); Premium -> /pricing, since Premium
 * to Pro is a plan change, as everywhere else.
 */
export function RestoreUpgradeLine({ line }: { line: Line }) {
  const { t, language } = useLocalization('interface');
  const auth = useAuth();
  const upgrade = useUpgradeAction(line.placement);
  const localized = useLocalizedHref();
  const locale = language?.code ?? 'en-US';
  if (isIrreversibleActionHidden()) return null;

  const values = { current: formatRestoreLength(line.current, locale), next: formatRestoreLength(line.next, locale) };
  const text = t(`videoRestore.upgrade.${line.kind}`, values);
  const linkClass = 'underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground disabled:opacity-60';

  let action: React.ReactNode = null;
  if (line.kind === 'proLong') {
    action = (
      <Link
        href={localized('/pricing')}
        className={linkClass}
        onClick={() => analytics.track(EVENTS.UPGRADE_CTA_CLICKED, { placement: line.placement, from_tier: auth?.tier ?? 'premium' })}
      >
        {t('videoRestore.upgrade.proAction')}
      </Link>
    );
  } else if (upgrade.visible) {
    action = (
      <button type="button" onClick={upgrade.run} disabled={upgrade.busy} className={linkClass}>
        {t(line.kind === 'signupClip' ? 'videoRestore.upgrade.signupAction' : 'videoRestore.upgrade.premiumAction')}
      </button>
    );
  }

  return (
    <p className="text-sm text-muted-foreground" data-testid="restore-upgrade-line" data-kind={line.kind}>
      {text}
      {action ? <> {action}</> : null}
    </p>
  );
}

export default RestoreUpgradeLine;
