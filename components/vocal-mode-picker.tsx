'use client';

import { Layers, MicVocal, Music } from 'lucide-react';
import { Segmented } from '@/components/darkroom/segmented';
import { useLocalization } from '@/i18n/useLocalization';
import { STEM_NAMES, offeredStemCounts, type StemCount, type VocalMode } from '@/lib/audio/stems';

const MODE_ICONS: Record<VocalMode, React.ReactNode> = {
  remove: <Music aria-hidden="true" className="size-4 text-muted-foreground" />,
  isolate: <MicVocal aria-hidden="true" className="size-4 text-muted-foreground" />,
  split: <Layers aria-hidden="true" className="size-4 text-muted-foreground" />,
};

export interface VocalModePickerProps {
  mode: VocalMode;
  onModeChange: (mode: VocalMode) => void;
  stems: StemCount;
  onStemsChange: (stems: StemCount) => void;
  /** GET /api/features `stems6`: the server runs the six-source model. */
  sixEnabled: boolean;
}

/**
 * MM201: the vocal remover's three modes. Remove keeps the music, isolate keeps the singer, and
 * split returns every stem of one Demucs run in a ZIP (2, 4, or 6 when the server has it on).
 * The stem count says, in words, what each file holds; drums and bass are estimates and six
 * stems' piano is the weakest (the model's makers call it experimental).
 */
export function VocalModePicker({ mode, onModeChange, stems, onStemsChange, sixEnabled }: VocalModePickerProps) {
  const { t } = useLocalization('interface');
  const counts = offeredStemCounts(sixEnabled);
  const stemList = STEM_NAMES[stems].map((name) => t(`audioForm.vocalModes.stemNames.${name}`)).join(', ');

  return (
    <div className="space-y-3" data-testid="vocal-mode-picker">
      <Segmented<VocalMode>
        name="vocal-mode"
        orientation="vertical"
        value={mode}
        onValueChange={onModeChange}
        label={t('audioForm.vocalModes.label')}
        options={(['remove', 'isolate', 'split'] as const).map((value) => ({
          value,
          icon: MODE_ICONS[value],
          label: t(`audioForm.vocalModes.modes.${value}.label`),
          description: t(`audioForm.vocalModes.modes.${value}.description`),
        }))}
      />
      {mode === 'split' && (
        <div className="space-y-2 border-l-2 border-edge pl-3" data-testid="stem-count">
          <span id="stem-count-label" className="block text-sm font-medium text-card-foreground">
            {t('audioForm.vocalModes.countLabel')}
          </span>
          <Segmented<`${StemCount}`>
            name="stem-count"
            value={`${stems}`}
            onValueChange={(v) => onStemsChange(Number(v) as StemCount)}
            label={t('audioForm.vocalModes.countLabel')}
            className="max-w-xs"
            options={counts.map((n) => ({ value: `${n}` as `${StemCount}`, label: t('audioForm.vocalModes.countOption', { count: n }) }))}
          />
          <p className="text-sm text-card-foreground" data-testid="stem-count-holds">
            {t('audioForm.vocalModes.holds', { count: stems, stems: stemList })}
          </p>
          <p className="text-xs text-muted-foreground">
            {stems === 2 ? t('audioForm.vocalModes.twoNote') : t('audioForm.vocalModes.estimateNote')}
          </p>
          {stems === 6 && (
            <p role="note" className="text-xs text-amber-600 dark:text-amber-400" data-testid="stem-six-note">
              {t('audioForm.vocalModes.sixNote')}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t('audioForm.vocalModes.oneJob')}</p>
        </div>
      )}
    </div>
  );
}

export default VocalModePicker;
