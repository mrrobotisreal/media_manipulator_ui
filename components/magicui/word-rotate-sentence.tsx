'use client';

import * as React from 'react';

import { LazyWordRotate } from './lazy-word-rotate';

/**
 * A sentence with one Word Rotate slot (MM148). Screen readers and crawlers get `label`,
 * the plain static sentence, once (sr-only); the visible copy with the rotating word is
 * aria-hidden, so the changing word is never announced and the accessible text never
 * changes. `before`/`after` come from a translated template split around its placeholder,
 * which keeps word order a translator's decision.
 */
export function WordRotateSentence({
  label,
  before,
  after,
  words,
  wordClassName,
}: {
  label: string;
  before: string;
  after: string;
  words: readonly string[];
  wordClassName?: string;
}) {
  return (
    <>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" data-testid="word-rotate-visible">
        {before}
        <LazyWordRotate words={words} className={wordClassName} />
        {after}
      </span>
    </>
  );
}

export default WordRotateSentence;
