/**
 * MM217 decision 5: values that stay byte-identical to en-US on purpose. `englishLeftovers.test.ts`
 * skips a leftover when its dotted key (inside the shard) matches `key` and, if `locales` is set,
 * the locale is one of them. Every entry must still match at least one leftover, so a stale line
 * fails the test and gets deleted instead of hiding a future gap.
 *
 * Add a line only for a name (brand, product, person, place, format, codec, model), an email
 * address, an English-only surface, or a word that is the same in that language (say why).
 */
export interface EnglishLeftoverAllow {
  /** Matched against the dotted key path inside the shard, e.g. `home.hero.webpToJpg`. */
  key: RegExp;
  /** Locale codes (`de-DE`) the entry applies to; all non-English locales when omitted. */
  locales?: readonly string[];
  why: string;
}

export const ENGLISH_LEFTOVER_ALLOW: readonly EnglishLeftoverAllow[] = [
  // English-only surfaces.
  { key: /^translateGuide\./, why: 'the translators’ guide is English by design (MM56)' },
  { key: /^promoSignup\./, why: 'MM146 owns the promo sign-up copy; delete this line when MM146 lands' },
  { key: /^footer\.jobsCompleted$/, why: 'MM146’s footer jobs counter; delete this line when MM146 lands' },

  // Brand, operator, person and product names.
  { key: /^(common|email\.common)\.brand$/, why: 'brand name' },
  { key: /^account\.review\.card\.siteWide$/, why: 'brand name' },
  { key: /^legalCommon\.operatorEntity$/, why: 'operator company name' },
  { key: /^about\.whoBuilds\.name$/, why: 'person name' },
  { key: /^privacyPolicy\.sections\.5\.subsections\.3\.title$/, why: 'product name (Google Analytics 4)' },

  // Format, codec and model names with their expansions.
  { key: /^home\.hero\.webpToJpg$/, why: 'format names' },
  { key: /^about\.supportedFormats\./, why: 'format and codec names' },
  { key: /^conversionOptions\.video\.format\.options\.(prores|dnxhd)$/, why: 'codec and container names' },
  { key: /^advancedVideoEffects\.colorSpace\.rec2020$/, why: 'colour standard name' },
  { key: /^extractAudio\.formats\.ogg$/, why: 'format and codec names' },
  { key: /^captionTranslator\.formats\.(srt|vtt)$/, why: 'format names' },
  { key: /^blogVideoCompression\.formats\.\w+\.title$/, why: 'format names and expansions' },
  { key: /^blogImageOptimization\.sections\.differences\.\w+\.title$/, why: 'format names and expansions' },
  { key: /^(motionPage\.plans\.formats\.lottie|vector\.exportDialog\.code\.lottie\.title)$/, why: 'format name' },
  { key: /^contentStudio\.export\.preset_mov_h264$/, why: 'format, codec and app names' },
  { key: /^imageForm\.ai\.background\.models\./, why: 'model names' },

  // Loudness targets (decision 5): kept where the locale uses the English word itself.
  { key: /^contentStudio\.export\.loudness(Streaming|Podcast)$/, why: 'loudness target named by its industry term' },

  // Words that are the same in that language.
  { key: /^termsOfService\.sections\.14\.paragraphs\.1$/, locales: ['it-IT', 'ru-RU', 'uk-UA', 'vi-VN'], why: 'email address after the locale’s own legalCommon.emailLabel ("Email:")' },
  { key: /^(legalCommon\.location|about\.contact\.location)$/, locales: ['de-DE', 'it-IT'], why: 'place names; German and Italian write the country as USA' },
  { key: /^status\.metaTitle$/, locales: ['de-DE'], why: 'Status is the German word' },
  { key: /^conversionOptions\.audio\.bitrate\.label$/, locales: ['de-DE', 'it-IT'], why: 'Bitrate is the German and Italian term' },
  { key: /^advancedAudioEffects\.delay\.title$/, locales: ['de-DE'], why: 'Delay and Echo are the German audio terms (the panel says Delay-Typ)' },
  { key: /^advancedVideoEffects\.colorSpace\.rec709$/, locales: ['de-DE'], why: 'standard name; Standard is the German word' },
  { key: /^imageForm\.ai\.upscale\.models\.realesrgan-x4plus$/, locales: ['fr-FR'], why: 'model name; photos is the French word' },
  { key: /^photo\.(panels|layers\.type)\.hsl$/, locales: ['es-ES', 'es-MX'], why: 'Color is the Spanish word; HSL is the model name' },
];
