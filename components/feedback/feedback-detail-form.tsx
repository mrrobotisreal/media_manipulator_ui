'use client';

import * as React from 'react';
import { Check, Loader2 } from 'lucide-react';

import { useLocalization } from '@/i18n/useLocalization';
import { FEEDBACK_BODY_MAX, feedbackTextLength } from '@/lib/feedback/rules';
import { keepFieldInView } from '@/lib/useKeyboardInset';
import { cn } from '@/lib/utils';

/**
 * The part of tool feedback that opens after 👎, "Add a note" or "Tell us what happened"
 * (design TOOL_FEEDBACK.md §3.1-§3.2): reason chips (a multi-select group of toggle buttons),
 * a private note with a counter, the guest-only reply email, then Send and (optionally) Skip.
 * Controlled; the line and the failed disclosure own the state and the request.
 */

export const INPUT_CLASS =
  'block w-full rounded-md border border-input bg-surface-0/60 px-3 text-base text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-[invalid=true]:border-destructive md:text-sm';

export const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-5 font-medium text-primary-foreground transition-colors duration-[var(--dur-fast)] hover:bg-[var(--accent-primary-hover)] disabled:cursor-wait disabled:opacity-80 sm:min-h-10';

export interface FeedbackDetailFormProps {
  /** Reason keys to offer (`feedback.reasons.<key>`); empty hides the group. */
  reasons: string[];
  selected: string[];
  onToggleReason: (key: string) => void;
  /** The group's visible question ("What went wrong? (pick any)"). */
  reasonsLabel: string;
  text: string;
  onText: (text: string) => void;
  email: string;
  onEmail: (email: string) => void;
  /** Guests see the optional reply email; signed-in accounts are reachable already. */
  guest: boolean;
  sending: boolean;
  /** An inline error line (a refused save, a bad email, text over the limit). */
  error?: string | null;
  invalid?: 'text' | 'email' | null;
  onSend: () => void;
  onSkip?: () => void;
  /** Focus the first control when the form opens from a deliberate tap. */
  autoFocus?: boolean;
  /** `data-track` prefix (`feedback.result`, `feedback.failed`). */
  track: string;
  /** The catalog event the Send click already records (`data-track-via`). */
  sendVia: string;
}

export function FeedbackDetailForm({
  reasons,
  selected,
  onToggleReason,
  reasonsLabel,
  text,
  onText,
  email,
  onEmail,
  guest,
  sending,
  error,
  invalid,
  onSend,
  onSkip,
  autoFocus,
  track,
  sendVia,
}: FeedbackDetailFormProps) {
  const { t } = useLocalization(['interface']);
  const ids = React.useId();
  const firstRef = React.useRef<HTMLButtonElement | HTMLTextAreaElement | null>(null);
  const chars = feedbackTextLength(text);
  const over = chars > FEEDBACK_BODY_MAX;

  React.useEffect(() => {
    if (autoFocus) firstRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSend();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && onSkip && !event.defaultPrevented) {
          event.preventDefault();
          onSkip();
        }
      }}
    >
      {reasons.length > 0 ? (
        <div className="grid gap-2">
          <p id={`${ids}-reasons`} className="text-sm font-medium text-foreground">
            {reasonsLabel}
          </p>
          <div role="group" aria-labelledby={`${ids}-reasons`} className="flex flex-wrap gap-2">
            {reasons.map((key, i) => {
              const on = selected.includes(key);
              return (
                <button
                  key={key}
                  ref={i === 0 ? (el) => void (firstRef.current = el) : undefined}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onToggleReason(key)}
                  data-track={`${track}:reason`}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-start text-sm transition-colors duration-[var(--dur-fast)] ease-[var(--ease-instrument)] sm:min-h-9',
                    on
                      ? 'border-data/70 bg-data/10 text-foreground'
                      : 'border-edge text-muted-foreground hover:border-edge-strong hover:bg-surface-2 hover:text-foreground',
                  )}
                >
                  {on ? <Check aria-hidden="true" className="size-3.5 shrink-0 text-data" /> : null}
                  {t(`feedback.reasons.${key}`)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <label htmlFor={`${ids}-text`} className="text-sm text-muted-foreground">
          {t('feedback.line.noteLabel')}
        </label>
        <div className="relative">
          <textarea
            id={`${ids}-text`}
            ref={reasons.length === 0 ? (el) => void (firstRef.current = el) : undefined}
            dir="auto"
            rows={3}
            value={text}
            aria-describedby={`${ids}-count`}
            aria-invalid={over || invalid === 'text' || undefined}
            onChange={(event) => onText(event.target.value)}
            onFocus={keepFieldInView}
            className={cn(INPUT_CLASS, 'min-h-24 resize-y pt-2.5 pb-7 leading-relaxed')}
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
      </div>

      {guest ? (
        <div className="grid gap-1.5 sm:max-w-sm">
          <label htmlFor={`${ids}-email`} className="text-sm text-muted-foreground">
            {t('feedback.line.emailLabel')}
          </label>
          <input
            id={`${ids}-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            maxLength={254}
            aria-invalid={invalid === 'email' || undefined}
            onChange={(event) => onEmail(event.target.value)}
            onFocus={keepFieldInView}
            className={cn(INPUT_CLASS, 'h-11 sm:h-9')}
          />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="submit"
          disabled={sending}
          aria-busy={sending || undefined}
          data-track={`${track}:send`}
          data-track-via={sendVia}
          className={PRIMARY_BUTTON_CLASS}
        >
          {sending ? <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> : null}
          {sending ? t('feedback.line.sending') : t('feedback.line.send')}
        </button>
        {onSkip ? (
          <button
            type="button"
            onClick={onSkip}
            data-track={`${track}:skip`}
            className="min-h-11 rounded-md px-2 text-sm text-muted-foreground transition-colors hover:text-foreground sm:min-h-9"
          >
            {t('feedback.line.skip')}
          </button>
        ) : null}
      </div>
      <p role="alert" className="min-h-5 text-sm text-destructive empty:min-h-0">
        {error ?? ''}
      </p>
    </form>
  );
}
