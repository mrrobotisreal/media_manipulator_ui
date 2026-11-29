'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

import { WORD_SLOT, WordRotateFrame } from './word-rotate-frame';

/**
 * Magic UI `word-rotate` (https://magicui.design/r/word-rotate.json), MM148: the media
 * noun in the home hero subtitle, and nowhere else.
 *
 * Adapted:
 *  - An inline <span> inside a sentence instead of a block <h1>, drawn in WordRotateFrame
 *    (fixed width, no layout shift), and the slide is a short 0.45em drop clipped to the
 *    line instead of the registry's 50px fall.
 *  - `initial={false}`: the first word is already on screen (the static stand-in rendered
 *    it), so mounting must not animate it in again.
 *  - Decorative only. The caller puts it in an aria-hidden copy of the sentence and keeps
 *    the static sentence for screen readers and crawlers.
 *  - Runs regardless of prefers-reduced-motion (Mitch, 2026-11-28); the hero carries
 *    `.mm-motion-always`.
 *  - Loaded only through LazyWordRotate (dynamic, after idle): `motion` stays out of the
 *    home page's first load.
 */
export interface WordRotateProps {
  words: readonly string[];
  /** Milliseconds each word stays. */
  duration?: number;
  className?: string;
}

export function WordRotate({ words, duration = 2600, className }: WordRotateProps) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (words.length < 2) return;
    const id = window.setInterval(() => setIndex((i) => (i + 1) % words.length), duration);
    return () => window.clearInterval(id);
  }, [words, duration]);

  return (
    <WordRotateFrame words={words} className={className}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={words[index]}
          className={WORD_SLOT}
          initial={{ opacity: 0, y: '-0.45em' }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: '0.45em' }}
          transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
        >
          {words[index]}
        </motion.span>
      </AnimatePresence>
    </WordRotateFrame>
  );
}

export default WordRotate;
