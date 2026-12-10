'use client';

/**
 * MM209 decision 3: while a connected AI app holds this tab's link, Darkroom says so. The strip
 * names the app, lists what it did this session, shows a plan it proposed (`propose_plan`), offers
 * "Undo its last change" while that change is still the latest step, and "Stop", which ends AI app
 * access to this tab at once (`lib/connector/stop.ts`). After Stop it offers to let apps work here
 * again. It reads only the session store (`lib/connector/activity.ts`), so it renders nothing in
 * the CreaTV embed, signed out, or while the connector is off for this account.
 *
 * Motion (the live dot, the strip arriving) runs whatever "Reduce motion" says (Mitch,
 * 2026-11-28): the root carries `.mm-motion-always`.
 */
import * as React from 'react';
import { ChevronDown, CircleStop, Loader2, OctagonX, Undo2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { useConnectorActivity, undoableAppEdit, type ConnectorActivityEntry } from '@/lib/connector/activity';
import { stopConnectorAccess } from '@/lib/connector/stop';
import { editSummary } from '@/lib/studio/telemetry';
import { useStudioStore } from '@/lib/studioStore';
import { cn } from '@/lib/utils';
import { connectorAppName, connectorToolName } from './connector-names';

type T = (key: string, opts?: Record<string, unknown>) => string;
const K = 'contentStudio.connector.banner';

export function ConnectorBanner({ projectId }: { projectId: string }) {
  const { t, formatTime } = useLocalization('interface');
  const tt = t as unknown as T;
  const app = useConnectorActivity((s) => s.app);
  const entries = useConnectorActivity((s) => s.entries);
  const plan = useConnectorActivity((s) => s.plan);
  const stopState = useConnectorActivity((s) => s.stopState);
  const link = useConnectorActivity((s) => s.link);
  const linkId = useConnectorActivity((s) => s.linkId);
  const project = useStudioStore((s) => s.project);
  const [open, setOpen] = React.useState(false);

  // What an app did belongs to the project it did it on.
  React.useEffect(() => {
    useConnectorActivity.getState().resetSession();
    return () => useConnectorActivity.getState().resetSession();
  }, [projectId]);

  // The strip appears once the app has done something here (the toolbar's AI app control covers a
  // link nobody is using yet, and has Stop too), and stays while the link is held or reconnecting.
  const held = linkId !== null && (link?.kind === 'linked' || link?.kind === 'retrying' || link?.kind === 'connecting');
  if (stopState === 'none' && !(held && (entries.length > 0 || plan))) return null;

  const name = connectorAppName(tt, app);
  const undoable = undoableAppEdit(entries, project);
  const undoStep = undoable ? undoable.label || connectorToolName(tt, undoable.tool) : '';
  const latest = entries[entries.length - 1];

  if (stopState !== 'none') {
    return (
      <section
        aria-label={t(`${K}.region`)}
        data-testid="connector-banner"
        className="mm-motion-always animate-in fade-in-0 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-edge bg-surface-1 px-4 py-2.5 shadow-[inset_0_1px_0_var(--edge-highlight)]"
      >
        <p className="flex min-w-0 flex-1 basis-64 items-center gap-2 text-sm text-muted-foreground" role="status">
          {stopState === 'stopping' ? <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden /> : <OctagonX className="size-4 shrink-0" aria-hidden />}
          {stopState === 'stopping' ? t(`${K}.stopping`) : t(`${K}.stopped`)}
        </p>
        {stopState === 'stopped' ? (
          <Button variant="outline" size="sm" onClick={() => useConnectorActivity.getState().resume()}>
            {t(`${K}.resume`)}
          </Button>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-label={t(`${K}.region`)}
      data-testid="connector-banner"
      className="mm-motion-always animate-in fade-in-0 slide-in-from-top-1 rounded-lg border border-edge border-s-2 border-s-data bg-surface-1 shadow-[inset_0_1px_0_var(--edge-highlight)]"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 basis-64 items-center gap-2.5">
          {/* The dot pulses twice each time a call lands (keyed on the newest call), then rests. */}
          <span className="relative flex size-2 shrink-0" aria-hidden>
            {latest && link?.kind === 'linked' ? (
              <span key={latest.id} className="absolute inline-flex size-full animate-ping rounded-full bg-data opacity-70 [animation-iteration-count:2]" />
            ) : null}
            <span className={cn('relative inline-flex size-2 rounded-full', link?.kind === 'linked' ? 'bg-data' : 'bg-muted-foreground/60')} />
          </span>
          <p className="truncate text-sm text-foreground">
            {link?.kind !== 'linked' ? t(`${K}.reconnecting`) : app && app !== 'other' ? t(`${K}.active`, { app: name }) : t(`${K}.activeUnnamed`)}
          </p>
          {entries.length ? (
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1 rounded-sm text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              aria-expanded={open}
              aria-controls="connector-activity"
              onClick={() => setOpen((v) => !v)}
            >
              {t(`${K}.showActivity`, { n: entries.length })}
              <ChevronDown className={cn('size-3.5 transition-transform duration-[var(--dur-base)]', open && 'rotate-180')} aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!undoable}
            title={undoable ? t('contentStudio.editor.undoNamed', { step: undoStep }) : t(`${K}.undoNone`)}
            onClick={() => {
              editSummary.increment('undoCount');
              editSummary.increment('uiInvocations');
              useStudioStore.getState().undo();
            }}
          >
            <Undo2 aria-hidden />
            {t(`${K}.undo`)}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
            title={t(`${K}.stopHint`)}
            onClick={() => void stopConnectorAccess()}
          >
            <CircleStop aria-hidden />
            {t(`${K}.stop`)}
          </Button>
        </div>
      </div>

      {plan ? (
        <div className="border-t border-edge px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-sm font-medium text-foreground">{plan.title || t(`${K}.planDefault`)}</p>
            <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-label={t(`${K}.planDismiss`)} title={t(`${K}.planDismiss`)} onClick={() => useConnectorActivity.getState().dismissPlan()}>
              <X aria-hidden />
            </Button>
          </div>
          <ol className="mt-2 list-decimal space-y-1 ps-5 text-sm text-foreground marker:text-muted-foreground">
            {plan.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {open && entries.length ? (
        <ol id="connector-activity" className="max-h-56 overflow-y-auto border-t border-edge px-4 py-2" aria-label={t(`${K}.activityLabel`)}>
          {[...entries].reverse().map((e) => (
            <ActivityRow key={e.id} entry={e} t={tt} time={formatTime(e.at, { hour: '2-digit', minute: '2-digit', second: '2-digit' })} />
          ))}
        </ol>
      ) : null}

      {/* Screen readers hear each call as it lands. */}
      <p className="sr-only" aria-live="polite">
        {latest ? `${name}: ${latest.label || connectorToolName(tt, latest.tool)}` : ''}
      </p>
    </section>
  );
}

function ActivityRow({ entry, t, time }: { entry: ConnectorActivityEntry; t: T; time: string }) {
  return (
    <li className="flex items-baseline gap-3 py-1 text-sm">
      <time className="num shrink-0 text-xs text-muted-foreground" dateTime={new Date(entry.at).toISOString()}>
        {time}
      </time>
      <span className={cn('shrink-0', entry.outcome === 'ok' ? 'text-foreground' : 'text-muted-foreground line-through decoration-muted-foreground/60')}>
        {connectorToolName(t, entry.tool)}
      </span>
      {entry.label ? <span className="min-w-0 truncate text-muted-foreground">{entry.label}</span> : null}
      {entry.outcome !== 'ok' ? (
        <span className="ms-auto shrink-0 text-xs text-destructive">{t(`${K}.${entry.outcome === 'refused' ? 'refused' : 'failed'}`)}</span>
      ) : null}
    </li>
  );
}
