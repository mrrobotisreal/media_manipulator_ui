'use client';

import * as React from 'react';
import { useSearchParams } from 'next/navigation';
import { Camera, Circle, HardDrive, Info, Mic, MonitorUp } from 'lucide-react';

import { Segmented } from '@/components/darkroom/segmented';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { useLocalization } from '@/i18n/useLocalization';
import { availableModes } from '@/lib/recorder/capture';
import { dropRecovered, findRecovered, type Recovered } from '@/lib/recorder/journal';
import { fileLabelKey } from '@/lib/recorder/naming';
import { limitMinutes, formatClock } from '@/lib/recorder/limits';
import { recoverRecording } from '@/lib/recorder/session';
import { isRecorderMode, type RecorderMode } from '@/lib/recorder/types';
import { RecorderRefusalHelp } from './recorder-refusal';
import { RecorderResult } from './recorder-result';
import { RecorderStage } from './recorder-stage';
import { browserCanCaptureSystemAudio, browserSessionEnv, useRecorder } from './use-recorder';

const MODE_ICON: Record<RecorderMode, React.ComponentType<{ className?: string }>> = {
  screen: MonitorUp,
  camera: Camera,
  audio: Mic,
};

export interface RecorderPanelProps {
  /** Test seam: the modes this browser offers (default: detected). */
  modes?: RecorderMode[];
  /** Test seam: whether the tab's or system's sound can be recorded (default: detected). */
  systemAudio?: boolean;
}

/**
 * /tools/recorder (MM203): one page, three modes (`?mode=screen|camera|audio`). Everything
 * happens in the browser; the first thing on the panel says so. Permissions are asked for
 * only when Record is pressed.
 */
export default function RecorderPanel({ modes: modesOverride, systemAudio: systemOverride }: RecorderPanelProps) {
  const { t } = useLocalization('interface');
  const params = useSearchParams();
  const modes = React.useMemo<RecorderMode[]>(() => {
    if (modesOverride) return modesOverride;
    if (typeof window === 'undefined') return ['screen', 'camera', 'audio'];
    return availableModes({ mediaDevices: navigator.mediaDevices, MediaRecorder: (window as { MediaRecorder?: unknown }).MediaRecorder });
  }, [modesOverride]);
  const canSystem = systemOverride ?? browserCanCaptureSystemAudio();
  const screenHidden = modes.length > 0 && !modes.includes('screen');

  const asked = params?.get('mode');
  const initial: RecorderMode = isRecorderMode(asked) && modes.includes(asked) ? asked : (modes[0] ?? 'screen');
  const [mode, setModeState] = React.useState<RecorderMode>(initial);
  const [microphone, setMicrophone] = React.useState(true);
  const [systemSound, setSystemSound] = React.useState(true);
  const [recovered, setRecovered] = React.useState<Recovered | null>(null);
  const [recovering, setRecovering] = React.useState(false);

  const fileLabel = React.useCallback((m: RecorderMode) => t(fileLabelKey(m)), [t]);
  const rec = useRecorder({ surface: 'tool_page', fileLabel });
  const busy = rec.phase === 'starting' || rec.phase === 'recording' || rec.phase === 'finishing';

  // A recording left by a page that closed mid-recording (decision 5).
  React.useEffect(() => {
    let live = true;
    void findRecovered().then((r) => {
      if (live) setRecovered(r);
    });
    return () => {
      live = false;
    };
  }, []);

  const setMode = (next: RecorderMode) => {
    setModeState(next);
    rec.reset();
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('mode', next);
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    } catch {
      // The mode still switches; only the address bar keeps the old one.
    }
  };

  const record = () => {
    void rec.start(mode, { microphone: mode === 'audio' ? true : microphone, systemAudio: mode === 'screen' && canSystem && systemSound });
  };

  const keepRecovered = async () => {
    if (!recovered) return;
    setRecovering(true);
    const r = await recoverRecording(recovered.blob, recovered.mode, recovered.approxSec, fileLabel(recovered.mode), recovered.startedAt);
    await dropRecovered();
    setRecovered(null);
    setRecovering(false);
    setModeState(r.mode);
    rec.adopt(r);
  };
  const discardRecovered = async () => {
    await dropRecovered();
    setRecovered(null);
  };

  if (modes.length === 0 || !browserSessionEnvAvailable(modesOverride)) {
    return (
      <div className="my-6 rounded-lg border border-edge bg-surface-1 p-6 text-sm text-muted-foreground" data-testid="recorder-unsupported">
        {t('recorder.help.unsupported')}
      </div>
    );
  }

  const options = modes.map((m) => {
    const Icon = MODE_ICON[m];
    return { value: m, label: t(`recorder.modes.${m}`), icon: <Icon className="size-4" aria-hidden="true" />, disabled: busy };
  });

  return (
    <div className="my-6 space-y-5" data-testid="recorder-panel" data-mode={mode}>
      <p className="flex items-start gap-2 rounded-md border border-data/40 bg-data/10 px-3 py-2 text-sm text-foreground" data-testid="recorder-local-note">
        <HardDrive className="mt-0.5 size-4 shrink-0 text-data" aria-hidden="true" />
        <span>{t('recorder.localNote')}</span>
      </p>

      {recovered && rec.phase === 'idle' && (
        <div className="space-y-2 rounded-lg border border-premium/50 bg-premium/10 p-4" role="status" data-testid="recorder-recovered">
          <p className="text-sm text-foreground">{t('recorder.recovered.body', { time: formatClock(recovered.approxSec * 1000) })}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => void keepRecovered()} disabled={recovering}>
              {t('recorder.recovered.keep')}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void discardRecovered()} disabled={recovering}>
              {t('recorder.recovered.discard')}
            </Button>
          </div>
        </div>
      )}

      <Segmented name="recorder-mode" label={t('recorder.modeLabel')} value={mode} onValueChange={setMode} options={options} />
      {screenHidden && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground" data-testid="recorder-no-screen">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{t('recorder.noScreen')}</span>
        </p>
      )}

      {rec.phase === 'done' && rec.recording ? (
        <RecorderResult recording={rec.recording} onAgain={rec.reset} />
      ) : busy ? (
        <RecorderStage mode={mode} phase={rec.phase} elapsedMs={rec.elapsedMs} stream={rec.stream} onStop={rec.stop} onCancel={rec.cancel} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t(`recorder.modeHint.${mode}`)}</p>
          {mode !== 'audio' && (
            <div className="space-y-3 rounded-lg border border-edge bg-surface-1 p-4">
              <label className="flex items-center justify-between gap-4 text-sm">
                <span className="text-foreground">{t('recorder.options.microphone')}</span>
                <Switch checked={microphone} onCheckedChange={setMicrophone} aria-label={t('recorder.options.microphone')} />
              </label>
              {mode === 'screen' &&
                (canSystem ? (
                  <label className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-foreground">
                      {t('recorder.options.systemSound')}
                      <span className="mt-0.5 block text-xs text-muted-foreground">{t('recorder.options.systemSoundHint')}</span>
                    </span>
                    <Switch checked={systemSound} onCheckedChange={setSystemSound} aria-label={t('recorder.options.systemSound')} />
                  </label>
                ) : (
                  <p className="text-xs text-muted-foreground" data-testid="recorder-no-system-sound">
                    {t('recorder.options.systemSoundUnavailable')}
                  </p>
                ))}
            </div>
          )}
          {rec.refusal && <RecorderRefusalHelp refusal={rec.refusal} onRetry={record} />}
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" onClick={record} data-track={`recorder.record.${mode}`}>
              <Circle className="size-4 fill-current" aria-hidden="true" />
              {t('recorder.record')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('recorder.limit', { minutes: limitMinutes(mode) })}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** With injected modes (tests) the browser check is skipped; otherwise the browser must record at all. */
function browserSessionEnvAvailable(override: RecorderMode[] | undefined): boolean {
  return override ? true : browserSessionEnv() !== null;
}
