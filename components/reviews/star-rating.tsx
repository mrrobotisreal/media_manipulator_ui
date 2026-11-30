'use client';

import * as React from 'react';
import { Star } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface StarRatingProps {
  /** The chosen rating, or null before a choice. */
  value: number | null;
  /**
   * A star was chosen. `via` says how: `pointer` and `key` (Space / Enter) are a deliberate
   * pick; `arrow` is the radiogroup's arrow-key move, which also checks (WAI-ARIA APG).
   */
  onChange: (rating: number, via: 'pointer' | 'key' | 'arrow') => void;
  /** "1 star: Poor" … "5 stars: Excellent", index 0 = one star. */
  labels: readonly [string, string, string, string, string];
  /** The group's accessible name. */
  label?: string;
  labelledBy?: string;
  /** Reading direction: the fill and the arrow keys mirror in RTL. */
  dir?: 'ltr' | 'rtl';
  className?: string;
}

/**
 * Five labelled radios in a `radiogroup` (design REVIEWS.md §4.1). One tab stop (roving
 * tabindex on the checked star, else the first). Arrow keys move and check, Home/End jump,
 * Space/Enter pick; hover and focus preview the fill. In RTL the row runs right to left, so
 * the fill grows from the right and Left/Right swap meaning. 44 px targets on touch.
 */
export function StarRating({ value, onChange, labels, label, labelledBy, dir = 'ltr', className }: StarRatingProps) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const [preview, setPreview] = React.useState<number | null>(null);
  const shown = preview ?? value ?? 0;
  const tabStop = value ?? 1;

  const move = (to: number) => {
    const next = Math.min(5, Math.max(1, to));
    refs.current[next - 1]?.focus();
    onChange(next, 'arrow');
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, star: number) => {
    const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const back = dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
    switch (event.key) {
      case forward:
      case 'ArrowDown':
        event.preventDefault();
        move(star >= 5 ? 1 : star + 1);
        return;
      case back:
      case 'ArrowUp':
        event.preventDefault();
        move(star <= 1 ? 5 : star - 1);
        return;
      case 'Home':
        event.preventDefault();
        move(1);
        return;
      case 'End':
        event.preventDefault();
        move(5);
        return;
      case ' ':
      case 'Enter':
        event.preventDefault();
        onChange(star, 'key');
        return;
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      dir={dir}
      className={cn('inline-flex items-center', className)}
      onPointerLeave={() => setPreview(null)}
    >
      {labels.map((text, i) => {
        const star = i + 1;
        const filled = star <= shown;
        return (
          <button
            key={star}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={text}
            tabIndex={star === tabStop ? 0 : -1}
            data-star={star}
            data-filled={filled || undefined}
            onClick={(event) => onChange(star, event.detail === 0 ? 'key' : 'pointer')}
            onKeyDown={(event) => onKeyDown(event, star)}
            onPointerEnter={() => setPreview(star)}
            onFocus={() => setPreview(star)}
            onBlur={() => setPreview(null)}
            className="group/star inline-flex size-11 items-center justify-center rounded-md outline-none transition-colors duration-[var(--dur-fast)] focus-visible:ring-2 focus-visible:ring-ring pointer-fine:size-9"
          >
            <Star
              aria-hidden="true"
              strokeWidth={1.75}
              className={cn(
                'size-6 transition-[color,fill,transform] duration-[var(--dur-fast)] ease-[var(--ease-instrument)] pointer-fine:size-5',
                filled ? 'fill-premium text-premium' : 'fill-transparent text-muted-foreground group-hover/star:text-premium',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

export default StarRating;
