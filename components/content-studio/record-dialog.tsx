'use client';

import * as React from 'react';
import { Circle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useLocalization } from '@/i18n/useLocalization';
import { RecorderOptions } from '@/components/recorder/recorder-options';
import { RecorderRefusalHelp } from '@/components/recorder/recorder-refusal';
import { RecorderStage } from '@/components/recorder/recorder-stage';
import { browserCanCaptureSystemAudio, useRecorder } from '@/components/recorder/use-recorder';
import { limitMinutes } from '@/lib/recorder/limits';
import { fileLabelKey } from '@/lib/recorder/naming';
import type { Recording } from '@/lib/recorder/types';

export interface RecordDialogProps {
  mode: 'screen' | 'camera';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The finished recording; the media bin uploads it as an asset. */
  onRecorded: (recording: Recording) => void;
}

/**
 * Darkroom's screen and camera recorder (MM203 decision 7), opened from the media bin's
 * Record menu. The same recorder as /tools/recorder; when it stops, the file goes into this
 * project's media through the normal asset upload. Permissions are asked on Record.
 */
export default function RecordDialog({ mode, open, onOpenChange, onRecorded }: RecordDialogProps) {
  const { t } = useLocalization('interface');
  const [microphone, setMicrophone] = React.useState(true);
  const [systemSound, setSystemSound] = React.useState(true);
  const canSystem = browserCanCaptureSystemAudio();
  const fileLabel = React.useCallback((m: 'screen' | 'camera' | 'audio') => t(fileLabelKey(m)), [t]);
  const rec = useRecorder({
    surface: 'darkroom',
    fileLabel,
    onRecorded: (r) => {
      onRecorded(r);
      onOpenChange(false);
    },
  });
  const busy = rec.phase === 'starting' || rec.phase === 'recording' || rec.phase === 'finishing';
  const record = () => void rec.start(mode, { microphone, systemAudio: mode === 'screen' && canSystem && systemSound });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && rec.phase === 'finishing') return;
        if (!next) rec.cancel();
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="sm:max-w-xl"
        onInteractOutside={(e) => {
          if (busy) e.preventDefault();
        }}
        data-testid="record-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t(`recorder.darkroom.title.${mode}`)}</DialogTitle>
          <DialogDescription>{t('recorder.darkroom.description')}</DialogDescription>
        </DialogHeader>
        {busy ? (
          <RecorderStage mode={mode} phase={rec.phase} elapsedMs={rec.elapsedMs} stream={rec.stream} onStop={rec.stop} onCancel={rec.cancel} />
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t(`recorder.modeHint.${mode}`)}</p>
            <RecorderOptions
              mode={mode}
              canSystem={canSystem}
              microphone={microphone}
              onMicrophone={setMicrophone}
              systemSound={systemSound}
              onSystemSound={setSystemSound}
            />
            {rec.refusal && <RecorderRefusalHelp refusal={rec.refusal} onRetry={record} />}
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={record} data-track={`studio.record.${mode}`}>
                <Circle className="size-4 fill-current" aria-hidden="true" />
                {t('recorder.record')}
              </Button>
              <span className="text-xs text-muted-foreground">{t('recorder.limit', { minutes: limitMinutes(mode) })}</span>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
