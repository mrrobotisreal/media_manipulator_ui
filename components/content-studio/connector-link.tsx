'use client';

/**
 * MM208 (replaces the MM184 spike's popover): Darkroom's "AI app" control. When this account has
 * an AI app connected (Account → Privacy & data → Connected apps), the open project's tab links to
 * the API so the app's tool calls reach it (`lib/connector/link.ts`); this shows whether the tab is
 * linked and lets another tab take over. Never in the CreaTV embed.
 *
 * It renders nothing, and links nothing, unless the API answers the connector's status route with
 * at least one connected app. While `MCP_PUBLIC` is false that route is the router's 404 for
 * everyone but an operator, so the editor is unchanged for every other user.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cable } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { useAuth } from '@/lib/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { fetchConnectorStatus } from '@/lib/connector/api';
import type { ConnectorLinkState } from '@/lib/connector/link';
import { useConnectorLink } from '@/lib/connector/useConnectorLink';

export const CONNECTOR_STATUS_KEY = ['connector-status'] as const;

export function ConnectorLinkControl({ projectId, embedded }: { projectId: string; embedded: boolean }) {
  const { t } = useLocalization('interface');
  const localized = useLocalizedHref();
  const auth = useAuth();
  const signedIn = !embedded && !!auth?.user;
  const qc = useQueryClient();
  const status = useQuery({ queryKey: CONNECTOR_STATUS_KEY, queryFn: fetchConnectorStatus, enabled: signedIn, retry: false, staleTime: 60_000 });
  const on = signedIn && (status.data?.connectedApps ?? 0) > 0;
  const [epoch, setEpoch] = React.useState(0);
  const link = useConnectorLink(projectId, on, auth?.limits?.captionWordEdit === true, epoch);

  if (!on) return null;
  const linked = link?.kind === 'linked';

  const text = (s: ConnectorLinkState | null): string => {
    switch (s?.kind) {
      case 'linked':
        return t('contentStudio.connector.linked');
      case 'retrying':
        return t('contentStudio.connector.retrying', { seconds: Math.round(s.inMs / 1000) });
      case 'replaced':
        return t('contentStudio.connector.replaced');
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
          {t('contentStudio.connector.button')}
          <span aria-hidden className={cn('ml-1.5 size-1.5 rounded-full', linked ? 'bg-success' : 'bg-muted-foreground/60')} />
          <span className="sr-only">({linked ? t('contentStudio.connector.statusLinked') : t('contentStudio.connector.statusNotLinked')})</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-3 text-sm">
        <div className="space-y-1">
          <p className="font-semibold text-card-foreground">{t('contentStudio.connector.title')}</p>
          <p className="text-muted-foreground">{t('contentStudio.connector.body')}</p>
        </div>
        <div className="space-y-2 border-t border-edge pt-3">
          <p className={cn('text-muted-foreground', link?.kind === 'error' && 'text-destructive')} role="status">
            {text(link)}
          </p>
          {link?.kind === 'replaced' ? (
            <Button variant="outline" size="sm" onClick={() => setEpoch((n) => n + 1)}>
              {t('contentStudio.connector.linkThisTab')}
            </Button>
          ) : null}
        </div>
        <div className="border-t border-edge pt-3">
          <Link href={localized('/account?tab=privacy')} className="text-primary underline decoration-primary/40 underline-offset-2">
            {t('contentStudio.connector.manage')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
