'use client';

import * as React from 'react';

import { UploadLimitsStack, UploadLimitsText } from '@/components/tools/panel-chrome';
import { useAuth } from '@/lib/auth/AuthProvider';
import { isPaidTier } from '@/lib/auth/accountApi';
import {
  UPLOAD_LIMITS_KEYS,
  UPLOAD_LIMITS_SEPARATOR,
  YOUR_FILES_PATH,
  uploadLimitsCopy,
  uploadLimitsPending,
  uploadLimitsSizers,
  type UploadDailyMetric,
  type UploadLengthKind,
  type UploadLimitsTranslate,
} from '@/lib/auth/uploadLimitsCopy';
import { useUpgradeAction } from '@/lib/billing/useUpgradeAction';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';

export interface UploadLimitsLineProps {
  /** Which length cap applies (`lengthKindForAccept(accept)`); null prints no length. */
  length: UploadLengthKind;
  /** The allowance this box spends (`quotaMetricForTask`); null prints no daily number. */
  metric: UploadDailyMetric;
  /** False where the upload is deleted once read (metadata inspector): no retention is stated. */
  keepsFiles?: boolean;
  className?: string;
}

/**
 * MM178: the visitor's limits beside the upload box, before they pick a file: largest file,
 * longest video or audio, the daily allowance this tool spends, and how long the files are
 * kept. Every number is the server's (`useAuth().limits`); the words are `uploadLimitsCopy`.
 * MM193: the "how long files are kept" fact links to How it works, "What happens to your file".
 *
 * Replaces MM40's UploadLimitHint and keeps its "larger files need ..." link (placement
 * `file_limit_hint`). While the limits are unknown, or their request failed, it shows the
 * retention sentence alone. Its height never changes (UploadLimitsStack).
 */
export function UploadLimitsLine({ length, metric, keepsFiles = true, className }: UploadLimitsLineProps) {
  const auth = useAuth();
  const { t, language } = useLocalization(['interface']);
  const upgrade = useUpgradeAction('file_limit_hint');
  const localized = useLocalizedHref();
  const locale = language?.code ?? 'en-US';
  const tr = t as unknown as UploadLimitsTranslate;

  // Outside the provider (/embed, /dr) there is no tier and never will be: render nothing,
  // a synchronous decision that shifts nothing.
  if (!auth) return null;

  const ready = !auth.loading && auth.limits !== null;
  const copy = uploadLimitsCopy({ limits: auth.limits, tier: auth.tier, ready, length, metric, keepsFiles, locale, t: tr });
  const sizers = uploadLimitsSizers({ length, metric, keepsFiles, locale, t: tr });

  const upsell =
    // File size is a limit Pro does not raise (MM40 decision 3): paid tiers see no upsell.
    copy.state === 'pending' || isPaidTier(auth.tier) || !upgrade.visible
      ? null
      : tr(auth.tier === 'anonymous' ? UPLOAD_LIMITS_KEYS.moreFree : UPLOAD_LIMITS_KEYS.morePremium);

  return (
    <UploadLimitsStack sizers={[uploadLimitsPending(tr, keepsFiles), sizers.guest, sizers.account]} className={className}>
      {/* MM193: the retention fact links to How it works, "What happens to your file". */}
      <UploadLimitsText text={copy.text} retention={copy.retention} href={localized(YOUR_FILES_PATH)} />
      {upsell ? (
        <>
          {UPLOAD_LIMITS_SEPARATOR}
          <button
            type="button"
            // `upgrade_cta_clicked` (priority 0) fires inside the hook, with `placement`
            // matching the `source` passed to openAuth. Routing: anonymous -> signup modal,
            // free -> Checkout.
            onClick={upgrade.run}
            disabled={upgrade.busy}
            className="underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground"
          >
            {upsell}
          </button>
        </>
      ) : null}
    </UploadLimitsStack>
  );
}

export default UploadLimitsLine;
