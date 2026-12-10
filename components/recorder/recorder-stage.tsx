'use client';

import * as React from 'react';
import { Camera, Loader2, Mic, MonitorUp, Square, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { COUNTDOWN_MS, formatClock, inCountdown, limitFor, remainingMs } from '@/lib/recorder/limits';
import type { RecorderMode } from '@/lib/recorder/types';
import { cn } from '@/lib/utils';
import { LevelMeter } from './level-meter';
import type { RecorderPhase } from './use-recorder';

const MODE_ICON: Record<RecorderMode, React.ComponentType<{ className?: string }>> = {
  screen: MonitorUp,
  camera: Camera,
  audio: Mic,
};

/** The live preview, or the idle frame, under the clock. */
function Preview({ mode, stream, live }: { mode: RecorderMode; stream: MediaStream | null; live: boolean }) {
  const ref = React.useRef<HTMLVideoElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) void el.play?.()?.catch?.(() => undefined);
  }, [stream]);
  const Icon = MODE_ICON[mode];
  if (mode !== 'audio' && live && stream) {
    return <video ref={ref} muted playsInline className={cn('size-full object-contain', mode === 'camera' && '-scale-x-100')} aria-hidden="true" />;
  }
  return (
    <div className="grid size-full place-items-center">
      <Icon className={cn('size-12', live ? 'text-primary' : 'text-text-subtle')} aria-hidden="true" />
    </div>
  );
}

export interface RecorderStageProps {
  mode: RecorderMode;
  phase: RecorderPhase;
  elapsedMs: number;
  stream: MediaStream | null;
  onStop: () => void;
  onCancel: () => void;
}

/** The recording frame: preview, clock against the limit, the countdown near the end, Stop. */
export function RecorderStage({ mode, phase, elapsedMs, stream, onStop, onCancel }: RecorderStageProps) {
  const { t } = useLocalization('interface');
  const live = phase === 'recording';
  const counting = live && inCountdown(mode, elapsedMs);
  const left = remainingMs(mode, elapsedMs);
  return (
    <div className="space-y-3">
      <div
        className={cn(
          'relative overflow-hidden rounded-lg border bg-surface-0',
          mode === 'audio' ? 'h-40' : 'aspect-video',
          live ? 'border-primary/70' : 'border-edge',
        )}
      >
        <Preview mode={mode} stream={stream} live={live} />
        {live && (
          <div className="absolute start-3 top-3 flex items-center gap-2 rounded-md bg-surface-0/85 px-2 py-1 text-sm">
            <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
            <span className="font-mono tabular-nums text-foreground" data-testid="recorder-clock">
              {formatClock(elapsedMs)}
            </span>
            <span className="font-mono tabular-nums text-muted-foreground">/ {formatClock(limitFor(mode))}</span>
          </div>
        )}
        {phase === 'finishing' && (
          <div className="absolute inset-0 grid place-items-center bg-surface-0/80">
            <p className="flex items-center gap-2 text-sm text-foreground" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              {t('recorder.finishing')}
            </p>
          </div>
        )}
      </div>

      {live && (
        <>
          <LevelMeter stream={stream} label={t('recorder.level')} />
          {counting && (
            <p role="status" aria-live="polite" className="rounded-md border border-premium/50 bg-premium/10 px-3 py-2 text-sm text-premium" data-testid="recorder-countdown">
              {t('recorder.countdown', { time: formatClock(Math.min(left, COUNTDOWN_MS)) })}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={onStop} data-track="recorder.stop">
              <Square className="size-4 fill-current" aria-hidden="true" />
              {t('recorder.stop')}
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              <X className="size-4" aria-hidden="true" />
              {t('recorder.discard')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
