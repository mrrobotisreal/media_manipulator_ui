'use client';

import * as React from 'react';

import { LightningWaveform } from '@/components/voices/lightning-waveform';
import { analyserFor, resumeRadioAudio } from '@/components/voices/radio-audio';
import { cn } from '@/lib/utils';

/**
 * MM158: the "backlit radio" audio player. A dark recessed device (dark in both themes) whose
 * coral controls glow like a car radio's backlight, with a live lightning-bolt waveform in its
 * display window.
 *
 * It wraps a real `<audio>` element without native controls: the caller's `<source>` children,
 * `preload`, `lang` and `onPlay` / `onEnded` handlers stay on that element, and `audioRef`
 * hands the element back (the voice showcase reloads it when the language changes).
 *
 * The Web Audio graph (radio-audio.ts) is built on the first play gesture, once per element.
 * Without Web Audio the audio still plays through the element and the bolt runs a procedural
 * shimmer.
 *
 * Keyboard: Space plays/pauses anywhere in the player; on the seek bar the arrows move 5 s,
 * Page Up/Down 15 s, Home/End jump to the ends. Media controls are not mirrored on RTL pages
 * (time runs left to right), so the player is `dir="ltr"`.
 *
 * Runs regardless of Reduce Motion (Mitch's standing preference): the root is .mm-motion-always.
 */

export interface RadioPlayerCopy {
  /** "Play {{title}}" */
  play: string;
  /** "Pause {{title}}" */
  pause: string;
  /** "Seek {{title}}" */
  seek: string;
  /** "{{current}} of {{total}}", the seek bar's aria-valuetext. */
  position: string;
  /** The lamp's label, lit while playing. */
  onAir: string;
}

export const RADIO_PLAYER_COPY_EN: RadioPlayerCopy = {
  play: 'Play {{title}}',
  pause: 'Pause {{title}}',
  seek: 'Seek {{title}}',
  position: '{{current}} of {{total}}',
  onAir: 'On air',
};

const SEEK_STEP = 5;
const SEEK_PAGE = 15;

export const formatClock = (s: number) => {
  const t = Number.isFinite(s) && s > 0 ? Math.floor(s) : 0;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => values[k] ?? m);

/**
 * Apple's engine (Safari, and every browser on iPhone and iPad, Chrome included) plays Opus in
 * WebM but hands Web Audio silence for it: a MediaElementAudioSourceNode on a WebM element
 * reads all zeros, so the bolt barely twitches. The same clip in AAC (audio/mp4) reads
 * normally. So on that engine only, an audio/mp4 source moves to the front; every other
 * browser keeps the caller's order. Decided after mount (the server cannot know the browser).
 */
export function prefersAacForAnalyser(): boolean {
  // Both signals: WebKit's vendor string (which jsdom also reports) and GestureEvent, which only
  // WebKit defines (Safari on macOS, every iOS browser). Chromium and Firefox have neither.
  return (
    typeof window !== 'undefined' &&
    navigator.vendor === 'Apple Computer, Inc.' &&
    typeof (window as { GestureEvent?: unknown }).GestureEvent === 'function'
  );
}

const isAac = (child: React.ReactNode) =>
  React.isValidElement<{ type?: string }>(child) && typeof child.props.type === 'string' && child.props.type.startsWith('audio/mp4');

const noSubscribe = () => () => {};
const serverNoAac = () => false;

/** The `<source>` children with AAC first when `aacFirst`; otherwise exactly as given. */
export function orderSources(children: React.ReactNode, aacFirst: boolean): React.ReactNode {
  if (!aacFirst) return children;
  const list = React.Children.toArray(children);
  return [...list.filter(isAac), ...list.filter((c) => !isAac(c))];
}

export interface RadioPlayerProps {
  /** The player's accessible name, e.g. "Mr. Wintrow: The Last Exit (English)". */
  label: string;
  copy: RadioPlayerCopy;
  /** Shown as the total until the file's metadata arrives (audio is preload="none"). */
  durationHint?: number;
  lang?: string;
  preload?: 'none' | 'metadata' | 'auto';
  audioRef?: React.Ref<HTMLAudioElement>;
  onPlay?: React.ReactEventHandler<HTMLAudioElement>;
  onEnded?: React.ReactEventHandler<HTMLAudioElement>;
  /**
   * MM170: `data-track` name for the `<audio>`: its play/pause become `ui_interaction`.
   * `trackVia` names a catalog event that already records the play (pause stays new).
   */
  track?: string;
  trackValue?: string;
  trackVia?: string;
  /** The `<source>` elements. */
  children: React.ReactNode;
  className?: string;
}

export function RadioPlayer({
  label,
  copy,
  durationHint = 0,
  lang,
  preload = 'none',
  audioRef,
  onPlay,
  onEnded,
  track,
  trackValue,
  trackVia,
  children,
  className,
}: RadioPlayerProps) {
  const el = React.useRef<HTMLAudioElement | null>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const seekRef = React.useRef<HTMLDivElement>(null);
  const analyser = React.useRef<AnalyserNode | null>(null);
  const [playing, setPlaying] = React.useState(false);
  // Apple's engine only: AAC first (see prefersAacForAnalyser). False on the server and the
  // hydrating render, so the markup matches; set once after mount.
  const aacFirst = React.useSyncExternalStore(noSubscribe, prefersAacForAnalyser, serverNoAac);
  const [current, setCurrent] = React.useState(0);
  const [duration, setDuration] = React.useState(0);

  const total = duration > 0 ? duration : durationHint;

  // The caller's ref sees the same element (the showcase reloads it on a language switch).
  React.useImperativeHandle(audioRef, () => el.current as HTMLAudioElement, []);

  // The fill and thumb follow the playhead every frame without a React render: --p is written
  // straight to the seek bar, from the waveform loop and from the element's own events.
  const syncProgress = React.useCallback(() => {
    const a = el.current;
    const bar = seekRef.current;
    if (!a || !bar) return;
    const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : durationHint;
    bar.style.setProperty('--p', String(d > 0 ? Math.min(1, a.currentTime / d) : 0));
  }, [durationHint]);

  const onFrame = React.useCallback(
    (level: number) => {
      rootRef.current?.style.setProperty('--lvl', level.toFixed(3));
      syncProgress();
    },
    [syncProgress],
  );

  /** Builds the analyser inside a user gesture (a context made outside one starts suspended). */
  const wire = () => {
    const a = el.current;
    if (!a) return;
    if (!analyser.current) analyser.current = analyserFor(a);
    resumeRadioAudio();
  };

  const toggle = () => {
    const a = el.current;
    if (!a) return;
    if (a.paused) {
      // The element chose its source before the AAC reorder; make it choose again (inside this
      // tap, so iOS still counts the play() below as user-initiated), keeping any seek.
      const first = a.querySelector('source');
      if (aacFirst && first && a.currentSrc && a.currentSrc !== first.src) {
        const at = a.currentTime;
        a.load();
        if (at > 0) a.currentTime = at;
      }
      wire();
      const p = a.play();
      if (p && typeof p.catch === 'function') p.catch(() => setPlaying(false));
    } else {
      a.pause();
    }
  };

  const seekTo = (t: number) => {
    const a = el.current;
    if (!a) return;
    const end = total > 0 ? total : Infinity;
    const next = Math.max(0, Math.min(end, t));
    a.currentTime = next;
    setCurrent(next);
    syncProgress();
  };

  const onSeekKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const a = el.current;
    if (!a) return;
    const delta: Record<string, number> = {
      ArrowRight: SEEK_STEP,
      ArrowUp: SEEK_STEP,
      ArrowLeft: -SEEK_STEP,
      ArrowDown: -SEEK_STEP,
      PageUp: SEEK_PAGE,
      PageDown: -SEEK_PAGE,
    };
    if (e.key in delta) seekTo(a.currentTime + delta[e.key]);
    else if (e.key === 'Home') seekTo(0);
    else if (e.key === 'End') seekTo(total);
    else return;
    e.preventDefault();
  };

  const onRootKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // The button already toggles on Space (its click); everything else in the player does too.
    if ((e.key === ' ' || e.key === 'Spacebar') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      toggle();
    }
  };

  const title = { title: label };
  const elapsed = formatClock(current);
  const length = formatClock(total);

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={label}
      dir="ltr"
      data-playing={playing ? '' : undefined}
      onKeyDown={onRootKey}
      className={cn('mm-motion-always mm-radio', className)}
      data-testid="radio-player"
    >
      <audio
        ref={el}
        preload={preload}
        lang={lang}
        aria-label={label}
        data-track={track}
        data-track-value={track ? trackValue : undefined}
        data-track-via={track ? trackVia : undefined}
        onPlay={(e) => {
          setPlaying(true);
          // Played from outside the player's controls (media keys): wake the graph if it exists.
          resumeRadioAudio();
          onPlay?.(e);
        }}
        onPause={() => setPlaying(false)}
        onEnded={(e) => {
          setPlaying(false);
          onEnded?.(e);
        }}
        onEmptied={() => {
          setPlaying(false);
          setCurrent(0);
          setDuration(0);
          seekRef.current?.style.setProperty('--p', '0');
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) ? d : 0);
          syncProgress();
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrent(e.currentTarget.currentTime);
          syncProgress();
        }}
      >
        {orderSources(children, aacFirst)}
      </audio>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => toggle()}
          aria-label={fill(playing ? copy.pause : copy.play, title)}
          className="mm-radio-btn"
          data-testid="radio-toggle"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
              <rect x="6" y="5" width="4" height="14" rx="1.2" />
              <rect x="14" y="5" width="4" height="14" rx="1.2" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor">
              <path d="M8 5.6v12.8c0 .8.9 1.3 1.6.9l10-6.4c.6-.4.6-1.3 0-1.7l-10-6.4C8.9 4.3 8 4.8 8 5.6Z" />
            </svg>
          )}
        </button>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="mm-radio-window">
            <div className="flex items-center justify-between gap-2 px-2.5 pt-1.5">
              <span className="mm-radio-lamp">
                <span aria-hidden="true" className="mm-radio-lamp-dot" />
                <span>{copy.onAir}</span>
              </span>
              <span className="mm-radio-digits" aria-hidden="true">
                <Digits text={elapsed} />
                <span className="mm-radio-digits-sep">/</span>
                <Digits text={length} />
              </span>
            </div>
            <LightningWaveform
              playing={playing}
              analyser={analyser}
              onFrame={onFrame}
              className="block h-11 w-full sm:h-12"
            />
          </div>

          <div ref={seekRef} className="mm-radio-seek">
            <span aria-hidden="true" className="mm-radio-seek-track">
              <span className="mm-radio-seek-fill" />
            </span>
            <span aria-hidden="true" className="mm-radio-seek-thumb" />
            <input
              type="range"
              min={0}
              max={total > 0 ? total : 0}
              step={0.1}
              value={Math.min(current, total > 0 ? total : 0)}
              onChange={(e) => seekTo(Number(e.currentTarget.value))}
              onKeyDown={onSeekKey}
              aria-label={fill(copy.seek, title)}
              aria-valuetext={fill(copy.position, { current: elapsed, total: length })}
              data-testid="radio-seek"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Lit digits over their own unlit "8" segments, like a vacuum-fluorescent display. */
function Digits({ text }: { text: string }) {
  return (
    <span className="relative inline-block">
      <span className="mm-radio-digits-ghost">{text.replace(/\d/g, '8')}</span>
      <span className="relative">{text}</span>
    </span>
  );
}

export default RadioPlayer;
