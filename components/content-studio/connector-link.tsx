'use client';

/**
 * MM208/MM209: Darkroom's "AI app" control. When this account has an AI app connected
 * (Account → Privacy & data → Connected apps), the open project's tab links to the API so the
 * app's tool calls reach it (`lib/connector/link.ts`); this shows whether the tab is linked, lets
 * another tab take over, and has Stop. Never in the CreaTV embed.
 *
 * MM209 decision 7: with `MCP_PUBLIC` on (the status route's `public`), an account with no app
 * connected yet sees "Connect an AI app", labelled beta: the address to paste and the steps for
 * Claude and ChatGPT. While the connector is for operators only, the status route is the router's
 * 404 for everyone else, so the editor is unchanged for every other user; an operator with no app
 * connected sees nothing either.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cable, Check, CircleStop, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { copyText } from '@/components/metadata/clipboard';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { useAuth } from '@/lib/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { useConnectorActivity } from '@/lib/connector/activity';
import { fetchConnectorStatus } from '@/lib/connector/api';
import type { ConnectorLinkState } from '@/lib/connector/link';
import { stopConnectorAccess } from '@/lib/connector/stop';
import { useConnectorLink } from '@/lib/connector/useConnectorLink';

export const CONNECTOR_STATUS_KEY = ['connector-status'] as const;

export function ConnectorLinkControl({ projectId, embedded }: { projectId: string; embedded: boolean }) {
  const { t } = useLocalization('interface');
  const localized = useLocalizedHref();
  const auth = useAuth();
  const signedIn = !embedded && !!auth?.user;
  const qc = useQueryClient();
  const status = useQuery({ queryKey: CONNECTOR_STATUS_KEY, queryFn: fetchConnectorStatus, enabled: signedIn, retry: false, staleTime: 60_000 });
  const connected = signedIn && (status.data?.connectedApps ?? 0) > 0;
  const offerConnect = signedIn && status.data?.public === true;
  const stopState = useConnectorActivity((s) => s.stopState);
  const epoch = useConnectorActivity((s) => s.epoch);
  // After Stop the link closes for good, until "Let AI apps work here again".
  const link = useConnectorLink(projectId, connected && stopState !== 'stopped', auth?.limits?.captionWordEdit === true, epoch);

  if (!connected && !offerConnect) return null;
  const linked = connected && stopState === 'none' && link?.kind === 'linked';

  const text = (s: ConnectorLinkState | null): string => {
    if (stopState === 'stopping') return t('contentStudio.connector.banner.stopping');
    if (stopState === 'stopped') return t('contentStudio.connector.stoppedShort');
    switch (s?.kind) {
      case 'linked':
        return t('contentStudio.connector.linked');
      case 'retrying':
        return t('contentStudio.connector.retrying', { seconds: Math.round(s.inMs / 1000) });
      case 'replaced':
        return t('contentStudio.connector.replaced');
      case 'stopped':
        return t('contentStudio.connector.stoppedShort');
      case 'off':
        return t('contentStudio.connector.off');
      case 'error':
        return s.message;
      default:
        return t('contentStudio.connector.linking');
    }
  };

  return (
    <Popover onOpenChange={(open) => (open ? void qc.invalidateQueries({ queryKey: CONNECTOR_STATUS_KEY }) : undefined)}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" title={t('contentStudio.connector.title')} data-testid="connector-link-toggle">
          <Cable className="w-4 h-4 mr-1" />
          {connected ? t('contentStudio.connector.button') : t('contentStudio.connector.connect.button')}
          {connected ? (
            <>
              <span aria-hidden className={cn('ml-1.5 size-1.5 rounded-full', linked ? 'bg-success' : 'bg-muted-foreground/60')} />
              <span className="sr-only">({linked ? t('contentStudio.connector.statusLinked') : t('contentStudio.connector.statusNotLinked')})</span>
            </>
          ) : (
            <BetaTag label={t('contentStudio.connector.connect.beta')} />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] space-y-3 text-sm">
        {connected ? (
          <>
            <div className="space-y-1">
              <p className="font-semibold text-card-foreground">{t('contentStudio.connector.title')}</p>
              <p className="text-muted-foreground">{t('contentStudio.connector.body')}</p>
            </div>
            <div className="space-y-2 border-t border-edge pt-3">
              <p className={cn('text-muted-foreground', link?.kind === 'error' && 'text-destructive')} role="status">
                {text(link)}
              </p>
              <div className="flex flex-wrap gap-2">
                {stopState === 'none' && link?.kind === 'replaced' ? (
                  <Button variant="outline" size="sm" onClick={() => useConnectorActivity.getState().relink()}>
                    {t('contentStudio.connector.linkThisTab')}
                  </Button>
                ) : null}
                {stopState === 'none' && link?.kind !== 'replaced' && link?.kind !== 'off' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    title={t('contentStudio.connector.banner.stopHint')}
                    onClick={() => void stopConnectorAccess()}
                  >
                    <CircleStop aria-hidden />
                    {t('contentStudio.connector.banner.stop')}
                  </Button>
                ) : null}
                {stopState === 'stopped' ? (
                  <Button variant="outline" size="sm" onClick={() => useConnectorActivity.getState().resume()}>
                    {t('contentStudio.connector.banner.resume')}
                  </Button>
                ) : null}
              </div>
            </div>
            {offerConnect ? <ConnectSteps address={status.data?.address ?? ''} compact /> : null}
            <div className="border-t border-edge pt-3">
              <Link href={localized('/account?tab=privacy')} className="text-primary underline decoration-primary/40 underline-offset-2">
                {t('contentStudio.connector.manage')}
              </Link>
            </div>
          </>
        ) : (
          <ConnectSteps address={status.data?.address ?? ''} />
        )}
      </PopoverContent>
    </Popover>
  );
}

function BetaTag({ label }: { label: string }) {
  return (
    <span className="ml-1.5 rounded-sm border border-premium/40 px-1 text-[10px] font-medium leading-4 text-premium">{label}</span>
  );
}

/** Decision 7: the address to paste into the AI app and the steps in Claude and ChatGPT. */
function ConnectSteps({ address, compact = false }: { address: string; compact?: boolean }) {
  const { t } = useLocalization('interface');
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2_000);
    return () => clearTimeout(id);
  }, [copied]);
  const K = 'contentStudio.connector.connect';

  return (
    <div className={cn('space-y-3', compact && 'border-t border-edge pt-3')} data-testid="connector-connect">
      <div className="space-y-1">
        <p className="flex items-center gap-2 font-semibold text-card-foreground">
          {t(`${K}.title`)}
          <BetaTag label={t(`${K}.beta`)} />
        </p>
        {compact ? null : <p className="text-muted-foreground">{t(`${K}.body`)}</p>}
      </div>
      {address ? (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground" id="connector-address-label">
            {t(`${K}.addressLabel`)}
          </p>
          <div className="flex items-center gap-2">
            <code
              className="min-w-0 flex-1 truncate rounded-md border border-edge bg-surface-2 px-2 py-1.5 font-mono text-xs text-foreground"
              aria-labelledby="connector-address-label"
              title={address}
            >
              {address}
            </code>
            <Button
              variant="outline"
              size="sm"
              aria-label={copied ? t(`${K}.copied`) : t(`${K}.copy`)}
              onClick={() => void copyText(address).then((ok) => setCopied(ok))}
            >
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? t(`${K}.copied`) : t(`${K}.copy`)}
            </Button>
          </div>
        </div>
      ) : null}
      <ol className="list-decimal space-y-1.5 ps-5 text-muted-foreground marker:text-muted-foreground">
        <li>{t(`${K}.stepCopy`)}</li>
        <li>
          {t(`${K}.stepAdd`)}
          <ul className="mt-1 list-disc space-y-1 ps-4">
            <li>{t(`${K}.stepClaude`)}</li>
            <li>{t(`${K}.stepChatgpt`)}</li>
          </ul>
        </li>
        <li>{t(`${K}.stepSignIn`)}</li>
        <li>{t(`${K}.stepOpen`)}</li>
      </ol>
      {compact ? null : <p className="text-xs text-muted-foreground">{t(`${K}.limits`)}</p>}
    </div>
  );
}
