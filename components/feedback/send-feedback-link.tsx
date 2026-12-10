'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';

import { useLocalization } from '@/i18n/useLocalization';
import { stripLocalePrefix } from '@/i18n/locales';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';
import { cn } from '@/lib/utils';
import type { GeneralEntry } from '@/lib/feedback/api';

/**
 * The "Send feedback" entry (design TOOL_FEEDBACK.md §3.3): a footer link next to Contact and
 * a link in Account → Overview. It sits in the site footer, so it costs the first load almost
 * nothing: the sheet is a lazy chunk, and whether the API has feedback on (`FEEDBACK_ENABLED`)
 * is asked after idle through a dynamic import (`GET /api/features`, MM190; the old job probe
 * only on an API without it). Until the API says yes, and forever when it says no, the link
 * does not render at all.
 */
const SendFeedbackSheet = dynamic(() => import('./send-feedback-sheet').then((m) => m.SendFeedbackSheet), {
  ssr: false,
  loading: () => null,
});

/** /lab and the translator deployments never offer feedback (the footer is absent on /embed, /dr). */
const blockedPath = (pathname: string) => {
  const p = stripLocalePrefix(pathname || '/');
  return p === '/lab' || p.startsWith('/lab/');
};

type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/** True once the API answered that feedback is on. Asked once per tab session. */
export function useFeedbackEnabled(): boolean {
  const [on, setOn] = React.useState(false);
  React.useEffect(() => {
    if (isIrreversibleActionHidden()) return;
    let cancelled = false;
    const ask = () => {
      void Promise.all([import('@/lib/feedback/api'), import('@/lib/auth/authedFetch')])
        .then(([api, auth]) => api.probeFeedbackEnabled((input, init) => auth.authedFetch(input, init ?? {})))
        .then((yes) => {
          if (!cancelled && yes) setOn(true);
        })
        .catch(() => undefined);
    };
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(ask, { timeout: 4000 });
      return () => {
        cancelled = true;
        w.cancelIdleCallback?.(id);
      };
    }
    const id = window.setTimeout(ask, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, []);
  return on;
}

export function SendFeedbackLink({ entry, className, listItem = false }: { entry: GeneralEntry; className?: string; listItem?: boolean }) {
  const { t } = useLocalization(['interface']);
  const pathname = usePathname() ?? '/';
  const enabled = useFeedbackEnabled();
  const [open, setOpen] = React.useState(false);
  // Mounted from the first open on, so closing plays the sheet's exit animation.
  const [mounted, setMounted] = React.useState(false);
  if (!enabled || blockedPath(pathname)) return null;
  const Wrap = listItem ? 'li' : React.Fragment;
  return (
    <Wrap>
      <button
        type="button"
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        data-track={`feedback.${entry}:open`}
        data-track-via="general_feedback_opened"
        data-testid={`send-feedback-${entry}`}
        className={cn('text-start', className)}
      >
        {t('feedback.general.link')}
      </button>
      {mounted ? <SendFeedbackSheet open={open} onOpenChange={setOpen} entry={entry} /> : null}
    </Wrap>
  );
}

export default SendFeedbackLink;
