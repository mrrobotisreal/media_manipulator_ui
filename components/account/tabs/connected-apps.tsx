'use client';

/**
 * MM208: Account → Privacy & data → "Connected apps" (ticket decision 6). Each AI app the account
 * allowed, what it may do, when it was connected and last used, and Disconnect, which ends its
 * access at once (the API revokes the grant and deletes its tokens).
 *
 * The whole section is absent while the connector is closed to this account: the API's routes are
 * the router's 404 for anyone but an operator until `MCP_PUBLIC` is true, and the list call reads
 * that as "not here" (null). It also renders nothing for an account that never connected an app.
 */
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/account/confirm-dialog';
import type { AccountCopy } from '@/components/account/account-copy';
import { DANGER_TEXT_BUTTON_CLASS } from '@/components/account/tabs/shared';
import { Panel } from '@/components/darkroom/panel';
import { PanelLoading } from '@/components/darkroom/panel-loading';
import { useLocalization } from '@/i18n/useLocalization';
import { analytics, EVENTS } from '@/lib/analytics';
import { fmt } from '@/lib/account/retention';
import { disconnectApp, fetchConnectedApps, type ConnectedApp, type ConnectorPermission } from '@/lib/connector/api';
import { isIrreversibleActionHidden } from '@/lib/translator/mode';

export const connectedAppsKey = (uid: string) => ['connector-grants', uid] as const;

function appLabel(a: ConnectedApp): string {
  const name = a.appName.trim();
  return name ? name.slice(0, 80) : a.redirectHost;
}

export const ConnectedApps: React.FC<{ copy: AccountCopy; uid: string }> = ({ copy, uid }) => {
  const c = copy.connectedApps;
  const { formatDate } = useLocalization('interface');
  const qc = useQueryClient();
  const apps = useQuery({
    queryKey: connectedAppsKey(uid),
    queryFn: ({ signal }) => fetchConnectedApps(signal),
    staleTime: 30_000,
    retry: 1,
  });
  const [pending, setPending] = React.useState<ConnectedApp | null>(null);
  const [live, setLive] = React.useState('');
  const disconnect = useMutation({
    mutationFn: (a: ConnectedApp) => disconnectApp(a.id),
    onSuccess: (_void, a) => {
      analytics.track(EVENTS.CONNECTOR_REVOKED, { app: a.app, entry: 'account' });
      qc.setQueryData<ConnectedApp[] | null>(connectedAppsKey(uid), (prev) => (prev ? prev.filter((x) => x.id !== a.id) : prev));
      void qc.invalidateQueries({ queryKey: connectedAppsKey(uid) });
      void qc.invalidateQueries({ queryKey: ['connector-status'] });
      const message = fmt(c.disconnected, { app: appLabel(a) });
      setLive(message);
      toast.success(message);
      setPending(null);
    },
    onError: (_e, a) => {
      const message = fmt(c.disconnectFailed, { app: appLabel(a) });
      setLive(message);
      toast.error(message);
    },
  });

  // Closed to this account (404), or never connected: no section at all.
  if (apps.data === null) return null;
  if (apps.isSuccess && apps.data.length === 0 && !disconnect.isSuccess) return null;

  const date = (iso: string) => formatDate(iso, { year: 'numeric', month: 'short', day: 'numeric' });

  return (
    <Panel title={c.title} titleAs="h2" data-testid="connected-apps">
      <div role="status" aria-live="polite" className="sr-only">
        {live}
      </div>
      {apps.isPending ? (
        <PanelLoading variant="inline" label={c.loading} />
      ) : apps.isError ? (
        <p className="text-sm text-muted-foreground">{c.loadFailed}</p>
      ) : apps.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">{c.empty}</p>
      ) : (
        <>
          <p className="mb-4 text-sm leading-relaxed text-muted-foreground">{c.intro}</p>
          <ul>
            {apps.data.map((a) => (
              <li
                key={a.id}
                data-testid="connected-app"
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-edge py-3.5 first:pt-0 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{appLabel(a)}</p>
                  <p className="num text-xs text-muted-foreground">
                    {[
                      fmt(c.connected, { date: date(a.connectedAt) }),
                      a.lastUsedAt ? fmt(c.lastUsed, { date: date(a.lastUsedAt) }) : c.neverUsed,
                    ].join(' · ')}
                  </p>
                  <p className="text-xs text-muted-foreground" dir="auto">
                    {fmt(c.returnsTo, { host: a.redirectHost })}
                  </p>
                  {a.permissions.length ? (
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{c.permissionsLabel}</span>
                      {a.permissions.map((p: ConnectorPermission) => (
                        <span key={p} className="rounded-full border border-edge px-2 py-0.5 text-foreground">
                          {c.permissions[p]}
                        </span>
                      ))}
                    </p>
                  ) : null}
                </div>
                {isIrreversibleActionHidden() ? null : (
                  <button type="button" className={DANGER_TEXT_BUTTON_CLASS} onClick={() => setPending(a)}>
                    {c.disconnect}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open && !disconnect.isPending) setPending(null);
        }}
        title={pending ? fmt(c.disconnectTitle, { app: appLabel(pending) }) : ''}
        description={pending ? fmt(c.disconnectBody, { app: appLabel(pending) }) : ''}
        confirmLabel={c.disconnectConfirm}
        cancelLabel={c.cancel}
        busy={disconnect.isPending}
        onConfirm={() => {
          if (pending) disconnect.mutate(pending);
        }}
      />
    </Panel>
  );
};

export default ConnectedApps;
