'use client';

import { ShieldAlert } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { browserFamily, osFamily } from '@/lib/recorder/browser';
import { refusalHelpKey, refusalTitleKey } from '@/lib/recorder/help';
import type { RecorderRefusal } from './use-recorder';

/** Why the recording could not start, and how to allow it in this browser (decision 9). */
export function RecorderRefusalHelp({ refusal, onRetry }: { refusal: RecorderRefusal; onRetry: () => void }) {
  const { t } = useLocalization('interface');
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const helpKey = refusalHelpKey(refusal.failure, refusal.permission, browserFamily(ua), osFamily(ua));
  return (
    <div role="alert" className="rounded-lg border border-danger/50 bg-danger/10 p-4" data-testid="recorder-refusal" data-help={helpKey}>
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden="true" />
        <div className="min-w-0 space-y-2">
          <p className="font-medium text-foreground">{t(refusalTitleKey(refusal.permission))}</p>
          <p className="text-sm text-muted-foreground">{t(helpKey)}</p>
          {refusal.failure !== 'unsupported' && refusal.failure !== 'host_blocked' && (
            <Button size="sm" variant="outline" onClick={onRetry}>
              {t('recorder.tryAgain')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
