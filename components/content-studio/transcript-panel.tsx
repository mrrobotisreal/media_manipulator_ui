'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { AlertTriangle, Captions, Scissors, Search, TextQuote, Wind, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { useLocalization } from '@/i18n/useLocalization';
import { analytics, EVENTS } from '@/lib/analytics';
import { countBucket, cutSecondsBucket, silenceThresholdBucket, transcriptWordsBucket } from '@/lib/analytics/buckets';
import { useStudioStore } from '@/lib/studioStore';
import { captionGenerateBridge } from '@/lib/studio/editorBridges';
import {
  findPauses,
  pauseLength,
  silenceCut,
  SILENCE_KEEP_SECONDS,
  SILENCE_THRESHOLD_DEFAULT,
  SILENCE_THRESHOLD_MAX,
  SILENCE_THRESHOLD_MIN,
  SILENCE_THRESHOLD_STEP,
} from '@/lib/studio/pauses';
import { editSummary, studioHost } from '@/lib/studio/telemetry';
import { transcriptIsFresh } from '@/lib/studio/transcriptFingerprint';
import {
  buildTranscript,
  clock,
  cutForSelection,
  searchTranscript,
  secondsText,
  wordAt,
  type TranscriptToken,
} from '@/lib/studio/transcriptTokens';
import { cn } from '@/lib/utils';

/**
 * MM198 edit by text: the transcript panel (decisions 2–7). Words of the word-timed captions
 * flow as text, one paragraph per cue; a click moves the playhead, the spoken word is lit during
 * playback, Shift+click extends a selection, Delete or Backspace cuts it out of every track
 * (rippleDeleteRanges, one undo step). Pauses show as chips and cut like words. "Remove silences"
 * lists every pause over a threshold, each untickable, and applies them as one undo step.
 * The panel reads and cuts; correcting text stays on the caption lane.
 */

type Selection = { anchor: number; focus: number } | null;
const EMPTY: ReadonlySet<number> = new Set();

const cutToast = (t: (k: string, v?: Record<string, unknown>) => string, seconds: number) =>
  toast.success(t('contentStudio.transcript.cutDone', { seconds: secondsText(seconds) }), { id: 'darkroom-transcript-cut' });

export const TranscriptPanel: React.FC = () => {
  const { t } = useLocalization('interface');
  const project = useStudioStore((s) => s.project);
  const assets = useStudioStore((s) => s.assets);
  const setOpen = useStudioStore((s) => s.setTranscriptPanelOpen);
  const [query, setQuery] = React.useState('');
  // Selection indexes into one transcript's tokens: a new transcript (a cut, fresh captions)
  // drops it, so it is stored with the token list it belongs to.
  const [picked, setPicked] = React.useState<{ tokens: unknown; sel: Selection }>({ tokens: null, sel: null });
  const [silencesOpen, setSilencesOpen] = React.useState(false);

  const captions = project?.captions;
  const transcript = React.useMemo(() => buildTranscript(captions ?? []), [captions]);
  const fresh = React.useMemo(
    () => (project ? transcriptIsFresh(project.transcriptFingerprint, project.tracks, (id) => assets[id]?.asset.mediaKind) : true),
    [project, assets],
  );
  const matches = React.useMemo(() => new Set(searchTranscript(transcript.tokens, query)), [transcript.tokens, query]);
  const selection = picked.tokens === transcript.tokens ? picked.sel : null;
  const setSelection = React.useCallback((sel: Selection) => setPicked({ tokens: transcript.tokens, sel }), [transcript.tokens]);

  if (!project) return null;
  const hasWords = transcript.wordCount > 0;
  const canCut = hasWords && fresh;

  const cutSelection = () => {
    if (!selection || !canCut) return;
    const cut = cutForSelection(transcript.tokens, selection.anchor, selection.focus);
    if (!cut) return;
    const res = useStudioStore.getState().rippleDeleteRanges([cut.range]);
    if (!res.ok) return; // a locked track raised the lock notice; an empty range changes nothing
    setSelection(null);
    editSummary.increment('uiInvocations');
    analytics.track(
      EVENTS.STUDIO_TRANSCRIPT_CUT,
      { source: 'ui', kind: cut.kind, wordsBucket: transcriptWordsBucket(res.removedWords), secondsBucket: cutSecondsBucket(res.removedSeconds), host: studioHost() },
      { feature: 'studio' },
    );
    cutToast(t, res.removedSeconds);
  };

  return (
    <section
      aria-label={t('contentStudio.transcript.title')}
      className="border-b border-border bg-surface-0/30 px-3 py-2 animate-in fade-in slide-in-from-top-1 duration-200"
      data-testid="transcript-panel"
    >
      <header className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <TextQuote className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
          {t('contentStudio.transcript.title')}
        </h2>
        {hasWords && (
          <span className="text-[11px] text-muted-foreground">{t('contentStudio.transcript.wordCount', { count: transcript.wordCount })}</span>
        )}
        <div className="flex w-full items-center gap-1.5 sm:ml-auto sm:w-auto">
          {hasWords && (
            <label className="relative flex min-w-0 flex-1 items-center sm:flex-none">
              <span className="sr-only">{t('contentStudio.transcript.search')}</span>
              <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('contentStudio.transcript.search')}
                className="h-7 w-full min-w-0 rounded-md border border-input bg-transparent pl-7 pr-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-44"
              />
              {query && (
                <span className="ml-1.5 shrink-0 text-[11px] tabular-nums text-muted-foreground" aria-live="polite">
                  {t('contentStudio.transcript.matches', { count: matches.size })}
                </span>
              )}
            </label>
          )}
          {canCut && (
            <Button size="sm" variant="ghost" className="h-7 shrink-0" onClick={() => setSilencesOpen((v) => !v)} aria-expanded={silencesOpen}>
              <Wind className="mr-1 h-3.5 w-3.5" />
              {t('contentStudio.transcript.removeSilences')}
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => setOpen(false)} aria-label={t('contentStudio.transcript.close')}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>

      {!hasWords ? (
        <NoWords hasCues={transcript.blocks.length > 0} />
      ) : (
        <>
          {!fresh && <StaleNotice />}
          {canCut && silencesOpen && <RemoveSilences onDone={() => setSilencesOpen(false)} />}
          <TranscriptText
            transcript={transcript}
            selection={selection}
            setSelection={setSelection}
            matches={matches}
            canCut={canCut}
            onCut={cutSelection}
          />
          {canCut && (
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {selection ? t('contentStudio.transcript.hintSelected') : t('contentStudio.transcript.hint')}
            </p>
          )}
        </>
      )}
    </section>
  );
};

/** Decision 6: no word timings yet. */
const NoWords: React.FC<{ hasCues: boolean }> = ({ hasCues }) => {
  const { t } = useLocalization('interface');
  return (
    <div className="flex flex-wrap items-center gap-3 py-1" role="status">
      <p className="max-w-prose text-xs text-muted-foreground">
        {hasCues ? t('contentStudio.transcript.noWordTimings') : t('contentStudio.transcript.noCaptions')}
      </p>
      <Button size="sm" variant="secondary" className="h-7" onClick={() => captionGenerateBridge.request(null)}>
        <Captions className="mr-1 h-3.5 w-3.5" />
        {t('contentStudio.transcript.generate')}
      </Button>
    </div>
  );
};

/** Decision 7: the timing changed outside the panel. */
const StaleNotice: React.FC = () => {
  const { t } = useLocalization('interface');
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-edge bg-surface-2 px-2.5 py-1.5" role="status" data-testid="transcript-stale">
      <p className="flex min-w-0 flex-1 items-start gap-2 text-xs text-foreground">
        <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0 text-premium" aria-hidden />
        {t('contentStudio.transcript.stale')}
      </p>
      <Button size="sm" variant="secondary" className="ml-auto h-7" onClick={() => captionGenerateBridge.request(null)}>
        <Captions className="mr-1 h-3.5 w-3.5" />
        {t('contentStudio.transcript.generateAgain')}
      </Button>
    </div>
  );
};

interface TextProps {
  transcript: ReturnType<typeof buildTranscript>;
  selection: Selection;
  setSelection: (s: Selection) => void;
  matches: Set<number>;
  canCut: boolean;
  onCut: () => void;
}

const TranscriptText: React.FC<TextProps> = ({ transcript, selection, setSelection, matches, canCut, onCut }) => {
  const { t } = useLocalization('interface');
  const playhead = useStudioStore((s) => s.playhead);
  const setPlayhead = useStudioStore((s) => s.setPlayhead);
  const current = wordAt(transcript.words, playhead);
  const indexOf = React.useMemo(() => new Map(transcript.tokens.map((tk, i) => [tk.key, i])), [transcript.tokens]);
  const lo = selection ? Math.min(selection.anchor, selection.focus) : -1;
  const hi = selection ? Math.max(selection.anchor, selection.focus) : -1;

  // Keep the spoken word in view while playing (only when the panel scrolls).
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!current || !scroller.current) return;
    const el = scroller.current.querySelector<HTMLElement>(`[data-key="${current}"]`);
    if (!el) return;
    const box = scroller.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.top < box.top || r.bottom > box.bottom) el.scrollIntoView({ block: 'nearest' });
  }, [current]);

  const onToken = (tk: TranscriptToken, i: number, e: React.MouseEvent) => {
    if (e.shiftKey && selection) setSelection({ anchor: selection.anchor, focus: i });
    else setSelection({ anchor: i, focus: i });
    setPlayhead(tk.start);
    editSummary.increment('uiInvocations');
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && selection) {
      setSelection(null);
      e.stopPropagation();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selection) {
      // The panel owns Delete while it has a selection (not the timeline's ripple delete).
      e.preventDefault();
      e.stopPropagation();
      if (canCut) onCut();
      return;
    }
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && selection) {
      e.preventDefault();
      e.stopPropagation();
      const n = transcript.tokens.length;
      const next = Math.max(0, Math.min(n - 1, selection.focus + (e.key === 'ArrowLeft' ? -1 : 1)));
      setSelection(e.shiftKey ? { anchor: selection.anchor, focus: next } : { anchor: next, focus: next });
      document.querySelector<HTMLElement>(`[data-key="${transcript.tokens[next].key}"]`)?.focus();
    }
  };

  return (
    <div
      ref={scroller}
      className="max-h-44 overflow-y-auto pr-1"
      onKeyDown={onKeyDown}
      role="group"
      aria-label={t('contentStudio.transcript.textLabel')}
    >
      {transcript.blocks.map((b) => (
        <div key={b.cueId} className="grid grid-cols-[3.25rem_1fr] gap-2 py-0.5">
          <span className="pt-0.5 text-[11px] tabular-nums text-muted-foreground">{clock(b.start)}</span>
          <p className="text-sm leading-6 text-foreground">
            {b.tokens.length === 0 ? (
              <span className="text-muted-foreground" title={t('contentStudio.transcript.noWordTimingsCue')}>
                {b.text}
              </span>
            ) : (
              b.tokens.map((tk) => {
                const i = indexOf.get(tk.key) ?? -1;
                const selected = i >= lo && i <= hi;
                if (tk.kind === 'pause') {
                  return (
                    <button
                      key={tk.key}
                      type="button"
                      data-key={tk.key}
                      onClick={(e) => onToken(tk, i, e)}
                      aria-pressed={selected}
                      className={cn(
                        'mx-0.5 inline-flex h-5 translate-y-[-1px] items-center rounded-full border px-1.5 align-middle text-[10px] font-medium tabular-nums transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        selected ? 'border-destructive/60 bg-destructive/15 text-destructive line-through' : 'border-edge bg-surface-2 text-muted-foreground hover:border-edge-strong hover:text-foreground',
                      )}
                    >
                      {t('contentStudio.transcript.pause', { seconds: secondsText(tk.end - tk.start) })}
                    </button>
                  );
                }
                const spoken = tk.key === current;
                // The space after a selected word stays struck through when the selection goes on.
                const joined = selected && i < hi;
                return (
                  <React.Fragment key={tk.key}>
                    <button
                      type="button"
                      data-key={tk.key}
                      onClick={(e) => onToken(tk, i, e)}
                      aria-pressed={selected}
                      aria-current={spoken ? 'true' : undefined}
                      className={cn(
                        'px-px transition-colors duration-150',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        selected
                          ? 'bg-destructive/15 text-destructive line-through decoration-destructive/70'
                          : spoken
                            ? 'bg-primary/20 text-foreground'
                            : matches.has(i)
                              ? 'bg-premium/25 text-foreground'
                              : 'hover:bg-muted',
                      )}
                    >
                      {tk.text}
                    </button>
                    <span className={cn(joined && 'bg-destructive/15')}> </span>
                  </React.Fragment>
                );
              })
            )}
          </p>
        </div>
      ))}
      {selection && canCut && (
        <div className="sticky bottom-0 mt-1 flex justify-end">
          <Button size="sm" variant="destructive" className="h-7 shadow-sm animate-in fade-in zoom-in-95 duration-150" onClick={onCut}>
            <Scissors className="mr-1 h-3.5 w-3.5" />
            {t('contentStudio.transcript.cut')}
          </Button>
        </div>
      )}
    </div>
  );
};

/** Decision 4: the silences list (shown first because music with no speech also reads as a pause). */
export const RemoveSilences: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useLocalization('interface');
  const captions = useStudioStore((s) => s.project?.captions);
  const setPlayhead = useStudioStore((s) => s.setPlayhead);
  const [threshold, setThreshold] = React.useState(SILENCE_THRESHOLD_DEFAULT);
  const pauses = React.useMemo(() => findPauses(captions ?? [], threshold).filter((p) => silenceCut(p) !== null), [captions, threshold]);
  // Unticked rows index one list; a new threshold or transcript starts with every row ticked.
  const [unticked, setUnticked] = React.useState<{ list: unknown; set: Set<number> }>(() => ({ list: null, set: new Set() }));
  const skipped: ReadonlySet<number> = unticked.list === pauses ? unticked.set : EMPTY;
  const setSkipped = (fn: (prev: ReadonlySet<number>) => Set<number>) => setUnticked({ list: pauses, set: fn(skipped) });
  const chosen = pauses.filter((_, i) => !skipped.has(i));
  const saved = chosen.reduce((n, p) => n + Math.max(0, pauseLength(p) - 2 * SILENCE_KEEP_SECONDS), 0);

  const apply = () => {
    const ranges = chosen.map((p) => silenceCut(p)!);
    if (!ranges.length) return;
    const res = useStudioStore.getState().rippleDeleteRanges(ranges);
    if (!res.ok) return;
    editSummary.increment('uiInvocations');
    analytics.track(
      EVENTS.STUDIO_SILENCES_REMOVED,
      {
        foundBucket: countBucket(pauses.length),
        removedBucket: countBucket(res.ranges.length),
        savedSecondsBucket: cutSecondsBucket(res.removedSeconds),
        thresholdBucket: silenceThresholdBucket(threshold),
        host: studioHost(),
      },
      { feature: 'studio' },
    );
    toast.success(t('contentStudio.transcript.silencesDone', { count: res.ranges.length, seconds: secondsText(res.removedSeconds) }), { id: 'darkroom-transcript-cut' });
    onDone();
  };

  return (
    <div className="mb-2 rounded-md border border-edge bg-surface-2 p-2.5 animate-in fade-in slide-in-from-top-1 duration-200" data-testid="remove-silences">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-2.5 text-xs text-foreground">
          <span id="silence-threshold-label" className="shrink-0">
            {t('contentStudio.transcript.threshold')}
          </span>
          <Slider
            aria-labelledby="silence-threshold-label"
            min={SILENCE_THRESHOLD_MIN}
            max={SILENCE_THRESHOLD_MAX}
            step={SILENCE_THRESHOLD_STEP}
            value={[threshold]}
            onValueChange={(v) => setThreshold(Math.round((v[0] ?? SILENCE_THRESHOLD_DEFAULT) * 10) / 10)}
            className="w-32 sm:w-44"
          />
          <span className="w-10 shrink-0 font-medium tabular-nums text-foreground">{t('contentStudio.transcript.seconds', { seconds: secondsText(threshold) })}</span>
        </div>
        <p className="text-xs font-medium text-foreground sm:ml-auto" aria-live="polite">
          {t('contentStudio.transcript.silencesSummary', { count: chosen.length, seconds: secondsText(saved) })}
        </p>
      </div>
      <p className="mt-1.5 max-w-prose text-[11px] text-muted-foreground">{t('contentStudio.transcript.silencesHelp', { keep: SILENCE_KEEP_SECONDS })}</p>
      {pauses.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{t('contentStudio.transcript.silencesNone', { seconds: secondsText(threshold) })}</p>
      ) : (
        <ul className="mt-2 max-h-32 space-y-0.5 overflow-y-auto" aria-label={t('contentStudio.transcript.silencesList')}>
          {pauses.map((p, i) => {
            const on = !skipped.has(i);
            return (
              <li key={`${p.start}-${p.end}`} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-[var(--primary)]"
                  checked={on}
                  aria-label={t('contentStudio.transcript.silenceAt', { at: clock(p.start), seconds: secondsText(pauseLength(p)) })}
                  onChange={() =>
                    setSkipped((prev) => {
                      const next = new Set<number>(prev);
                      if (next.has(i)) next.delete(i);
                      else next.add(i);
                      return next;
                    })
                  }
                />
                <button type="button" className="flex flex-1 items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-muted" onClick={() => setPlayhead(p.start)}>
                  <span className="tabular-nums text-muted-foreground">{clock(p.start)}</span>
                  <span className={cn('tabular-nums', on ? 'text-foreground' : 'text-muted-foreground line-through')}>
                    {t('contentStudio.transcript.seconds', { seconds: secondsText(pauseLength(p)) })}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-2 flex justify-end gap-1.5">
        <Button size="sm" variant="ghost" className="h-7" onClick={onDone}>
          {t('contentStudio.transcript.cancel')}
        </Button>
        <Button size="sm" className="h-7" disabled={chosen.length === 0} onClick={apply}>
          <Scissors className="mr-1 h-3.5 w-3.5" />
          {t('contentStudio.transcript.silencesApply', { count: chosen.length })}
        </Button>
      </div>
    </div>
  );
};
