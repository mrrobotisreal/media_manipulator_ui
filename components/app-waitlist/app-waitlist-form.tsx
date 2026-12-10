'use client';

import * as React from 'react';
import Link from 'next/link';
import { CircleAlert, CircleCheck, Clock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { INPUT_CLASS } from '@/components/feedback/feedback-detail-form';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { analytics, EVENTS, getSessionId } from '@/lib/analytics';
import { useAuth } from '@/lib/auth/AuthProvider';
import { keepFieldInView } from '@/lib/useKeyboardInset';
import { cn } from '@/lib/utils';
import {
  platformsProp,
  readLinkState,
  validateWaitlist,
  withoutLinkState,
  type WaitlistField,
  type WaitlistForm,
  type WaitlistLinkState,
  type WaitlistPlacement,
} from '@/lib/waitlist/api';
import { useJoinWaitlist } from '@/lib/waitlist/queries';

/**
 * MM180: "Notify me" and the inline waitlist form, shared by the home note and the footer line.
 * The lead (the server-rendered sentence on the home page) is passed in, so it stays in the
 * prerendered HTML. The form body mounts only once opened: until then this island holds no
 * query state and makes no request. Never sends the address to analytics.
 */
export interface AppWaitlistFormProps {
  placement: WaitlistPlacement;
  /** What sits beside "Notify me" (the note's sentence, or the footer line). */
  lead: React.ReactNode;
  className?: string;
}

const T = 'interface:appWaitlist';

export function AppWaitlistForm({ placement, lead, className }: AppWaitlistFormProps) {
  const { t } = useLocalization(['interface']);
  const [open, setOpen] = React.useState(false);
  const [linkState, setLinkState] = React.useState<WaitlistLinkState | null>(null);
  const bodyId = React.useId();

  // The confirm and unsubscribe links land on the home page with ?waitlist=<state>. Read it once
  // after mount (no useSearchParams, so the page stays prerendered) and drop it from the URL so
  // a reload does not repeat the notice.
  React.useEffect(() => {
    if (placement !== 'home') return;
    const state = readLinkState(window.location.search);
    if (!state) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one read of the landing URL
    setLinkState(state);
    window.history.replaceState(window.history.state, '', withoutLinkState(window.location.href));
  }, [placement]);

  const onOpen = () => {
    if (open) return;
    setOpen(true);
    setLinkState(null);
    analytics.track(EVENTS.APP_WAITLIST_OPENED, { placement }, { feature: 'app_waitlist' });
  };

  return (
    <div className={cn('@container', className)} data-testid={`app-waitlist-${placement}`}>
      <div className="flex flex-col gap-3 @xl:flex-row @xl:items-center @xl:justify-between @xl:gap-6">
        <div className="min-w-0">{lead}</div>
        {!open ? (
          <Button
            type="button"
            variant="outline"
            onClick={onOpen}
            aria-expanded={false}
            aria-controls={bodyId}
            className="min-h-11 self-start @xl:self-center"
          >
            {t(`${T}.notifyMe`)}
          </Button>
        ) : null}
      </div>

      {linkState ? <LinkNotice state={linkState} /> : null}

      {/* Expands from zero height: the grid-rows track animates, the content keeps its size. */}
      <div
        id={bodyId}
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0 overflow-hidden">{open ? <WaitlistFormBody placement={placement} /> : null}</div>
      </div>
    </div>
  );
}

function LinkNotice({ state }: { state: WaitlistLinkState }) {
  const { t } = useLocalization(['interface']);
  const good = state === 'confirmed' || state === 'removed';
  const Icon = good ? CircleCheck : CircleAlert;
  const key = { confirmed: 'linkConfirmed', expired: 'linkExpired', removed: 'linkRemoved', unknown: 'linkUnknown' }[state];
  return (
    <p role="status" data-testid="app-waitlist-link-state" className="mt-4 flex items-start gap-2 text-sm text-foreground">
      <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', good ? 'text-data' : 'text-muted-foreground')} />
      <span>{t(`${T}.${key}`)}</span>
    </p>
  );
}

function WaitlistFormBody({ placement }: { placement: WaitlistPlacement }) {
  const { t, language } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const auth = useAuth();
  const join = useJoinWaitlist();
  const ids = React.useId();
  const emailRef = React.useRef<HTMLInputElement>(null);
  const honeypot = React.useRef<HTMLInputElement>(null);
  const [form, setForm] = React.useState<Omit<WaitlistForm, 'website'>>(() => ({
    // Signed-in visitors get their account's address filled in.
    email: auth?.user?.email ?? '',
    android: true,
    ios: false,
  }));
  const [invalid, setInvalid] = React.useState<WaitlistField | null>(null);
  const [sentTo, setSentTo] = React.useState<string | null>(null);

  // Opened by a press of "Notify me": the address is what the visitor came to type.
  React.useEffect(() => {
    emailRef.current?.focus({ preventScroll: true });
  }, []);

  const outcome = join.data;
  const busy = join.isPending;

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const website = honeypot.current?.value ?? '';
    const full: WaitlistForm = { ...form, website };
    const bad = website ? null : validateWaitlist(full);
    if (bad) {
      setInvalid(bad);
      join.reset();
      (bad === 'email' ? emailRef.current : document.getElementById(`${ids}-android`))?.focus();
      return;
    }
    let sessionId: string | undefined;
    try {
      sessionId = getSessionId();
    } catch {
      sessionId = undefined;
    }
    join.mutate(
      { form: full, placement, locale: language.code, sessionId },
      {
        onSuccess: (result) => {
          if (result.kind === 'invalid') setInvalid(result.field);
          if (result.kind !== 'sent') return;
          setSentTo(full.email.trim());
          // The ticked boxes and where; never the address.
          if (!website) {
            analytics.track(EVENTS.APP_WAITLIST_SENT, { placement, platforms: platformsProp(full) }, { feature: 'app_waitlist' });
          }
        },
      },
    );
  };

  if (sentTo !== null) {
    return (
      <div role="status" data-testid="app-waitlist-sent" className="mt-4 flex items-start gap-3 rounded-md border border-edge bg-surface-2 p-4">
        <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-data" />
        <div className="min-w-0">
          <p className="font-medium text-foreground">{t(`${T}.sentTitle`)}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(`${T}.sentBody`, { email: sentTo })}
          </p>
        </div>
      </div>
    );
  }

  const set = (key: 'android' | 'ios') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setForm((f) => ({ ...f, [key]: checked }));
    if (invalid === 'platforms') setInvalid(null);
  };
  const fid = (k: string) => `${ids}-${k}`;
  const failure = outcome && (outcome.kind === 'error' || outcome.kind === 'try_later') ? outcome.kind : null;
  const chip =
    'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-edge bg-surface-2 px-3 text-sm text-foreground transition-colors duration-[var(--dur-fast)] hover:border-primary/40 has-[:checked]:border-primary/60 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/50';

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-busy={busy}
      data-testid="app-waitlist-form"
      className="mt-4 border-t border-edge pt-4"
    >
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start">
        <div className="min-w-0 flex-1 @2xl:max-w-sm">
          <label htmlFor={fid('email')} className="mb-1.5 block text-sm font-medium text-foreground">
            {t(`${T}.emailLabel`)}
          </label>
          <input
            ref={emailRef}
            id={fid('email')}
            name="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            maxLength={254}
            value={form.email}
            onChange={(e) => {
              const email = e.target.value;
              setForm((f) => ({ ...f, email }));
              if (invalid === 'email') setInvalid(null);
            }}
            onFocus={keepFieldInView}
            aria-invalid={invalid === 'email'}
            aria-describedby={invalid === 'email' ? fid('email-error') : undefined}
            // Room for the fixed top nav and the consent bar when keepFieldInView scrolls it.
            className={cn(INPUT_CLASS, 'h-11 scroll-mt-20 scroll-mb-36')}
          />
          {invalid === 'email' ? (
            <p id={fid('email-error')} className="mt-1.5 text-sm text-destructive">
              {t(`${T}.invalidEmail`)}
            </p>
          ) : null}
        </div>

        <fieldset
          className="min-w-0"
          aria-invalid={invalid === 'platforms'}
          aria-describedby={invalid === 'platforms' ? fid('platforms-error') : undefined}
        >
          <legend className="mb-1.5 text-sm font-medium text-foreground">{t(`${T}.platformsLegend`)}</legend>
          <div className="flex flex-wrap gap-2">
            <label className={chip}>
              <input
                id={fid('android')}
                type="checkbox"
                name="android"
                checked={form.android}
                onChange={set('android')}
                className="size-4 accent-[var(--accent-primary)]"
              />
              {t(`${T}.android`)}
            </label>
            <label className={chip}>
              <input
                type="checkbox"
                name="ios"
                checked={form.ios}
                onChange={set('ios')}
                className="size-4 accent-[var(--accent-primary)]"
              />
              {t(`${T}.iphone`)}
            </label>
          </div>
          {invalid === 'platforms' ? (
            <p id={fid('platforms-error')} className="mt-1.5 text-sm text-destructive">
              {t(`${T}.invalidPlatforms`)}
            </p>
          ) : null}
        </fieldset>

        {/* Honeypot: hidden from people and assistive tech, filled only by bots. */}
        <div aria-hidden="true" className="absolute -start-[10000px] top-auto size-px overflow-hidden">
          <label htmlFor={fid('website')}>{t(`${T}.honeypot`)}</label>
          <input id={fid('website')} ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </div>

        <Button type="submit" disabled={busy} className="min-h-11 w-full px-6 @2xl:mt-[1.625rem] @2xl:w-auto">
          {busy ? t(`${T}.sending`) : t(`${T}.send`)}
        </Button>
      </div>

      <p className="mt-3 max-w-prose text-xs leading-relaxed text-muted-foreground">
        {t(`${T}.consent`)}{' '}
        <Link
          href={localized('/privacy-policy')}
          prefetch={false}
          className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
        >
          {t(`${T}.privacyLink`)}
        </Link>
      </p>

      {failure ? (
        <p
          role="alert"
          data-testid={`app-waitlist-${failure}`}
          className={cn('mt-3 flex items-start gap-2 text-sm', failure === 'error' ? 'text-destructive' : 'text-foreground')}
        >
          {failure === 'error' ? (
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          ) : (
            <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
          <span>{t(failure === 'error' ? `${T}.error` : `${T}.tryLater`)}</span>
        </p>
      ) : null}
    </form>
  );
}

export default AppWaitlistForm;
