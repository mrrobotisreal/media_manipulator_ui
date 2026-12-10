/**
 * Third-party code that Media Manipulator ships to users or embeds in files
 * they export, with its licence and the notice we must preserve. Rendered by
 * the `/licenses` page (MM47, `views/licenses.tsx`); MM45 created this file.
 *
 * Add an entry whenever a dependency's code reaches the browser bundle in a
 * way that needs attribution, or is copied into an export. Versions must match
 * the exact pins in `package.json` (`lib/vector/licenseGuard.test.ts`).
 *
 * Not listed because they are not dependencies: `svg-path-commander` and
 * `flubber` (MM45 wrote path geometry and morphing in-house), `gifenc` and
 * `modern-gif` (MM47 wrote the GIF encoder in-house).
 */
export interface LicenseEntry {
  /**
   * npm package name, for a font (`kind: 'font'`) the family's slug, or for a model
   * (`kind: 'model'`) its Hugging Face id.
   */
  name: string;
  /** Exact pinned version (package.json), or the font's upstream release tag. */
  version: string;
  /** SPDX identifier. */
  license: 'MIT' | 'MPL-2.0' | 'Apache-2.0' | 'BSD-3-Clause' | 'ISC' | 'OFL-1.1' | 'CC-BY-4.0';
  /**
   * 'font': a typeface self-hosted from `app/fonts/` (MM159), not an npm
   * dependency, so it has no package.json pin. 'model': AI model weights that
   * run on our own server (MM200), never in the browser, so no pin either and
   * the page says where it runs. Absent for npm packages.
   */
  kind?: 'font' | 'model';
  /** Copyright line exactly as in the package's licence file or source headers. */
  copyright: string;
  homepage: string;
  /** Public source repository. */
  source: string;
  /** Canonical licence text. */
  licenseUrl: string;
  /** Where the code is used (plain description for the page; English by decision). */
  usedFor: string;
  /** Copied into user exports (the exporter writes the notice into the file). */
  embeddedInExports: boolean;
  /**
   * We never modify a package's files (MPL-2.0 file-level copyleft: mediabunny).
   * Only the OFL fonts are `true`: they are subset (unused glyphs removed),
   * which the OFL allows; neither declares a Reserved Font Name.
   */
  modified: boolean;
  /** A licence notice the licence asks us to show (MPL-2.0 Exhibit A), verbatim. */
  notice?: string;
}

const MIT_URL = 'https://opensource.org/license/mit';
const CC_BY_4_URL = 'https://creativecommons.org/licenses/by/4.0/';
const OFL_URL = 'https://openfontlicense.org/open-font-license-official-text/';

export const MPL_EXHIBIT_A =
  'This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.';

export const LICENSES: readonly LicenseEntry[] = [
  {
    name: 'mediabunny',
    version: '1.61.3',
    license: 'MPL-2.0',
    copyright: 'Copyright (c) 2026-present, Vanilagy and contributors',
    homepage: 'https://mediabunny.dev/',
    source: 'https://github.com/Vanilagy/mediabunny',
    licenseUrl: 'https://mozilla.org/MPL/2.0/',
    usedFor: 'Motion: writes the MP4 and WebM files of video exports in your browser (muxing the frames your browser encodes).',
    embeddedInExports: false,
    modified: false,
    notice: MPL_EXHIBIT_A,
  },
  {
    name: 'animejs',
    version: '4.5.0',
    license: 'MIT',
    copyright: 'Copyright (c) 2025 Julian Garnier',
    homepage: 'https://animejs.com',
    source: 'https://github.com/juliangarnier/anime',
    licenseUrl: MIT_URL,
    usedFor: 'Motion: the animation runtime inlined into animated SVG exports that CSS cannot express (shape morph, gradient stop positions, blur).',
    embeddedInExports: true,
    modified: false,
  },
  {
    name: 'fflate',
    version: '0.8.3',
    license: 'MIT',
    copyright: 'Copyright (c) 2026 Arjun Barrett',
    homepage: 'https://101arrowz.github.io/fflate',
    source: 'https://github.com/101arrowz/fflate',
    licenseUrl: MIT_URL,
    usedFor: 'Zip archives: Motion PNG sequence exports and listing the contents of archive results.',
    embeddedInExports: false,
    modified: false,
  },
  // MM54: server-side only, and only on translator deployments (`app/api/translator/*`
  // behind the role guard; `npm run check:no-translator` proves production builds hold
  // none of it). Listed so the pins and notices are tracked in one place.
  {
    name: 'jose',
    version: '6.2.12',
    license: 'MIT',
    copyright: 'Copyright (c) 2018 Filip Skokan',
    homepage: 'https://github.com/panva/jose',
    source: 'https://github.com/panva/jose',
    licenseUrl: MIT_URL,
    usedFor: 'Translator workbench (translator deployments only, server side): verifying Firebase sign-in tokens.',
    embeddedInExports: false,
    modified: false,
  },
  {
    name: '@octokit/auth-app',
    version: '8.3.1',
    license: 'MIT',
    copyright: 'Copyright (c) 2019 Octokit contributors',
    homepage: 'https://github.com/octokit/auth-app.js',
    source: 'https://github.com/octokit/auth-app.js',
    licenseUrl: MIT_URL,
    usedFor: 'Translator workbench (translator deployments only, server side): GitHub App installation tokens.',
    embeddedInExports: false,
    modified: false,
  },
  {
    name: '@octokit/rest',
    version: '22.0.1',
    license: 'MIT',
    copyright: 'Copyright (c) 2012 Cloud9 IDE, Inc. (Mike de Boer)\nCopyright (c) 2017-2018 Octokit contributors',
    homepage: 'https://github.com/octokit/rest.js',
    source: 'https://github.com/octokit/rest.js',
    licenseUrl: MIT_URL,
    usedFor: 'Translator workbench (translator deployments only, server side): opening translation pull requests.',
    embeddedInExports: false,
    modified: false,
  },
  // MM159: the site typefaces, self-hosted (no Google Fonts request at build or
  // run time). Copyright lines are verbatim from each release's licence file,
  // which ships next to the font files in app/fonts/.
  {
    name: 'inter',
    kind: 'font',
    version: '4.1',
    license: 'OFL-1.1',
    copyright: 'Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)',
    homepage: 'https://rsms.me/inter/',
    source: 'https://github.com/rsms/inter',
    licenseUrl: OFL_URL,
    usedFor: 'The site typeface (Inter variable font), served from this site and subset to the scripts our languages use.',
    embeddedInExports: false,
    modified: true,
  },
  {
    name: 'jetbrains-mono',
    kind: 'font',
    // The upstream build Google Fonts serves (commit 31d1e43), kept so numbers
    // render exactly as before MM159; see scripts/subset-fonts.sh.
    version: '2.211',
    license: 'OFL-1.1',
    copyright: 'Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)',
    homepage: 'https://www.jetbrains.com/lp/mono/',
    source: 'https://github.com/JetBrains/JetBrainsMono',
    licenseUrl: OFL_URL,
    usedFor: 'The monospaced typeface for numbers and code, served from this site and subset to the scripts our languages use.',
    embeddedInExports: false,
    modified: true,
  },
  // MM200: the speaker model behind "Label speakers" on the transcription pages. It runs
  // server-side only (whisper-ctranslate2 + pyannote.audio in /opt/creatv/whisper-ct2-speakers),
  // and only when the API's TRANSCRIBE_SPEAKERS_ENABLED is on and the visitor ticks the option;
  // nothing of it reaches the browser. CC-BY-4.0 asks for attribution, hence this entry. Read on
  // 2026-12-10 at huggingface.co/pyannote/speaker-diarization-community-1 (revision 3533c8c of
  // 2025-09-29): licence cc-by-4.0, published by the pyannote organisation; the card gives no
  // copyright line, so the publisher is credited as the card names it. Used unmodified.
  {
    name: 'pyannote/speaker-diarization-community-1',
    kind: 'model',
    version: 'community-1',
    license: 'CC-BY-4.0',
    copyright: 'pyannote, its publisher on Hugging Face (the model card names no separate copyright holder)',
    homepage: 'https://huggingface.co/pyannote/speaker-diarization-community-1',
    source: 'https://huggingface.co/pyannote/speaker-diarization-community-1',
    licenseUrl: CC_BY_4_URL,
    usedFor: 'Telling voices apart for Label speakers on the transcription pages. It runs on our own GPU server, never in your browser, and only for a transcription that asks for speaker labels.',
    embeddedInExports: false,
    modified: false,
  },
];
