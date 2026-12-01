'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { Play } from 'lucide-react';

import { Backlight } from '@/components/magicui/backlight';
import { analytics, EVENTS } from '@/lib/analytics';
import { promoCampaignProps } from './promo-attribution';

/**
 * The launch film on /sign-up: the poster (with Magic UI Backlight behind it) is a real
 * <button>; the dialog and `motion` load on first intent (hover, focus, touch) so the page
 * pays for neither until someone wants to watch.
 */

/**
 * The film is the existing R2 upload, used as-is: Mitch's explicit choice on 2026-11-28
 * (MM145 decision 9), an exception to "MM assets only from public/". 58.7 MB with
 * accept-ranges, so `preload="none"` + range requests keep it off the page load.
 */
export const PROMO_VIDEO_SRC =
  'https://pub-5e3f5f69f6bd4f2fb6bc741e03f34851.r2.dev/media-manipulator/MM_Launch_150.mp4';
/** The film's end card, copied from winapps_next/public/media-manipulator/ (1280×720). */
export const PROMO_POSTER_SRC = '/promo/launch-150-poster.webp';

const loadDialog = () => import('@/components/magicui/hero-video-dialog');
const HeroVideoDialog = dynamic(() => loadDialog().then((m) => m.HeroVideoDialog), { ssr: false });

export interface PromoFilmLabels {
  /** The poster's alt text (the film described, from the portfolio's media.film.alt). */
  alt: string;
  watch: string;
  length: string;
  title: string;
  close: string;
}

export function PromoFilm({ labels }: { labels: PromoFilmLabels }) {
  const [open, setOpen] = React.useState(false);
  // The dialog component (and `motion`) mounts only after the first intent, and then stays
  // mounted so its exit animation can run.
  const [armed, setArmed] = React.useState(false);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  // Intent (hover, focus, touch) loads the module AND mounts the closed dialog, so by the
  // click it is already on the page and the entrance animation starts on the first frame
  // instead of after next/dynamic's ~300 ms loading pass.
  const preload = React.useCallback(() => {
    void loadDialog();
    setArmed(true);
  }, []);

  const onOpen = () => {
    analytics.track(EVENTS.PROMO_VIDEO_PLAYED, { ...promoCampaignProps(), placement: 'hero' });
    setArmed(true);
    setOpen(true);
  };

  return (
    <>
      <Backlight blur={24} saturate={1.6} className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={onOpen}
          onPointerEnter={preload}
          onFocus={preload}
          onTouchStart={preload}
          aria-haspopup="dialog"
          data-track="promo.film:open"
          data-track-via="promo_video_played"
          aria-label={`${labels.watch} (${labels.length})`}
          className="group relative block w-full cursor-pointer overflow-hidden rounded-lg border border-edge-strong bg-surface-0 p-0 text-start focus-visible:outline-offset-4"
          data-testid="promo-film-trigger"
        >
          {/* A plain <img>: the poster is a fixed 23 KB WebP that must be in the server HTML
              as the LCP element, and the optimizer would only re-encode it. */}
          <img
            src={PROMO_POSTER_SRC}
            alt={labels.alt}
            width={1280}
            height={720}
            fetchPriority="high"
            decoding="async"
            className="block aspect-video w-full transition-[filter] duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:brightness-90"
          />
          {/* The play strip sits UNDER the frame, not over it: the poster is the film's end
              card and carries its own burned-in button, which an overlay would collide with. */}
          <span className="flex items-center gap-3 border-t border-edge bg-surface-1 px-4 py-3 sm:px-5">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:scale-110 group-focus-visible:scale-110"
            >
              <Play className="size-4 translate-x-px fill-current" />
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">{labels.watch}</span>
            <span className="num shrink-0 text-xs text-muted-foreground">{labels.length}</span>
          </span>
        </button>
      </Backlight>
      {armed ? (
      <HeroVideoDialog
        open={open}
        onClose={() => setOpen(false)}
        onClosed={(watchedMs, completed) =>
          analytics.track(EVENTS.PROMO_VIDEO_CLOSED, { watched_ms: watchedMs, completed })
        }
        videoSrc={PROMO_VIDEO_SRC}
        posterSrc={PROMO_POSTER_SRC}
        title={labels.title}
        closeLabel={labels.close}
        animationStyle="top-in-bottom-out"
        returnFocusTo={triggerRef}
      />
      ) : null}
    </>
  );
}

export default PromoFilm;
