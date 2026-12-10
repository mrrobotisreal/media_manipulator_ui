'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Clapperboard, Download, FileText, Minimize2, RotateCcw, Scissors } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { formatClock } from '@/lib/recorder/limits';
import { handoffHref, putRecorderHandoff, targetSlug, targetsFor, type RecorderTarget } from '@/lib/recorder/handoff';
import type { Recording } from '@/lib/recorder/types';

const TARGET_ICON: Record<RecorderTarget, React.ComponentType<{ className?: string }>> = {
  darkroom: Clapperboard,
  trim: Scissors,
  compress: Minimize2,
  transcribe: FileText,
};

/**
 * After stopping (decision 6): play it back with scrubbing, download it, or send it on. Sending
 * stores the file for that one tool and opens it; the tool uploads it under its usual limits.
 */
export function RecorderResult({ recording, onAgain }: { recording: Recording; onAgain: () => void }) {
  const { t, formatFileSize } = useLocalization('interface');
  const localized = useLocalizedHref();
  const router = useRouter();
  const [url, setUrl] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState<RecorderTarget | null>(null);
  const [sendFailed, setSendFailed] = React.useState(false);
  const audioOnly = recording.mode === 'audio';

  React.useEffect(() => {
    const next = URL.createObjectURL(recording.file);
    // The object URL is created and revoked with the file (StrictMode-safe, unlike a memo).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [recording.file]);

  const send = async (target: RecorderTarget) => {
    const slug = targetSlug(target, audioOnly);
    if (!slug) return;
    setSending(target);
    setSendFailed(false);
    const ok = await putRecorderHandoff(recording.file, slug);
    if (!ok) {
      setSending(null);
      setSendFailed(true);
      return;
    }
    router.push(localized(handoffHref(slug)));
  };

  return (
    <div className="space-y-4" data-testid="recorder-result">
      <div className="overflow-hidden rounded-lg border border-edge bg-surface-0">
        {url &&
          (audioOnly ? (
            <div className="p-4">
              <audio src={url} controls preload="metadata" className="w-full" aria-label={t('recorder.result.player')} />
            </div>
          ) : (
            <video src={url} controls playsInline preload="metadata" className="aspect-video w-full bg-black" aria-label={t('recorder.result.player')} />
          ))}
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <div className="flex min-w-0 gap-2">
          <dt className="text-muted-foreground">{t('recorder.result.file')}</dt>
          <dd className="min-w-0 truncate text-foreground">{recording.file.name}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">{t('recorder.result.length')}</dt>
          <dd className="font-mono tabular-nums text-foreground">{formatClock(recording.durationSec * 1000)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">{t('recorder.result.size')}</dt>
          <dd className="tabular-nums text-foreground">{formatFileSize(recording.file.size)}</dd>
        </div>
      </dl>
      {recording.finalize === 'failed' && <p className="text-sm text-premium">{t('recorder.result.notSeekable')}</p>}

      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={url ?? undefined} download={recording.file.name} data-track="recorder.download">
            <Download className="size-4" aria-hidden="true" />
            {t('recorder.result.download')}
          </a>
        </Button>
        <Button variant="ghost" onClick={onAgain}>
          <RotateCcw className="size-4" aria-hidden="true" />
          {t('recorder.result.again')}
        </Button>
      </div>

      <section aria-labelledby="recorder-send-heading" className="space-y-2 border-t border-edge pt-4">
        <h3 id="recorder-send-heading" className="text-sm font-medium text-foreground">
          {t('recorder.result.sendTitle')}
        </h3>
        <p className="text-sm text-muted-foreground">{t('recorder.result.sendHint')}</p>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {targetsFor(audioOnly).map((target) => {
            const Icon = TARGET_ICON[target];
            return (
              <Button key={target} variant="outline" disabled={sending !== null} onClick={() => void send(target)} data-track={`recorder.send.${target}`}>
                <Icon className="size-4" aria-hidden="true" />
                {t(`recorder.result.send.${target}`)}
              </Button>
            );
          })}
        </div>
        {sendFailed && (
          <p role="alert" className="text-sm text-danger">
            {t('recorder.result.sendFailed')}
          </p>
        )}
      </section>
    </div>
  );
}
