'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { XIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `hero-video-dialog` (https://magicui.design/r/hero-video-dialog.json), the
 * DIALOG half, adapted for MM145's launch film on /sign-up.
 *
 * Split from the poster button (components/promo/promo-film.tsx) so `motion` loads only
 * when someone asks to watch: the page ships the poster and a button, and this module is
 * fetched on first hover/focus/click.
 *
 * Changes from the registry, each deliberate:
 *  - A native `<video controls playsInline autoPlay preload="none" poster>` instead of the
 *    iframe: the film is one MP4, so the browser's own player (captions of the OS,
 *    picture-in-picture, keyboard seeking) is the right control surface.
 *  - Real dialog semantics: role="dialog", aria-modal, an aria-label, a labelled close
 *    button, Esc closes, focus moves to the close button on open and is trapped inside
 *    (Tab cycles close ↔ video), the page behind is `inert`, body scroll is locked, and
 *    focus returns to the trigger on close. The registry's backdrop was a role="button"
 *    that closed on Enter/Space, which also fired when a keyboard user pressed Space to
 *    pause; that is gone: the backdrop closes on pointer click only.
 *  - The video pauses the moment the dialog starts closing (the exit animation is ~300 ms
 *    and the sound must not run under it).
 *  - `top-in-bottom-out` (Mitch's choice): slides in from above, leaves downward.
 *    Runs regardless of prefers-reduced-motion (Mitch, 2026-11-28: macOS "Reduce motion" is mostly on for window switching, not the web).
 *  - Colours: Darkroom tokens. The scrim is surface-0 at 85% (the registry's black/50 plus
 *    backdrop blur was glass for its own sake), the frame is the edge-strong hairline at
 *    the panel radius.
 *  - `onClosed(watchedMs, completed)` reports what was actually played, for
 *    promo_video_closed.
 */

type AnimationStyle = 'top-in-bottom-out' | 'from-center' | 'fade';

const animationVariants = {
  'from-center': {
    initial: { scale: 0.5, opacity: 0 },
    animate: { scale: 1, opacity: 1 },
    exit: { scale: 0.5, opacity: 0 },
  },
  fade: {
    initial: { opacity: 0 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
  },
  'top-in-bottom-out': {
    initial: { y: '-100%', opacity: 0 },
    animate: { y: 0, opacity: 1 },
    exit: { y: '100%', opacity: 0 },
  },
} as const;

export interface HeroVideoDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called after the close, with the milliseconds actually played and whether it ended. */
  onClosed?: (watchedMs: number, completed: boolean) => void;
  videoSrc: string;
  posterSrc: string;
  /** The dialog's accessible name, e.g. "Media Manipulator launch film". */
  title: string;
  closeLabel: string;
  animationStyle?: AnimationStyle;
  /** Element to send focus back to on close (the poster button). */
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}

/** Played time from the media element's TimeRanges: what was watched, not wall time. */
function playedMs(video: HTMLVideoElement | null): number {
  if (!video) return 0;
  try {
    let total = 0;
    for (let i = 0; i < video.played.length; i += 1) total += video.played.end(i) - video.played.start(i);
    return Math.max(0, Math.round(total * 1000));
  } catch {
    return 0;
  }
}

export function HeroVideoDialog({
  open,
  onClose,
  onClosed,
  videoSrc,
  posterSrc,
  title,
  closeLabel,
  animationStyle = 'top-in-bottom-out',
  returnFocusTo,
}: HeroVideoDialogProps) {
  const selected = animationVariants[animationStyle];
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const closeRef = React.useRef<HTMLButtonElement>(null);
  const videoRef = React.useRef<HTMLVideoElement>(null);
  const endedRef = React.useRef(false);
  const reportRef = React.useRef<{ ms: number; completed: boolean } | null>(null);

  const close = React.useCallback(() => {
    const video = videoRef.current;
    reportRef.current = { ms: playedMs(video), completed: endedRef.current };
    try {
      video?.pause();
    } catch {
      // A detached element cannot pause; it is about to unmount anyway.
    }
    onClose();
  }, [onClose]);

  // Open: lock scroll, make the page inert, move focus in. Close: undo all three.
  React.useEffect(() => {
    if (!open) return;
    endedRef.current = false;
    reportRef.current = null;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousPadding = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    const siblings = Array.from(body.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && !el.contains(dialogRef.current) && !el.hasAttribute('inert'),
    );
    siblings.forEach((el) => el.setAttribute('inert', ''));
    const raf = requestAnimationFrame(() => closeRef.current?.focus());
    const returnTarget = returnFocusTo?.current ?? null;
    return () => {
      cancelAnimationFrame(raf);
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPadding;
      siblings.forEach((el) => el.removeAttribute('inert'));
      returnTarget?.focus({ preventScroll: true });
    };
  }, [open, returnFocusTo]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusables = [closeRef.current, videoRef.current].filter(Boolean) as HTMLElement[];
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence
      onExitComplete={() => {
        const report = reportRef.current;
        reportRef.current = null;
        if (report) onClosed?.(report.ms, report.completed);
      }}
    >
      {open ? (
        <motion.div
          key="hero-video-dialog"
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onKeyDown={onKeyDown}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="mm-motion-always fixed inset-0 z-[60] flex items-center justify-center bg-surface-0/85 px-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <motion.div
            {...selected}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            className="relative w-full max-w-5xl"
          >
            <div className="mb-3 flex justify-end">
              <button
                ref={closeRef}
                type="button"
                onClick={close}
                aria-label={closeLabel}
                // MM170: closing is recorded by promo_video_closed (watched_ms, completed).
                data-track="promo.film:close"
                data-track-via="promo_video_closed"
                className="inline-flex size-11 items-center justify-center rounded-md border border-edge-strong bg-surface-2 text-foreground transition-colors duration-[var(--dur-fast)] hover:border-primary hover:text-primary"
              >
                <XIcon aria-hidden="true" className="size-5" />
              </button>
            </div>
            <div className="relative isolate overflow-hidden rounded-lg border border-edge-strong bg-surface-0 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.7)]">
              <video
                ref={videoRef}
                className={cn('block aspect-video w-full bg-surface-0')}
                src={videoSrc}
                poster={posterSrc}
                controls
                playsInline
                autoPlay
                preload="none"
                aria-label={title}
                // MM170: play/pause inside the film. The first play (the dialog opening)
                // is promo_video_played; `data-track-via` keeps play silent, pause is new.
                data-track="promo.film"
                data-track-via="promo_video_played"
                onEnded={() => {
                  endedRef.current = true;
                }}
              />
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

export default HeroVideoDialog;
