'use client';

import { useLocalization } from '@/i18n/useLocalization';
import { WordRotateSentence } from '@/components/magicui/word-rotate-sentence';
import { cn } from '@/lib/utils';

/**
 * The home hero subtitle (MM148 decision 5).
 *
 * The subtitle lists "image, video, and audio files". The visible copy cycles those same
 * three nouns in one slot ("…and clean up {{media}} files…", `home.hero.rotateTemplate` +
 * `home.hero.rotateWords`), so it makes no claim the static sentence does not. The full
 * static subtitle stays in the DOM as the sr-only text (screen readers, crawlers, and the
 * prerendered HTML); the rotating copy is aria-hidden.
 *
 * A locale whose rotate strings are still the English placeholders (MM146 translates them)
 * keeps the plain subtitle, so a translated page never shows an English fragment. The
 * rotator switches on by itself once the strings are translated.
 */
const MARK = '⁣';
const DEFAULT_LOCALE = 'en-US';

export function splitTemplate(text: string): [string, string] | null {
  const i = text.indexOf(MARK);
  if (i < 0) return null;
  return [text.slice(0, i), text.slice(i + MARK.length)];
}

export function HeroSubtitle({ className }: { className?: string }) {
  const { t, language } = useLocalization(['interface']);
  const subtitle = t('interface:home.hero.subtitle');
  const rawWords: unknown = t('interface:home.hero.rotateWords', { returnObjects: true });
  const words = Array.isArray(rawWords) ? rawWords.filter((w): w is string => typeof w === 'string' && w.length > 0) : [];
  const template = t('interface:home.hero.rotateTemplate', { media: MARK });
  const parts = splitTemplate(template);
  const english = (language?.code ?? DEFAULT_LOCALE) === DEFAULT_LOCALE;
  const translated = english || template !== t('interface:home.hero.rotateTemplate', { media: MARK, lng: DEFAULT_LOCALE });

  return (
    <p className={cn('text-base text-muted-foreground md:text-lg', className)} data-testid="home-hero-subtitle">
      {parts && translated && words.length >= 2 ? (
        <WordRotateSentence
          label={subtitle}
          before={parts[0]}
          after={parts[1]}
          words={words}
          wordClassName="font-medium text-card-foreground"
        />
      ) : (
        subtitle
      )}
    </p>
  );
}

export default HeroSubtitle;
