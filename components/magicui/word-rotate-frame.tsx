import * as React from 'react';

import { cn } from '@/lib/utils';

/**
 * The box Word Rotate draws in (MM148). Every word sits invisible in the same grid cell, so
 * the box is always as wide as the widest word, in any locale and font, and the sentence
 * around it never moves when the word changes or when the animated version replaces the
 * static first word after idle. `clip-path` (not overflow) clips the slide to the line,
 * because overflow:hidden would move an inline box's baseline to its bottom edge.
 */
export function WordRotateFrame({
  words,
  className,
  children,
}: {
  words: readonly string[];
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span className={cn('inline-grid justify-items-center [clip-path:inset(0_-0.25em)]', className)}>
      {words.map((word) => (
        <span key={word} className="invisible col-start-1 row-start-1 whitespace-nowrap">
          {word}
        </span>
      ))}
      {children}
    </span>
  );
}

/** The cell the visible word goes in. */
export const WORD_SLOT = 'col-start-1 row-start-1 whitespace-nowrap';

export default WordRotateFrame;
