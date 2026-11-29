'use client';

import * as React from 'react';

import { useAfterIdle } from './use-after-idle';
import { WORD_SLOT, WordRotateFrame } from './word-rotate-frame';
import type { WordRotateProps } from './word-rotate';

type WordRotateComponent = React.ComponentType<WordRotateProps>;

/**
 * Word Rotate behind the idle gate (MM148 decision 9). The module (and `motion`) is
 * imported once the browser is idle; until it has arrived the first word renders still in
 * the same frame, so the swap is invisible and nothing shifts. Held in state rather than
 * next/dynamic so there is never a frame with neither the still word nor the rotator.
 */
export function LazyWordRotate({ words, className }: { words: readonly string[]; className?: string }) {
  const idle = useAfterIdle();
  const [Rotator, setRotator] = React.useState<WordRotateComponent | null>(null);

  React.useEffect(() => {
    if (!idle || words.length < 2) return;
    let live = true;
    import('./word-rotate').then(
      (m) => live && setRotator(() => m.WordRotate),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [idle, words.length]);

  if (Rotator) return <Rotator words={words} className={className} />;
  return (
    <WordRotateFrame words={words} className={className}>
      <span className={WORD_SLOT}>{words[0]}</span>
    </WordRotateFrame>
  );
}

export default LazyWordRotate;
