/**
 * "Introducing: Сумрак (Sumrak)", published on X on 2026-11-22 and hosted here at
 * /blog/introducing-sumrak. The text is introducing-sumrak.md beside this file (verbatim, his
 * words); this module holds the media each `[[ ID | … ]]` insert shows, with alt text. Captions
 * come from the Markdown.
 *
 * Media: the web-sized copies the winapps.io portfolio serves for the same article
 * (made from docs/x-articles/sumrak/media/final), under public/blog/sumrak. M1 is a 720p
 * re-encode of m01-promo.mp4 (the 1080p original is 16 MB); its poster is the film's end card.
 *
 * The body is English in every locale (Mitch, 2026-12-04): the page marks it lang="en" and says
 * so on non-English pages; only the page chrome is localized.
 */
export interface ArticleMedia {
  kind: 'image' | 'video';
  src: string;
  /** Videos only. */
  poster?: string;
  alt: string;
  width: number;
  height: number;
}

const DIR = '/blog/sumrak';

const image = (file: string, alt: string, height: number): ArticleMedia => ({
  kind: 'image',
  src: `${DIR}/${file}.webp`,
  alt,
  width: 1600,
  height,
});

const clip = (file: string, alt: string, width: number, height: number): ArticleMedia => ({
  kind: 'video',
  src: `${DIR}/${file}.mp4`,
  poster: `${DIR}/${file}-poster.jpg`,
  alt,
  width,
  height,
});

export const INTRODUCING_SUMRAK = {
  slug: 'introducing-sumrak',
  path: '/blog/introducing-sumrak',
  publishedOn: '2026-11-22',
  original: { label: 'Originally published on X', href: 'https://x.com/mitchwintrow/status/2124397245722435708' },
  /** Index card: his opening lines, unedited. */
  excerpt:
    'Somewhere between the fading warmth of day and the cool, dark ocean of stars at night, there is an hour that belongs to neither. English calls that hour dusk, or twilight. Russian calls it сумрак.',
  cover: {
    kind: 'image',
    src: `${DIR}/cover.jpg`,
    alt: 'Сумрак: Learn Russian, one nightmare at a time. The crimson-moon icon and wordmark over a dark sea, beside the hotel lift, a story page and the Today screen',
    width: 1500,
    height: 600,
  } satisfies ArticleMedia,
  banner: {
    kind: 'image',
    src: `${DIR}/cover-banner.jpg`,
    alt: 'Сумрак banner: the crimson-moon app icon and wordmark beside three phone screens',
    width: 1500,
    height: 300,
  } satisfies ArticleMedia,
  media: {
    M1: clip('m01-promo', 'Сумрак promo film: the app\'s screens beside Russian titles that burn into English, through a review session, the 60-second quest, the hotel lift to floor 1, a spoken bank scenario, a narrated horror story and a word unpacked into its forms, ending on the crimson moon and the Сумрак wordmark', 1280, 720),
    M2: image('m02-library', 'Two views of the Библиотека library: a shelf of horror stories with A1 level chips, and the science-fiction shelf with The Three-Body Problem', 1067),
    M3: clip('m03-reader', 'A story page read aloud, with each Russian word highlighted in red as the narrator speaks it', 720, 860),
    M4: image('m04-tap-word', 'A tapped word\'s sheet in the reader: меня and растёт with dictionary form, meaning, grammar, level and the Add to word bank and Формы buttons', 1067),
    M5: image('m05-forms', 'Формы for туман (fog): its full declension table, its word family, and its collocations with example sentences', 900),
    M6: image('m06-lesson', 'The Learn sheet choosing a model, quality and effort, and the generated lesson on collocations and usage of туман', 1067),
    M7: image('m07-audiobook', 'Audiobook player for The McDonald\'s Prison: cover art, skip controls and the list of its seven parts', 1067),
    M8: clip('m08-bank', 'The В банке scenario: the bank teller Oksana greets me and I answer her out loud in Russian', 540, 996),
    M9: image('m09-scenarios', 'The Сценарии list of characters (bank, doctor, oral exam, gas station) and the doctor scene with its spoken commands', 1067),
    M10: image('m10-today', 'The Сегодня screen with three goal rings around the streak flame and 106 cards due, beside the 30-minute daily plan', 1067),
    M11: image('m11-review', 'Four review exercises side by side: a listening question, a multiple-choice question, a sentence builder and a recall flashcard', 800),
    M12: image('m12-games', 'Three games: the pronunciation drill, the Числа number dictation keypad, and the Молния sixty-second matching grid', 900),
    M13: image('m13-journal', 'The Журнал journal with the day\'s prompt about family at the top and two blurred entries below', 1200),
    M14: image('m14-hotel', 'Отель «Сумрак»: the A1 lobby with the lift door, the first floor\'s lessons, and the A2 building\'s lobby', 900),
    M15: image('m15-hotel-lesson', 'A lesson on the three genders: the explanation, a table of noun endings, and examples with play buttons', 900),
    M16: clip('m16-lift-ride', 'The hotel lift\'s Art Deco doors close and the lift rides up from the lobby to floor 1', 540, 1054),
    M17: image('m17-exam', 'The mock exam variants, the five subtests of one paper with their times, and the Письмо task with its timer running', 900),
    M18: image('m18-readiness', 'The ТРКИ-А1 Готовность panel: one bar filled for Лексика at 76% and the verdict пока нет', 1200),
    M19: image('m19-progress', 'The Progress page: vocabulary by how firmly each word holds, the words that need work, a year of activity and the AI level assessment', 900),
    M20: image('m20-settings', 'Three settings screens: appearance and reading, games and scenario options, and the daily session mix', 900),
    M21: image('m21-wordbank', 'Словарь: the word-bank list, the entry for внутри with its four review directions, and the achievements list', 900),
    M22: clip('m22-molniya', 'A Молния round: matching Russian words to their English meanings against a sixty-second clock', 540, 1054),
  } satisfies Record<string, ArticleMedia>,
};
