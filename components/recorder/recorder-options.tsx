'use client';

import { Switch } from '@/components/ui/switch';
import { useLocalization } from '@/i18n/useLocalization';
import type { RecorderMode } from '@/lib/recorder/types';

export interface RecorderOptionsProps {
  mode: RecorderMode;
  /** The browser can record the shared tab's or system's sound (Chromium). */
  canSystem: boolean;
  microphone: boolean;
  onMicrophone: (on: boolean) => void;
  systemSound: boolean;
  onSystemSound: (on: boolean) => void;
}

/** The sound sources for screen and camera recordings (decision 3). Nothing for audio mode. */
export function RecorderOptions({ mode, canSystem, microphone, onMicrophone, systemSound, onSystemSound }: RecorderOptionsProps) {
  const { t } = useLocalization('interface');
  if (mode === 'audio') return null;
  return (
    <div className="space-y-3 rounded-lg border border-edge bg-surface-1 p-4">
      <label className="flex items-center justify-between gap-4 text-sm">
        <span className="text-foreground">{t('recorder.options.microphone')}</span>
        <Switch checked={microphone} onCheckedChange={onMicrophone} aria-label={t('recorder.options.microphone')} />
      </label>
      {mode === 'screen' &&
        (canSystem ? (
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="text-foreground">
              {t('recorder.options.systemSound')}
              <span className="mt-0.5 block text-xs text-muted-foreground">{t('recorder.options.systemSoundHint')}</span>
            </span>
            <Switch checked={systemSound} onCheckedChange={onSystemSound} aria-label={t('recorder.options.systemSound')} />
          </label>
        ) : (
          <p className="text-xs text-muted-foreground" data-testid="recorder-no-system-sound">
            {t('recorder.options.systemSoundUnavailable')}
          </p>
        ))}
    </div>
  );
}
