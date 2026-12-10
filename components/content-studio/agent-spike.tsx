'use client';

/**
 * MM184: "Connect an AI app (spike)", the Darkroom agent spike's toolbar popover. Operator only,
 * English only (its text lives here, as the Lab's does: no translation keys), never in the CreaTV
 * embed. It renders nothing unless the API answers the spike's status route, so the editor is
 * unchanged against an API without the spike or with `MCP_SPIKE_ENABLED` off (404).
 *
 * While it shows, this tab stays linked to the API so Claude or ChatGPT can read the open project
 * and add a title (`lib/mcpSpike/link.ts`). The connector address is shown once, right after it is
 * made; making a new one revokes the old one.
 */
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Cable, Check, Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/lib/auth/AuthProvider';
import { cn } from '@/lib/utils';
import { fetchMcpSpikeStatus, mintMcpSpikeToken, revokeMcpSpikeToken, type McpSpikeMinted } from '@/lib/mcpSpike/api';
import type { McpSpikeLinkState } from '@/lib/mcpSpike/link';
import { useMcpSpikeLink } from '@/lib/mcpSpike/useMcpSpikeLink';

export const MCP_SPIKE_STATUS_KEY = ['mcp-spike-status'] as const;

function linkText(s: McpSpikeLinkState | null): string {
  switch (s?.kind) {
    case 'linked':
      return 'Linked. An AI app with the address can read this project and add text.';
    case 'retrying':
      return `Connection lost. Retrying in ${Math.round(s.inMs / 1000)} s.`;
    case 'replaced':
      return 'Another tab took over this project. AI apps now edit that tab.';
    case 'off':
      return 'The spike is switched off on the API.';
    case 'error':
      return s.message;
    default:
      return 'Linking this tab…';
  }
}

export function AgentSpikePopover({ projectId, embedded }: { projectId: string; embedded: boolean }) {
  const auth = useAuth();
  const operator = !embedded && auth?.tier === 'operator';
  const qc = useQueryClient();
  const status = useQuery({ queryKey: MCP_SPIKE_STATUS_KEY, queryFn: fetchMcpSpikeStatus, enabled: operator, retry: false, staleTime: 60_000 });
  const on = operator && !!status.data;
  const [epoch, setEpoch] = React.useState(0);
  const link = useMcpSpikeLink(projectId, on, auth?.limits?.captionWordEdit === true, epoch);
  const [minted, setMinted] = React.useState<McpSpikeMinted | null>(null);
  const [copied, setCopied] = React.useState(false);

  const refresh = () => void qc.invalidateQueries({ queryKey: MCP_SPIKE_STATUS_KEY });
  const mint = useMutation({
    mutationFn: mintMcpSpikeToken,
    onSuccess: (m) => {
      setMinted(m);
      setCopied(false);
      refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: revokeMcpSpikeToken,
    onSuccess: () => {
      setMinted(null);
      refresh();
    },
  });

  if (!on || !status.data) return null;
  const { hasToken, tokenCreatedAt } = status.data;
  const linked = link?.kind === 'linked';
  const failed = mint.error ?? revoke.error;

  const copy = async () => {
    if (!minted) return;
    try {
      await navigator.clipboard.writeText(minted.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) return refresh();
        setMinted(null); // shown once: closing the panel forgets it
        setCopied(false);
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" title="Connect an AI app (spike)" data-testid="agent-spike-toggle">
          <Cable className="w-4 h-4 mr-1" />
          AI app
          <span aria-hidden className={cn('ml-1.5 size-1.5 rounded-full', linked ? 'bg-success' : 'bg-muted-foreground/60')} />
          <span className="sr-only">{linked ? '(linked)' : '(not linked)'}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 space-y-4 text-sm">
        <div className="space-y-1">
          <p className="font-semibold text-card-foreground">Connect an AI app (spike)</p>
          <p className="text-muted-foreground">
            Operator only. Claude or ChatGPT can read this project and add a title. Each change is one step you can undo.
          </p>
        </div>

        <div className="space-y-2 border-t border-edge pt-3">
          <p className="font-medium text-card-foreground">This tab</p>
          <p className={cn('text-muted-foreground', link?.kind === 'error' && 'text-destructive')} role="status">
            {linkText(link)}
          </p>
          {link?.kind === 'replaced' ? (
            <Button variant="outline" size="sm" onClick={() => setEpoch((n) => n + 1)}>
              Link this tab instead
            </Button>
          ) : null}
        </div>

        <div className="space-y-2 border-t border-edge pt-3">
          <p className="font-medium text-card-foreground">Connector address</p>
          {minted ? (
            <>
              <div className="flex gap-2">
                <Input readOnly value={minted.url} aria-label="Connector address" onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
                <Button variant="outline" size="sm" onClick={copy} aria-label="Copy the connector address" className="h-9">
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <p className="text-muted-foreground">
                Shown once. In Claude, add it as a custom connector with no sign-in. Anyone who has it can edit the Darkroom project you have open, so revoke it when you are done.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">
              {hasToken
                ? `An address made ${tokenCreatedAt ? new Date(tokenCreatedAt).toLocaleString() : 'earlier'} is active. It is not shown again. A new address replaces it.`
                : 'No address yet. Make one, then paste it into the AI app.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => mint.mutate()} disabled={mint.isPending}>
              {hasToken ? 'Make a new address' : 'Make an address'}
            </Button>
            {hasToken ? (
              <Button variant="outline" size="sm" onClick={() => revoke.mutate()} disabled={revoke.isPending}>
                Revoke the address
              </Button>
            ) : null}
          </div>
          {failed ? <p className="text-destructive">{failed.message}</p> : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
