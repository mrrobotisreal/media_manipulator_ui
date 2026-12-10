'use client';

import * as React from 'react';

import { levelFromTimeDomain } from '@/lib/studio/voiceover';
import { cn } from '@/lib/utils';

/**
 * A live microphone level for a recording stream: an AnalyserNode written straight into the
 * bar's width each frame (no re-render per frame). Renders nothing for a stream with no sound.
 */
export function LevelMeter({ stream, label, className }: { stream: MediaStream | null; label: string; className?: string }) {
  const barRef = React.useRef<HTMLDivElement>(null);
  const hasAudio = !!stream && stream.getAudioTracks().length > 0;

  React.useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const Ctx = (window as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!Ctx) return;
    let ctx: AudioContext;
    try {
      ctx = new Ctx();
    } catch {
      return;
    }
    let raf = 0;
    try {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(data);
        if (barRef.current) barRef.current.style.width = `${Math.round(levelFromTimeDomain(data) * 100)}%`;
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    } catch {
      // No meter; the recording itself is unaffected.
    }
    return () => {
      cancelAnimationFrame(raf);
      void ctx.close().catch(() => undefined);
    };
  }, [stream]);

  if (!hasAudio) return null;
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-3', className)} role="img" aria-label={label}>
      <div ref={barRef} className="h-full rounded-full bg-data transition-[width] duration-75 ease-out" style={{ width: '0%' }} />
    </div>
  );
}
