'use client';

import * as React from 'react';
import { Camera, Mic, MonitorUp, Video } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useLocalization } from '@/i18n/useLocalization';
import { analytics, EVENTS, fileSizeBucket } from '@/lib/analytics';
import { completedProps, recorderToolSlug, startedProps } from '@/lib/recorder/analytics';
import { canCaptureScreen } from '@/lib/recorder/capture';
import { usePendingStudioRecording } from '@/lib/recorder/pendingStudioRecording';
import type { Recording } from '@/lib/recorder/types';
import { studioHost } from '@/lib/studio/telemetry';
import { useUploadStudioAsset } from '@/lib/useStudioAsset';
import { useStudioStore } from '@/lib/studioStore';
import { withToolShards } from '@/lib/i18n/ensureShard';
import VoiceoverRecorder, { type VoiceoverTakeInfo } from './voiceover-recorder';

// The screen/camera recorder loads on first use, with the panel strings it needs.
const RecordDialog = React.lazy(() => withToolShards(() => import('./record-dialog')));

const DARKROOM = { tool_slug: recorderToolSlug('darkroom'), feature: 'studio' } as const;

/**
 * MM203 decision 7: the media bin's microphone button is now "Record", with the same three
 * sources as /tools/recorder. Microphone keeps the voiceover behaviour (the take is placed at
 * the playhead); Screen and Camera record in a dialog and the file goes into the bin through
 * the normal asset upload. A recording sent here from /tools/recorder waits in
 * `usePendingStudioRecording` and is uploaded into the first project the visitor opens.
 */
export default function RecordMenu({ projectId }: { projectId: string }) {
  const { t } = useLocalization('interface');
  const { upload } = useUploadStudioAsset(projectId);
  const [dialog, setDialog] = React.useState<'screen' | 'camera' | null>(null);
  const [dialogMounted, setDialogMounted] = React.useState(false);
  const screenAvailable = typeof navigator !== 'undefined' && canCaptureScreen({ mediaDevices: navigator.mediaDevices });

  const addToBin = React.useCallback(
    (file: File) => {
      analytics.track(
        EVENTS.STUDIO_MEDIA_IMPORTED,
        { kind: file.type.startsWith('audio/') ? 'audio' : 'video', sizeBucket: fileSizeBucket(file.size), batchBucket: '1', host: studioHost() },
        { feature: 'studio' },
      );
      upload(file);
    },
    [upload],
  );

  // A recording handed over from /tools/recorder ("Edit in Darkroom").
  const pending = usePendingStudioRecording((s) => s.file);
  // After the bin is seeded, so the asset list load cannot replace the new entry.
  const assetsLoaded = useStudioStore((s) => s.assetsLoaded);
  React.useEffect(() => {
    if (!pending || !assetsLoaded) return;
    const file = usePendingStudioRecording.getState().take();
    if (file) addToBin(file);
  }, [pending, assetsLoaded, addToBin]);

  // recorder_completed (surface darkroom) is the count; edit_summary has no counter for it.
  const onRecorded = (r: Recording) => addToBin(r.file);

  const onVoiceoverTake = (info: VoiceoverTakeInfo) => {
    analytics.track(
      EVENTS.RECORDER_COMPLETED,
      completedProps({ file: info.file, mode: 'audio', container: info.container, durationSec: info.durationSec, finalize: info.finalize, stoppedBy: 'user', audio: 'mic' }, 'darkroom'),
      DARKROOM,
    );
  };

  const open = (mode: 'screen' | 'camera') => {
    setDialogMounted(true);
    setDialog(mode);
  };

  return (
    <>
      <VoiceoverRecorder
        projectId={projectId}
        onTakeStarted={() => analytics.track(EVENTS.RECORDER_STARTED, startedProps('audio', 'darkroom', 'mic'), DARKROOM)}
        onTake={onVoiceoverTake}
        renderIdle={(startMic) => (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 px-2"
                title={t('contentStudio.mediaBin.record')}
                aria-label={t('contentStudio.mediaBin.record')}
                data-testid="record-menu"
              >
                <Video className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {screenAvailable && (
                <DropdownMenuItem onSelect={() => open('screen')}>
                  <MonitorUp className="w-4 h-4" />
                  {t('contentStudio.mediaBin.recordScreen')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => open('camera')}>
                <Camera className="w-4 h-4" />
                {t('contentStudio.mediaBin.recordCamera')}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={startMic}>
                <Mic className="w-4 h-4" />
                {t('contentStudio.mediaBin.recordMicrophone')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      />
      {dialogMounted && (
        <React.Suspense fallback={null}>
          <RecordDialog
            mode={dialog ?? 'camera'}
            open={dialog !== null}
            onOpenChange={(o) => {
              if (!o) setDialog(null);
            }}
            onRecorded={onRecorded}
          />
        </React.Suspense>
      )}
    </>
  );
}
