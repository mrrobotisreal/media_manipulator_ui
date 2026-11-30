import localFont from 'next/font/local';

// MM159: self-hosted with next/font/local, so builds never fetch from Google
// Fonts (a failed Google fetch broke Vercel builds on 2026-11-30). The woff2
// files in `app/fonts/` are cut from the official upstream fonts (Inter 4.1
// variable; JetBrains Mono 2.211 variable, the exact upstream build Google
// served; both SIL OFL 1.1, listed in content/licenses.ts) into the same
// unicode-range subsets, axes and OpenType features Google Fonts served, so
// pages render pixel-identical to before (recipe: scripts/subset-fonts.sh).
//
// One call per subset. The latin call of each family is the primary: it is
// preloaded, generates the size-adjust fallback face (`<Family> Fallback`) and
// its `variable` is the one globals.css reads (--font-sans / --font-mono). The
// other subsets are not preloaded; the browser fetches one only when the page
// has a character in its unicode-range (Cyrillic on /ru and /uk, Vietnamese
// on /vi, Greek, extended Latin). Every call declares the same `font-family`,
// so the faces merge into one family exactly as Google's stylesheet did.
//
// That family name must equal the primary call's const name (`inter`,
// `jetbrainsMono`): Turbopack writes the declared name into each @font-face
// but builds the class / CSS variable from the const name. Renaming a primary
// const means renaming its family here too (lib/fonts.test.ts checks it).
//
// Shared by both root layouts — `app/(localized)/[lang]/layout.tsx` and
// `app/(system)/layout.tsx` — so the font pipeline stays identical on every
// route. (next/font calls must sit in module scope with literal options; a
// shared module keeps the two layouts from drifting.)

export const inter = localFont({
  src: '../app/fonts/inter-latin.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter',
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
});

// Every number in the product renders in this face (see `.num` in globals.css).
export const jetbrainsMono = localFont({
  src: '../app/fonts/jetbrains-mono-latin.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono',
  adjustFontFallback: 'Arial',
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  ],
});

// Extra subsets. Their `variable` custom properties are never read; applying
// them on <html> (see `fontClassNames`) keeps each subset's @font-face in the
// root CSS without changing any computed style.
const interLatinExt = localFont({
  src: '../app/fonts/inter-latin-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-latin-ext',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
});

const interCyrillic = localFont({
  src: '../app/fonts/inter-cyrillic.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-cyrillic',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
});

const interCyrillicExt = localFont({
  src: '../app/fonts/inter-cyrillic-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-cyrillic-ext',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F' },
  ],
});

const interGreek = localFont({
  src: '../app/fonts/inter-greek.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-greek',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF' },
  ],
});

const interGreekExt = localFont({
  src: '../app/fonts/inter-greek-ext.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-greek-ext',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+1F00-1FFF' },
  ],
});

const interVietnamese = localFont({
  src: '../app/fonts/inter-vietnamese.woff2',
  weight: '100 900',
  style: 'normal',
  display: 'swap',
  variable: '--font-inter-vietnamese',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'inter' },
    { prop: 'unicode-range', value: 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB' },
  ],
});

const jetbrainsMonoLatinExt = localFont({
  src: '../app/fonts/jetbrains-mono-latin-ext.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono-latin-ext',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF' },
  ],
});

const jetbrainsMonoCyrillic = localFont({
  src: '../app/fonts/jetbrains-mono-cyrillic.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono-cyrillic',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116' },
  ],
});

const jetbrainsMonoCyrillicExt = localFont({
  src: '../app/fonts/jetbrains-mono-cyrillic-ext.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono-cyrillic-ext',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F' },
  ],
});

const jetbrainsMonoGreek = localFont({
  src: '../app/fonts/jetbrains-mono-greek.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono-greek',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF' },
  ],
});

const jetbrainsMonoVietnamese = localFont({
  src: '../app/fonts/jetbrains-mono-vietnamese.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  variable: '--font-jetbrains-mono-vietnamese',
  preload: false,
  adjustFontFallback: false,
  declarations: [
    { prop: 'font-family', value: 'jetbrainsMono' },
    { prop: 'unicode-range', value: 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB' },
  ],
});

/** Class names for the root `<html>` of both root layouts. */
export const fontClassNames = [
  inter.variable,
  jetbrainsMono.variable,
  interLatinExt.variable,
  interCyrillic.variable,
  interCyrillicExt.variable,
  interGreek.variable,
  interGreekExt.variable,
  interVietnamese.variable,
  jetbrainsMonoLatinExt.variable,
  jetbrainsMonoCyrillic.variable,
  jetbrainsMonoCyrillicExt.variable,
  jetbrainsMonoGreek.variable,
  jetbrainsMonoVietnamese.variable,
].join(' ');
