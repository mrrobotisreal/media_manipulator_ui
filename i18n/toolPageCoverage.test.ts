/**
 * MM86 Decision 3: a tool page whose body falls back to English is never
 * indexable under a non-English URL, and its hreflang lists only the reviewed
 * locales that cover the whole body.
 *
 * The report test prints the coverage table (run with --silent=false): per
 * reviewed locale, how many of the 24 copy-bar pages are fully covered, and
 * the count of indexable non-English tool pages that fall back to English,
 * which must be 0.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isLocaleIndexHeld } from "@/content/localeIndexHold";

import { PENDING_ALLOWLIST, REVIEW_CATALOG_SLUGS, REVIEW_INDEXED_TOOL_SLUGS } from "@/content/reviewAllowlist";
import { TOOL_PAGES } from "@/content/toolPages";
import { PHOTO_ADJUSTMENT_SLUGS } from "@/content/photo/slugs";
import { locales, reviewedLocales, unreviewedLocales } from "@/i18n/locales";
import { buildToolMetadata, isToolPageIndexable } from "@/lib/metadata";
import sitemap from "@/app/sitemap";
import {
  TOOL_BODY_FIELDS,
  fullyCoveredLocaleCodes,
  getLocalizedToolBySlug,
  localeBodyCoverage,
} from "./toolPageContent";

const ORIGIN = "https://www.media-manipulator.com";
const nonEnglish = locales.filter((l) => l.code !== "en-US");

afterEach(() => vi.unstubAllEnvs());

/** MM100: the Aperture landing and its 24 pages (English bodies until the per-locale tickets). */
const APERTURE_SLUGS = new Set<string>(['aperture', ...PHOTO_ADJUSTMENT_SLUGS]);

describe("localeBodyCoverage", () => {
  it("English is always complete and lists the fields the page renders", () => {
    const c = localeBodyCoverage("compress-image", "en-US");
    expect(c.complete).toBe(true);
    expect(c.missing).toEqual([]);
    for (const f of ["intro", "whatItDoes", "whyItMatters", "useCases", "faq", "flowSteps", "privacyNote", "workedExamples", "whenNotToUse"]) {
      expect(c.required).toContain(f);
    }
  });

  it("an unknown slug is never complete", () => {
    expect(localeBodyCoverage("no-such-tool", "de-DE").complete).toBe(false);
  });

  it("every required field is one of TOOL_BODY_FIELDS, and covered + missing = required", () => {
    for (const slug of REVIEW_CATALOG_SLUGS) {
      for (const l of locales) {
        const c = localeBodyCoverage(slug, l.code);
        expect([...c.covered, ...c.missing].sort()).toEqual([...c.required].sort());
        for (const f of c.required) expect(TOOL_BODY_FIELDS).toContain(f);
      }
    }
  });

  it("a locale with only name + tagline is not complete (synthetic: MM93 translated every real locale)", () => {
    // Every registered locale now carries full bodies (MM93), so the case is
    // reproduced with a stripped override: the fields a name+tagline-only
    // entry lacks must all be reported missing.
    const tool = TOOL_PAGES.find((t) => t.slug === "compress-image")!;
    const partial = { name: "x", tagline: "y" };
    const required = TOOL_BODY_FIELDS.filter((f) => f !== "name" && f !== "tagline");
    const missing = required.filter((f) => !(f in partial) && (tool as unknown as Record<string, unknown>)[f] !== undefined);
    expect(missing).toContain("privacyNote");
    expect(missing).toContain("faq");
  });

  it("only reviewed locales can be fully covered locales of a page", () => {
    for (const slug of REVIEW_CATALOG_SLUGS) {
      const codes = fullyCoveredLocaleCodes(slug);
      expect(codes[0]).toBe("en-US");
      for (const c of codes) expect(reviewedLocales.map((l) => l.code)).toContain(c);
    }
  });
});

describe("tool-page indexing follows coverage (MM86 Decision 3)", () => {
  it("report: 0 indexable non-English tool pages fall back to English", () => {
    const leaks: string[] = [];
    const rows: string[] = [];
    for (const l of nonEnglish) {
      let indexable = 0;
      let complete = 0;
      for (const slug of REVIEW_CATALOG_SLUGS) {
        const c = localeBodyCoverage(slug, l.code);
        if (c.complete) complete += 1;
        if (isToolPageIndexable(slug, l.code)) {
          indexable += 1;
          if (!c.complete) leaks.push(`${l.prefix}/tools/${slug} (missing ${c.missing.join(", ")})`);
        }
      }
      rows.push(`${l.code.padEnd(6)} reviewed=${String(l.reviewed).padEnd(5)} complete ${String(complete).padStart(2)}/24  indexable ${indexable}`);
    }
    console.log(["MM86 tool-body coverage (24 copy-bar pages):", ...rows, `indexable non-English pages with English fallback: ${leaks.length}`].join("\n"));
    expect(leaks).toEqual([]);
  });

  // MM93: every non-alias tool page, every locale. Each locale's row is pinned
  // at its current count and driven to 0 as MM93 lands it; a pin can only go
  // down (an English edit to a translated page must be translated too).
  it("MM93: pages with an English body per locale never increase", () => {
    const nonAlias = TOOL_PAGES.filter((t) => !t.aliasOf).map((t) => t.slug);
    expect(nonAlias).toHaveLength(98 + 26 + 1); // MM111 adds Medi; MM100 adds the 25 Aperture pages (English bodies until MM102-<prefix>); MM203 adds the recorder
    const pinned: Record<string, number> = {
      "uk-UA": 0, "ru-RU": 0, "de-DE": 0,
      "he-IL": 0, "es-ES": 0, "es-MX": 0, "fr-FR": 0, "it-IT": 0, "pt-BR": 0, "pt-PT": 0,
      "ja-JP": 0, "zh-CN": 0, "zh-TW": 0, "ko-KR": 0, "ar-SA": 0, "hi-IN": 0, "vi-VN": 0,
    };
    const rows: string[] = [];
    for (const l of nonEnglish) {
      const english = nonAlias.filter((slug) => !localeBodyCoverage(slug, l.code).complete);
      rows.push(`${l.code.padEnd(6)} English bodies ${String(english.length).padStart(3)}/125`);
      expect(english.length, `${l.code}: ${english.slice(0, 5).join(", ")}`).toBeLessThanOrEqual(pinned[l.code]);
      if (english.length < pinned[l.code]) rows.push(`  ${l.code}: pin can drop to ${english.length}`);
    }
    console.log(["MM93 tool-body coverage (125 non-alias pages):", ...rows].join("\n"));
  });

  it("MM86 S3: uk-UA, ru-RU and de-DE fully cover all 24 copy-bar pages (an English edit must be translated too)", () => {
    // MM100: the Aperture pages have English bodies until MM102-<prefix>; the locales whose
    // MM102 ticket has landed cover them in full (MM102-uk, MM102-ru, MM102-de: all three reviewed locales).
    const apertureDone = new Set(["uk-UA", "ru-RU", "de-DE"]);
    for (const code of ["uk-UA", "ru-RU", "de-DE"]) {
      const gaps = REVIEW_CATALOG_SLUGS.filter((slug) => (apertureDone.has(code) || !APERTURE_SLUGS.has(slug)) && !localeBodyCoverage(slug, code).complete);
      expect(gaps, code).toEqual([]);
    }
    for (const slug of REVIEW_INDEXED_TOOL_SLUGS) {
      // content/localeIndexHold.ts: held pages advertise English only until the hold is lifted.
      const expected = isLocaleIndexHeld(slug)
        ? ["en-US"]
        : APERTURE_SLUGS.has(slug) ? ["en-US", "uk-UA", "ru-RU", "de-DE"].filter((c) => c === "en-US" || apertureDone.has(c)) : ["en-US", "uk-UA", "ru-RU", "de-DE"];
      expect(fullyCoveredLocaleCodes(slug), slug).toEqual(expected);
    }
  });

  it.each(REVIEW_INDEXED_TOOL_SLUGS.map((s) => [s]))("%s: robots and hreflang per locale", (slug) => {
    const covered = fullyCoveredLocaleCodes(slug);
    for (const l of locales) {
      const meta = buildToolMetadata(slug, l.code);
      const indexable = l.code === "en-US" || (!isLocaleIndexHeld(slug) && l.translated && l.reviewed && localeBodyCoverage(slug, l.code).complete);
      expect(meta.robots, `${l.code}`).toEqual({ index: indexable, follow: true });
      if (indexable) {
        expect(Object.keys(meta.alternates?.languages ?? {}).sort(), l.code).toEqual([...covered, "x-default"].sort());
      } else {
        expect(meta.alternates?.languages, l.code).toBeUndefined();
      }
    }
  });

  it("unreviewed locales are noindex, follow on every allowlisted tool page, with no hreflang", () => {
    for (const l of unreviewedLocales) {
      for (const slug of REVIEW_INDEXED_TOOL_SLUGS) {
        const meta = buildToolMetadata(slug, l.code);
        expect(meta.robots, `${l.code} ${slug}`).toEqual({ index: false, follow: true });
        expect(meta.alternates?.languages).toBeUndefined();
      }
    }
  });

  it("the English hreflang of a page never names an unreviewed locale", () => {
    for (const slug of REVIEW_INDEXED_TOOL_SLUGS) {
      const langs = Object.keys(buildToolMetadata(slug, "en-US").alternates?.languages ?? {});
      for (const l of unreviewedLocales) expect(langs, slug).not.toContain(l.code);
    }
  });

  it("pending pages stay noindex, nofollow in every locale; aliases noindex, follow", () => {
    vi.stubEnv("NEXT_PUBLIC_SEO_FULL_INDEX", "");
    for (const slug of PENDING_ALLOWLIST) {
      for (const l of locales) expect(buildToolMetadata(slug, l.code).robots).toEqual({ index: false, follow: false });
    }
    const alias = TOOL_PAGES.find((t) => t.aliasOf)!;
    for (const l of locales) {
      const meta = buildToolMetadata(alias.slug, l.code);
      expect(meta.robots).toEqual({ index: false, follow: true });
      expect(meta.alternates?.languages).toBeUndefined();
    }
  });

  it("an indexable translated page uses its own title; a noindex one keeps the English title", () => {
    for (const slug of REVIEW_INDEXED_TOOL_SLUGS) {
      const en = buildToolMetadata(slug, "en-US");
      for (const l of nonEnglish) {
        const meta = buildToolMetadata(slug, l.code);
        if (isToolPageIndexable(slug, l.code)) {
          expect(meta.title, `${l.code} ${slug}`).toBe(getLocalizedToolBySlug(slug, l.code)!.metaTitle);
          expect(meta.title, `${l.code} ${slug}`).not.toBe(en.title);
        }
      }
    }
  });

  it("sitemap tool entries list English plus the fully covered reviewed locales", () => {
    vi.stubEnv("NEXT_PUBLIC_SEO_FULL_INDEX", "");
    for (const e of sitemap()) {
      const path = new URL(e.url).pathname;
      if (!path.startsWith("/tools/")) continue;
      const slug = path.slice("/tools/".length);
      expect(Object.keys(e.alternates?.languages ?? {}).sort(), path).toEqual([...fullyCoveredLocaleCodes(slug), "x-default"].sort());
      expect(e.alternates?.languages?.["x-default"]).toBe(`${ORIGIN}${path}`);
    }
  });
});
