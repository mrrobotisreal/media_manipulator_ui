/**
 * MM85: the real "last materially changed" date of each core page, for the
 * sitemap's lastModified and nothing else. Hand-maintained: bump a page's date
 * in the same commit that changes what a visitor reads on it (copy, sections,
 * tables), not for refactors or styling. Every date below was read from
 * `git log` on the page's view and its i18n section when MM85 created the file.
 *
 * Tool pages carry their own `lastReviewed` in content/toolPages.ts, blog posts
 * their `dateModified` in lib/blogPosts.ts, tutorials theirs in
 * content/tutorialDates.ts, and /changelog uses its newest entry.
 */
export const PAGE_DATES = {
  // MM85: hero reorder and the longer home prose.
  '/': '2026-10-28',
  // Tool page entry + guide copy (MM26 retention wording).
  '/tools/content-studio': '2026-10-23',
  // MM85: "available on request" wording in the plan table.
  '/tools/motion': '2026-10-28',
  // MM100: Aperture's landing page.
  '/tools/aperture': '2026-11-03',
  // MM111: Medi's launch page.
  '/tools/medi': '2026-11-05',
  // MM85: named founder block.
  '/about': '2026-10-28',
  // MM-M13 thin-page expansion: the job journey, where work runs, failures, Medi and an FAQ.
  '/how-it-works': '2026-11-08',
  // MM-M13 thin-page expansion: data-driven index grouped by goal, newest strip, FAQ.
  '/tutorials': '2026-11-08',
  // MA30: the camera in section 17.2 (Last Updated and the what-changed note, shown on both legal pages);
  // before it, the 2026-12-10 legal wave (MM208 1.16, MM180 1.17, MM221 1.12, MM210 1.13, MM200 section 4).
  '/privacy-policy': '2026-12-11',
  // MA30: the shared Last Updated line and note; MM208 section 6 (AI apps you connect) before it.
  '/terms-of-service': '2026-12-11',
  // MM84: review mode (copy-bar tools first, the rest collapsed) and aliases.
  '/tools': '2026-10-29',
  // MM69 currency toggle.
  '/pricing': '2026-10-26',
  // MM-M13 thin-page expansion: cloning, designing, changing, consent, watermark, privacy, FAQ.
  '/voices': '2026-11-08',
  // MM47 licence entries.
  '/licenses': '2026-10-26',
  // MA26: new page.
  '/delete-account': '2026-11-03',
  // MM85: new page.
  '/contact': '2026-10-28',
} as const satisfies Record<string, string>;

export type DatedPage = keyof typeof PAGE_DATES;

/**
 * MM85: tutorials' publication and last-edit dates from `git log` (first commit
 * of the view; last commit that changed its English text in the view or in
 * interface/articles.json / pages.json `tutorials.tutorials.*`). Rendered in
 * the byline, the TechArticle JSON-LD and the sitemap.
 */
export const TUTORIAL_DATES = {
  '/tutorials/audio/getting-started': { datePublished: '2026-05-17', dateModified: '2026-10-23' },
  '/tutorials/video/getting-started': { datePublished: '2026-05-17', dateModified: '2026-05-24' },
  '/tutorials/image/getting-started': { datePublished: '2026-05-17', dateModified: '2026-10-23' },
  '/tutorials/ai-frame-interpolation': { datePublished: '2026-05-24', dateModified: '2026-05-24' },
  '/tutorials/content-studio': { datePublished: '2026-05-30', dateModified: '2026-10-24' },
  '/tutorials/motion': { datePublished: '2026-10-26', dateModified: '2026-10-26' },
  '/tutorials/aperture': { datePublished: '2026-11-03', dateModified: '2026-11-03' },
  '/tutorials/medi': { datePublished: '2026-11-05', dateModified: '2026-11-08' },
} as const satisfies Record<string, { datePublished: string; dateModified: string }>;

export type TutorialPath = keyof typeof TUTORIAL_DATES;

/**
 * Fallback `lastReviewed` for a tool page that does not set its own: the last
 * commit that changed content/toolPages.ts as a whole (the 2026-10-28 catalog
 * work). MM84 sets `lastReviewed` per page as it rewrites each one.
 */
export const TOOL_PAGES_DEFAULT_REVIEWED = '2026-10-28';
