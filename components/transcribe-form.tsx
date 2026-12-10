'use client';

import { FileText, Captions, Braces, Subtitles } from 'lucide-react';
import { useId, useState } from 'react';
import { useDeepLinkContext } from '@/lib/assistant/toolOptions/useDeepLink';
import { Trans } from 'react-i18next';
import { useSpeakersEnabled } from '@/lib/features/useSpeakersEnabled';
import type { TranscribeFormData, TranscribeOutputFormat } from '@/lib/useTranscribeFile';
import { MAX_SPEAKER_COUNT, MIN_SPEAKER_COUNT } from '@/lib/transcribeSpeakers';
import InfoTooltip from '@/components/info-tooltip';
import { useLocalization } from '@/i18n/useLocalization';
import { ProcessingIndicator } from '@/components/darkroom/processing-indicator';
import { Segmented } from '@/components/darkroom/segmented';

interface TranscribeFormProps {
  mediaKind: 'video' | 'audio';
  isLoading: boolean;
  onSubmit: (data: TranscribeFormData) => void;
  /** Optional preselected output format. Useful for the /tools/srt-generator
   *  page which always wants SRT chosen by default. */
  defaultFormat?: TranscribeOutputFormat;
}

const FORMAT_ICONS: Record<TranscribeOutputFormat, React.ReactNode> = {
  vtt: <Captions className="w-4 h-4" />,
  srt: <Subtitles className="w-4 h-4" />,
  txt: <FileText className="w-4 h-4" />,
  json: <Braces className="w-4 h-4" />,
};

const FORMAT_VALUES: TranscribeOutputFormat[] = ['vtt', 'srt', 'txt', 'json'];

const SPEAKER_COUNTS = Array.from({ length: MAX_SPEAKER_COUNT - MIN_SPEAKER_COUNT + 1 }, (_, i) => MIN_SPEAKER_COUNT + i);

/** A deep link's speaker count, when it is one the form offers (anything else is automatic). */
const linkedSpeakerCount = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= MIN_SPEAKER_COUNT && v <= MAX_SPEAKER_COUNT ? v : undefined;

const TranscribeForm: React.FC<TranscribeFormProps> = ({ mediaKind, isLoading, onSubmit, defaultFormat }) => {
  const { t } = useLocalization(['interface', 'accessibility']);
  const link = useDeepLinkContext();
  const [format, setFormat] = useState<TranscribeOutputFormat>((link?.format as TranscribeOutputFormat | undefined) ?? defaultFormat ?? 'vtt');
  const [language, setLanguage] = useState<string>(typeof link?.language === 'string' ? link.language : '');
  // MM200: "Label speakers" shows only while GET /api/features says the server has it switched on;
  // until then nothing about speakers is sent, whatever a deep link asked for.
  const speakersAvailable = useSpeakersEnabled();
  const [speakers, setSpeakers] = useState<boolean>(link?.speakers === true);
  const [speakerCount, setSpeakerCount] = useState<number | undefined>(linkedSpeakerCount(link?.speakerCount));
  const [wordTimings, setWordTimings] = useState<boolean>(link?.wordTimings === true);
  const ids = useId();

  const mediaKindLabel = t(`interface:transcribeForm.mediaKind.${mediaKind}`);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const labelSpeakers = speakersAvailable && speakers;
    onSubmit({
      mode: 'transcribe',
      format,
      language: language.trim() || undefined,
      ...(labelSpeakers ? { speakers: true, ...(speakerCount ? { speakerCount } : {}) } : {}),
      ...(format === 'json' && wordTimings ? { wordTimings: true } : {}),
    });
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <h3 className="font-semibold text-card-foreground mb-1 flex items-center gap-2">
            {t('interface:transcribeForm.outputFormatTitle')}
            <InfoTooltip
              ariaLabel={t('accessibility:transcribeForm.formatTooltip')}
              width="lg"
              content={
                <div className="space-y-1">
                  <p><Trans i18nKey="interface:transcribeForm.formatTooltip.vtt" components={{ strong: <strong /> }} /></p>
                  <p><Trans i18nKey="interface:transcribeForm.formatTooltip.txt" components={{ strong: <strong /> }} /></p>
                  <p><Trans i18nKey="interface:transcribeForm.formatTooltip.json" components={{ strong: <strong /> }} /></p>
                </div>
              }
            />
          </h3>
          <p className="text-sm text-muted-foreground mb-3">
            {t('interface:transcribeForm.intro', { mediaKind: mediaKindLabel })}
          </p>
          <Segmented
            name="transcribe-format"
            orientation="vertical"
            value={format}
            onValueChange={setFormat}
            label={t('interface:transcribeForm.outputFormatTitle')}
            options={FORMAT_VALUES.map((value) => ({
              value,
              icon: FORMAT_ICONS[value],
              label: t(`interface:transcribeForm.format.${value}.label`),
              description: t(`interface:transcribeForm.format.${value}.description`),
            }))}
          />
        </div>

        <div>
          <label className="text-sm font-medium mb-1 text-card-foreground flex items-center gap-2">
            {t('interface:transcribeForm.languageLabel')}
            <InfoTooltip
              ariaLabel={t('accessibility:transcribeForm.languageTooltip')}
              content={t('interface:transcribeForm.languageTooltip')}
            />
          </label>
          <input
            type="text"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            placeholder={t('interface:transcribeForm.languagePlaceholder')}
            maxLength={10}
            className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
          />
          <p className="text-xs text-muted-foreground mt-1">
            {t('interface:transcribeForm.languageHint')}
          </p>
        </div>

        {(speakersAvailable || format === 'json') && (
          <div className="space-y-3" data-testid="transcribe-extras">
            {speakersAvailable && (
              <div className="space-y-2">
                <label className="flex items-start gap-2 text-sm text-card-foreground">
                  <input
                    type="checkbox"
                    checked={speakers}
                    onChange={(e) => setSpeakers(e.target.checked)}
                    aria-describedby={`${ids}-speakers-hint`}
                    className="mt-0.5 rounded border-input bg-input focus:ring-2 focus:ring-ring"
                  />
                  <span>
                    <span className="font-medium">{t('interface:transcribeForm.speakersLabel')}</span>
                    <span id={`${ids}-speakers-hint`} className="block text-xs text-muted-foreground mt-0.5">
                      {t('interface:transcribeForm.speakersHint')}
                    </span>
                  </span>
                </label>
                {speakers && (
                  <div className="ps-6">
                    <label htmlFor={`${ids}-speaker-count`} className="block text-sm font-medium mb-1 text-card-foreground">
                      {t('interface:transcribeForm.speakerCountLabel')}
                    </label>
                    <select
                      id={`${ids}-speaker-count`}
                      value={speakerCount ?? 'auto'}
                      onChange={(e) => setSpeakerCount(e.target.value === 'auto' ? undefined : Number(e.target.value))}
                      aria-describedby={`${ids}-speaker-count-hint`}
                      className="w-full p-2 border border-input rounded-lg bg-input text-card-foreground focus:ring-2 focus:ring-ring"
                    >
                      <option value="auto">{t('interface:transcribeForm.speakerCountAuto')}</option>
                      {SPEAKER_COUNTS.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <p id={`${ids}-speaker-count-hint`} className="text-xs text-muted-foreground mt-1">
                      {t('interface:transcribeForm.speakerCountHint')}
                    </p>
                  </div>
                )}
              </div>
            )}
            {format === 'json' && (
              <label className="flex items-start gap-2 text-sm text-card-foreground">
                <input
                  type="checkbox"
                  checked={wordTimings}
                  onChange={(e) => setWordTimings(e.target.checked)}
                  aria-describedby={`${ids}-words-hint`}
                  className="mt-0.5 rounded border-input bg-input focus:ring-2 focus:ring-ring"
                />
                <span>
                  <span className="font-medium">{t('interface:transcribeForm.wordTimingsLabel')}</span>
                  <span id={`${ids}-words-hint`} className="block text-xs text-muted-foreground mt-0.5">
                    {t('interface:transcribeForm.wordTimingsHint')}
                    {speakersAvailable && speakers && ` ${t('interface:transcribeForm.wordTimingsSpeakersHint')}`}
                  </span>
                </span>
              </label>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full bg-primary text-primary-foreground py-3 px-6 rounded-lg hover:bg-[var(--accent-primary-hover)] disabled:bg-surface-3 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {isLoading ? (
            <>
              <ProcessingIndicator compact />
              {t('interface:transcribeForm.transcribing')}
            </>
          ) : (
            t('interface:transcribeForm.submit')
          )}
        </button>
      </form>
    </>
  );
};

export default TranscribeForm;
