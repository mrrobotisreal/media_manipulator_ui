'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { CircleCheck, Loader2 } from 'lucide-react';

import { Segmented } from '@/components/darkroom/segmented';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { useLocalization } from '@/i18n/useLocalization';
import { stripLocalePrefix } from '@/i18n/locales';
import { useAuth } from '@/lib/auth/AuthProvider';
import { trackFeedback } from '@/lib/feedback/analytics';
import { FeedbackApiError, type GeneralEntry, type GeneralKind } from '@/lib/feedback/api';
import { useSendGeneralFeedback } from '@/lib/feedback/queries';
import {
  EMPTY_GENERAL_DRAFT,
  FEEDBACK_BODY_MAX,
  GENERAL_BODY_MIN,
  feedbackTextLength,
  generalSentProps,
  normalizeGeneralText,
  pagePathOf,
  readGeneralDraft,
  validateGeneral,
  writeGeneralDraft,
  type GeneralDraft,
} from '@/lib/feedback/rules';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { keepFieldInView, useKeyboardInset } from '@/lib/useKeyboardInset';
import { cn } from '@/lib/utils';

import { INPUT_CLASS, PRIMARY_BUTTON_CLASS } from './feedback-detail-form';

export interface SendFeedbackSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where it was opened from (`general_feedback_*` `entry`, the API's `surface`). */
  entry: GeneralEntry;
}

const session = () => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * The general "Send feedback" box (design TOOL_FEEDBACK.md §3.3): Idea / Problem / Other plus
 * 10–1000 characters, an optional reply email for guests, and the page it was sent from shown
 * as "Sent from: /tools/compress-video". A side sheet on desktop, a bottom sheet on phones
 * that lifts above the keyboard. The draft survives in sessionStorage until it is sent; after
 * sending the sheet shows a confirmation and closes when the visitor says so.
 */
export function SendFeedbackSheet({ open, onOpenChange, entry }: SendFeedbackSheetProps) {
  const { t, dir } = useLocalization(['interface']);
  const phone = useMediaQuery('(max-width: 639px)');
  const keyboard = useKeyboardInset(open && phone);
  // A new body per opening: the form re-reads the stored draft and starts unsent.
  const [opening, setOpening] = React.useState(0);
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpening((n) => n + 1);
  }

  // Announce the open once per opening.
  React.useEffect(() => {
    if (open) trackFeedback('general_feedback_opened', { entry });
  }, [open, entry]);

  const side = phone ? 'bottom' : dir === 'rtl' ? 'left' : 'right';
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        data-testid="send-feedback-sheet"
        data-section="feedback-sheet"
        style={phone && keyboard > 0 ? { bottom: keyboard } : undefined}
        className={cn(
          'gap-0 p-0',
          phone ? 'max-h-[92dvh] rounded-t-xl' : 'w-full sm:max-w-[440px]',
        )}
      >
        <header className="border-b border-edge px-4 py-4 pe-12 sm:px-5">
          <SheetTitle className="text-base">{t('feedback.general.title')}</SheetTitle>
          <SheetDescription className="mt-1 text-sm text-muted-foreground">{t('feedback.general.description')}</SheetDescription>
        </header>
        <SheetBody key={opening} entry={entry} onDone={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ entry, onDone }: { entry: GeneralEntry; onDone: () => void }) {
  const { t, language } = useLocalization(['interface']);
  const auth = useAuth();
  const guest = !auth?.user;
  const pathname = usePathname() ?? '/';
  const send = useSendGeneralFeedback();
  const ids = React.useId();
  const textRef = React.useRef<HTMLTextAreaElement>(null);

  const [draft, setDraft] = React.useState<GeneralDraft>(() => readGeneralDraft(session()));
  const [error, setError] = React.useState<string | null>(null);
  const [invalid, setInvalid] = React.useState<'text' | 'email' | null>(null);
  const [sent, setSent] = React.useState(false);
  const honeypot = React.useRef<HTMLInputElement>(null);

  const update = (patch: Partial<GeneralDraft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      writeGeneralDraft(session(), next);
      return next;
    });
  };

  // The page path, as the visitor sees it (locale prefix dropped, like the API stores).
  const path = pagePathOf(stripLocalePrefix(pathname));
  const chars = feedbackTextLength(draft.text);
  const over = chars > FEEDBACK_BODY_MAX;

  const submit = () => {
    const problem = validateGeneral(draft, guest);
    setInvalid(problem === 'email' ? 'email' : problem ? 'text' : null);
    if (problem) {
      setError(
        problem === 'tooShort'
          ? t('feedback.general.tooShort', { min: GENERAL_BODY_MIN })
          : problem === 'tooLong'
            ? t('feedback.line.tooLong', { max: FEEDBACK_BODY_MAX })
            : t('feedback.line.emailInvalid'),
      );
      if (problem !== 'email') textRef.current?.focus();
      return;
    }
    setError(null);
    const email = draft.email.trim();
    send.mutate(
      {
        general_kind: draft.kind,
        body: normalizeGeneralText(draft.text),
        ...(guest && email ? { reply_email: email } : {}),
        page_path: path,
        locale: language.code,
        surface: entry,
        website: honeypot.current?.value ?? '',
      },
      {
        onSuccess: () => {
          trackFeedback('general_feedback_sent', generalSentProps(entry, draft.kind, draft.text));
          writeGeneralDraft(session(), null);
          setDraft(EMPTY_GENERAL_DRAFT);
          setSent(true);
        },
        onError: (err) => {
          if (err instanceof FeedbackApiError && err.status === 429) setError(t('feedback.general.rateLimited'));
          else if (err instanceof FeedbackApiError && err.field === 'reply_email') {
            setInvalid('email');
            setError(t('feedback.line.emailInvalid'));
          } else setError(t('feedback.general.failed'));
        },
      },
    );
  };

  return (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          {sent ? (
            <div role="status" className="grid gap-3 py-6 text-center" data-testid="send-feedback-sent">
              <CircleCheck aria-hidden="true" className="mx-auto size-8 text-data" />
              <p className="text-base font-medium text-foreground">{t('feedback.general.sentTitle')}</p>
              {guest ? <p className="text-sm text-muted-foreground">{t('feedback.general.sentBody')}</p> : null}
              <button
                type="button"
                onClick={onDone}
                data-track="feedback.sheet:done"
                className={cn(PRIMARY_BUTTON_CLASS, 'mx-auto mt-2')}
              >
                {t('feedback.general.done')}
              </button>
            </div>
          ) : (
            <form
              className="grid gap-5"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <Segmented<GeneralKind>
                name={`${ids}-kind`}
                label={t('feedback.general.kindLabel')}
                value={draft.kind}
                onValueChange={(kind) => update({ kind })}
                options={(['idea', 'problem', 'other'] as const).map((k) => ({ value: k, label: t(`feedback.general.kinds.${k}`) }))}
              />

              <div className="grid gap-1.5">
                <label htmlFor={`${ids}-text`} className="text-sm font-medium text-foreground">
                  {t('feedback.general.textLabel')}
                </label>
                <div className="relative">
                  <textarea
                    id={`${ids}-text`}
                    ref={textRef}
                    dir="auto"
                    rows={6}
                    value={draft.text}
                    aria-describedby={`${ids}-hint ${ids}-count`}
                    aria-invalid={over || invalid === 'text' || undefined}
                    onChange={(event) => {
                      update({ text: event.target.value });
                      if (invalid === 'text') setInvalid(null);
                    }}
                    onFocus={keepFieldInView}
                    className={cn(INPUT_CLASS, 'min-h-36 resize-y pt-2.5 pb-7 leading-relaxed')}
                  />
                  <span
                    id={`${ids}-count`}
                    dir="ltr"
                    className={cn(
                      'num pointer-events-none absolute end-3 bottom-2 font-mono text-xs tabular-nums',
                      over ? 'text-destructive' : 'text-muted-foreground',
                    )}
                  >
                    {t('feedback.line.counter', { n: chars, max: FEEDBACK_BODY_MAX })}
                  </span>
                </div>
                <p id={`${ids}-hint`} className="text-xs text-muted-foreground">
                  {t('feedback.general.textHint', { min: GENERAL_BODY_MIN })}
                </p>
              </div>

              {guest ? (
                <div className="grid gap-1.5">
                  <label htmlFor={`${ids}-email`} className="text-sm text-muted-foreground">
                    {t('feedback.line.emailLabel')}
                  </label>
                  <input
                    id={`${ids}-email`}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    maxLength={254}
                    value={draft.email}
                    aria-invalid={invalid === 'email' || undefined}
                    onChange={(event) => {
                      update({ email: event.target.value });
                      if (invalid === 'email') setInvalid(null);
                    }}
                    onFocus={keepFieldInView}
                    className={cn(INPUT_CLASS, 'h-11 sm:h-9')}
                  />
                </div>
              ) : null}

              {/* Honeypot: hidden from people and assistive tech, filled only by bots. */}
              <div aria-hidden="true" className="absolute -start-[10000px] top-auto size-px overflow-hidden">
                <label htmlFor={`${ids}-website`}>{t('feedback.general.honeypot')}</label>
                <input id={`${ids}-website`} ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </div>

              <p className="font-mono text-xs text-muted-foreground" data-testid="send-feedback-path">
                <span dir="auto">{t('feedback.general.sentFrom', { path })}</span>
              </p>

              <div className="grid gap-2">
                <button
                  type="submit"
                  disabled={send.isPending}
                  aria-busy={send.isPending || undefined}
                  data-track="feedback.sheet:send"
                  data-track-via="general_feedback_sent"
                  className={cn(PRIMARY_BUTTON_CLASS, 'w-full sm:w-fit')}
                >
                  {send.isPending ? <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : null}
                  {send.isPending ? t('feedback.general.sending') : t('feedback.general.send')}
                </button>
                <p role="alert" className="min-h-5 text-sm text-destructive">
                  {error ?? ''}
                </p>
              </div>
            </form>
          )}
        </div>
  );
}

export default SendFeedbackSheet;
