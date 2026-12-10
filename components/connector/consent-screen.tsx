'use client';

/**
 * MM208: the connector's consent page (`/connect/authorize?session=`). An AI app (Claude, ChatGPT)
 * started an OAuth sign-in on the API, which sent the browser here. The user signs in with the
 * site's own sign-in, reads which app asks (its name AND where it sends them back, because the name
 * is whatever the app registered) and what it may do, then presses Allow or Deny. The API answers
 * with the one-time address that finishes the sign-in (on the API's own origin only), and the
 * browser goes there.
 *
 * Every label arrives as a prop from the server component (pages.json never reaches a client
 * chunk). No ads, noindex (the page's metadata), not in the sitemap or Medi's knowledge.
 */
import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Laptop, ShieldAlert, X } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { PanelLoading } from '@/components/darkroom/panel-loading';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth/AuthProvider';
import { analytics, EVENTS } from '@/lib/analytics';
import { fmt } from '@/lib/account/retention';
import {
  ConsentGoneError,
  decideConsent,
  fetchConsentRequest,
  type ConnectorPermission,
  type ConsentRequest,
} from '@/lib/connector/api';

export interface ConsentCopy {
  eyebrow: string;
  title: string;
  intro: string;
  loading: string;
  signedOutTitle: string;
  signedOutBody: string;
  signIn: string;
  permissionsTitle: string;
  permissions: Record<ConnectorPermission, string>;
  cannotTitle: string;
  cannot: string;
  appLabel: string;
  returnLabel: string;
  unknownApp: string;
  loopbackWarning: string;
  dataNote: string;
  privacyLink: string;
  disconnectNote: string;
  allow: string;
  deny: string;
  allowing: string;
  denying: string;
  redirecting: string;
  goneTitle: string;
  goneBody: string;
  offTitle: string;
  offBody: string;
  missingTitle: string;
  missingBody: string;
  failed: string;
  retry: string;
}

/** The app's name as the page shows it: the registered name, else its host. */
export function displayName(req: Pick<ConsentRequest, 'appName' | 'redirectHost' | 'clientId'>): string {
  const name = req.appName.trim();
  if (name) return name.slice(0, 80);
  try {
    return new URL(req.clientId).hostname;
  } catch {
    return req.redirectHost || '?';
  }
}

/** Where the browser goes. A seam for tests; assigning location is the whole job. */
export const navigate = { to: (address: string) => window.location.assign(address) };

const Shell: React.FC<{ title: string; eyebrow?: string; children: React.ReactNode }> = ({ title, eyebrow, children }) => (
  <Panel as="section" eyebrow={eyebrow} title={title} titleAs="h1" className="mx-auto w-full max-w-xl">
    {children}
  </Panel>
);

export const ConsentScreen: React.FC<{ copy: ConsentCopy; privacyHref: string }> = ({ copy, privacyHref }) => {
  const auth = useAuth();
  const session = useSearchParams()?.get('session') ?? '';
  const signedIn = !!auth?.user;
  const request = useQuery({
    queryKey: ['connector-consent', session, auth?.user?.uid ?? ''],
    queryFn: ({ signal }) => fetchConsentRequest(session, signal),
    enabled: signedIn && session !== '',
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const [leaving, setLeaving] = React.useState(false);
  const decide = useMutation({
    mutationFn: (decision: 'approve' | 'deny') => decideConsent(session, decision),
    onSuccess: (address, decision) => {
      const req = request.data;
      if (decision === 'approve' && req) {
        analytics.track(EVENTS.CONNECTOR_CONNECTED, { app: req.app, permissions_count: Math.min(Math.max(req.permissions.length, 1), 3) });
      }
      setLeaving(true);
      navigate.to(address);
    },
  });

  if (!session) {
    return (
      <Shell title={copy.missingTitle}>
        <p className="text-sm leading-relaxed text-muted-foreground">{copy.missingBody}</p>
      </Shell>
    );
  }

  if (!auth || auth.loading) {
    return (
      <Shell title={copy.loading}>
        <PanelLoading variant="inline" label={copy.loading} />
      </Shell>
    );
  }

  if (!signedIn) {
    return (
      <Shell eyebrow={copy.eyebrow} title={copy.signedOutTitle}>
        <p className="text-sm leading-relaxed text-muted-foreground">{copy.signedOutBody}</p>
        <Button className="mt-5 min-h-11 sm:min-h-9" onClick={() => auth.openAuth({ intent: 'signin', source: 'connector_consent' })}>
          {copy.signIn}
        </Button>
      </Shell>
    );
  }

  if (request.isPending) {
    return (
      <Shell eyebrow={copy.eyebrow} title={copy.loading}>
        <PanelLoading variant="inline" label={copy.loading} />
      </Shell>
    );
  }

  if (request.isError) {
    const gone = request.error instanceof ConsentGoneError;
    return (
      <Shell title={gone ? copy.goneTitle : copy.failed}>
        {gone ? (
          <p className="text-sm leading-relaxed text-muted-foreground">{copy.goneBody}</p>
        ) : (
          <Button variant="outline" className="min-h-11 sm:min-h-9" onClick={() => void request.refetch()}>
            {copy.retry}
          </Button>
        )}
      </Shell>
    );
  }

  const req = request.data;
  if (!req) {
    return (
      <Shell title={copy.offTitle}>
        <p className="text-sm leading-relaxed text-muted-foreground">{copy.offBody}</p>
      </Shell>
    );
  }

  const app = displayName(req);
  const busy = decide.isPending || leaving;
  const gone = decide.error instanceof ConsentGoneError;

  return (
    <Shell eyebrow={copy.eyebrow} title={fmt(copy.title, { app })}>
      <p className="text-sm leading-relaxed text-muted-foreground">{fmt(copy.intro, { app })}</p>

      <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm" data-testid="consent-app">
        <dt className="text-muted-foreground">{copy.appLabel}</dt>
        <dd className="min-w-0 truncate font-medium text-foreground">{app}</dd>
        <dt className="text-muted-foreground">{copy.returnLabel}</dt>
        <dd className="min-w-0 truncate font-mono text-xs leading-5 text-foreground" dir="ltr">
          {req.redirectHost}
        </dd>
      </dl>

      {req.loopback || req.app === 'other' ? (
        <div role="note" className="mt-4 flex gap-3 rounded-md border border-edge bg-surface-2 p-3 text-sm text-foreground">
          {req.loopback ? <Laptop aria-hidden className="mt-0.5 size-4 shrink-0 text-premium" /> : <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-premium" />}
          <p className="leading-relaxed">{req.loopback ? fmt(copy.loopbackWarning, { host: req.redirectHost }) : copy.unknownApp}</p>
        </div>
      ) : null}

      <h2 className="mt-6 text-sm font-semibold text-foreground">{fmt(copy.permissionsTitle, { app })}</h2>
      <ul className="mt-2 grid gap-2" data-testid="consent-permissions">
        {req.permissions.map((p) => (
          <li key={p} className="flex gap-3 text-sm leading-relaxed text-foreground">
            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
            <span>{copy.permissions[p]}</span>
          </li>
        ))}
      </ul>

      <h2 className="mt-5 text-sm font-semibold text-foreground">{copy.cannotTitle}</h2>
      <p className="mt-2 flex gap-3 text-sm leading-relaxed text-muted-foreground">
        <X aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{copy.cannot}</span>
      </p>

      <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
        {fmt(copy.dataNote, { app })}{' '}
        <a href={privacyHref} className="text-primary underline decoration-primary/40 underline-offset-2">
          {copy.privacyLink}
        </a>
        {'. '}
        {copy.disconnectNote}
      </p>

      <div className="mt-6 flex flex-col-reverse gap-3 border-t border-edge pt-5 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 sm:min-h-9"
          disabled={busy}
          onClick={() => decide.mutate('deny')}
        >
          {decide.isPending && decide.variables === 'deny' ? copy.denying : copy.deny}
        </Button>
        <Button type="button" className="min-h-11 sm:min-h-9" disabled={busy} onClick={() => decide.mutate('approve')}>
          {decide.isPending && decide.variables === 'approve' ? copy.allowing : copy.allow}
        </Button>
      </div>
      <p role="status" aria-live="polite" className="mt-3 min-h-4 text-end text-xs text-muted-foreground">
        {leaving ? fmt(copy.redirecting, { app }) : decide.isError ? (gone ? copy.goneBody : copy.failed) : ''}
      </p>
    </Shell>
  );
};

export default ConsentScreen;
