// Renders the JSON-LD structured-data blocks for a route as <script> tags in
// the page body. This is a Server Component (no "use client"), so the markup
// is part of the prerendered HTML that crawlers read directly — mirroring the
// behavior the Vite prerender script produced.

import { getSeoForPath, type JsonLd as JsonLdBlock } from '@/lib/seo';
import { breadcrumbListLd, hasBreadcrumbTrail } from '@/lib/breadcrumbs';
import { defaultLocale } from '@/i18n/locales';

/** Render an explicit array of JSON-LD blocks as <script> tags. */
export function JsonLdBlocks({ blocks }: { blocks: JsonLdBlock[] }) {
  if (!blocks.length) return null;
  return (
    <>
      {blocks.map((block, index) => (
        <script
          key={index}
          type="application/ld+json"
          // eslint-disable-next-line react/no-danger
          dangerouslySetInnerHTML={{ __html: JSON.stringify(block) }}
        />
      ))}
    </>
  );
}

/**
 * Render the JSON-LD blocks for a known route (from lib/seo.ts). Growth G5: a route with a visible
 * breadcrumb trail (lib/breadcrumbs.ts) also gets its BreadcrumbList, built from that same trail in
 * the page's language with the locale's own addresses.
 */
export function JsonLd({ path, locale = defaultLocale }: { path: string; locale?: string }) {
  const blocks = getSeoForPath(path).jsonLd;
  return <JsonLdBlocks blocks={hasBreadcrumbTrail(path) ? [...blocks, breadcrumbListLd(path, locale)] : blocks} />;
}

export default JsonLd;
