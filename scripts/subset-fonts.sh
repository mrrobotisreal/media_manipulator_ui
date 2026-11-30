#!/usr/bin/env bash
# MM159: rebuild the self-hosted site fonts in app/fonts/ (loaded by lib/fonts.ts).
#
# Inputs are the official upstream releases (both SIL OFL 1.1):
#   Inter 4.1          https://github.com/rsms/inter/releases/tag/v4.1
#                      -> web/InterVariable.woff2 (axes opsz 14-32, wght 100-900)
#   JetBrains Mono 2.211 https://github.com/JetBrains/JetBrainsMono/blob/31d1e438912632d8dcd8a2ea68ce63c3c401506e/fonts/variable/JetBrainsMono%5Bwght%5D.ttf
#                      (wght 100-800; sha1 bef242b36d905170007caed53cd6a07775dbfb82)
#
# Why JetBrains Mono 2.211 and not the newest release (2.304): 2.211 is the
# exact upstream commit Google Fonts serves (google/fonts pins the same file,
# byte for byte). 2.304 redrew most digits and letters, which visibly changed
# every number on the site; MM159 must not change how the site looks.
#
# Output mirrors what Google Fonts served the old next/font/google setup: the
# same 7 unicode-range subsets (6 for JetBrains Mono, which has no greek-ext),
# Inter pinned to opsz 14 with wght 100-900, JetBrains Mono cut to wght
# 400-800 (Google's range for a 400 + 500 request), and only the OpenType features Google kept (Inter's tnum for the
# tabular-nums utilities, calt, frac, ...). Hinting is dropped, as Google does.
#
# Needs fonttools + brotli (`pip install fonttools brotli`).
# Usage: scripts/subset-fonts.sh <InterVariable.woff2> <JetBrainsMono[wght].ttf>
set -euo pipefail
# Fixed head.modified so reruns are byte-identical.
export SOURCE_DATE_EPOCH=${SOURCE_DATE_EPOCH:-1732579200}

INTER_SRC=$1
MONO_SRC=$2
OUT="$(cd "$(dirname "$0")/.." && pwd)/app/fonts"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Same ranges as lib/fonts.ts (and Google's css2 response).
SUBSETS=(latin latin-ext cyrillic cyrillic-ext greek greek-ext vietnamese)
range() {
  case $1 in
    latin) echo 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' ;;
    latin-ext) echo 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF' ;;
    cyrillic) echo 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' ;;
    cyrillic-ext) echo 'U+0460-052F,U+1C80-1C8A,U+20B4,U+2DE0-2DFF,U+A640-A69F,U+FE2E-FE2F' ;;
    greek) echo 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF' ;;
    greek-ext) echo 'U+1F00-1FFF' ;;
    vietnamese) echo 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB' ;;
  esac
}

fonttools varLib.instancer "$INTER_SRC" opsz=14 -q -o "$TMP/inter.ttf"
fonttools varLib.instancer "$MONO_SRC" wght=400:800 -q -o "$TMP/mono.ttf"

# --glyph-names keeps the post table's names: without them (post format 3)
# Chromium on macOS rasterises the same outlines differently (MM159 pixel diff).
COMMON=(--flavor=woff2 --name-IDs='*' --name-legacy --name-languages='*' --notdef-outline --no-hinting --desubroutinize --glyph-names)
for s in "${SUBSETS[@]}"; do
  pyftsubset "$TMP/inter.ttf" --unicodes="$(range "$s")" "${COMMON[@]}" \
    --layout-features='calt,ccmp,dnom,frac,locl,numr,pnum,tnum,kern,mark,mkmk' \
    --output-file="$OUT/inter-$s.woff2"
  [ "$s" = greek-ext ] && continue
  pyftsubset "$TMP/mono.ttf" --unicodes="$(range "$s")" "${COMMON[@]}" \
    --layout-features='calt,ccmp,frac,locl,mark' \
    --output-file="$OUT/jetbrains-mono-$s.woff2"
done
ls -l "$OUT"/*.woff2
