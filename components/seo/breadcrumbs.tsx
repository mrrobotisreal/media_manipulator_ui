// Growth G5 (docs/growth/03-seo-spec.md §4.4): the visible breadcrumb trail of the 18 routes that
// emit BreadcrumbList data. A Server Component (no "use client"): the trail is in the prerendered
// HTML and adds no client JavaScript. Same markup as the tool page's trail
// (components/tools/tool-landing-page.tsx); `data-breadcrumb` is what `npm run audit:seo` check 7
// finds it by, whatever the language of its aria-label.

import Link from 'next/link';
import { breadcrumbTrail } from '@/lib/breadcrumbs';
import { defaultLocale } from '@/i18n/locales';
import { getServerT } from '@/lib/i18n/server';
import { cn } from '@/lib/utils';

export function Breadcrumbs({ path, locale = defaultLocale, className }: { path: string; locale?: string; className?: string }) {
  const t = getServerT('interface', locale);
  const items = breadcrumbTrail(path, locale);
  const last = items.length - 1;
  return (
    <nav aria-label={t('toolLandingPage.breadcrumbAriaLabel')} data-breadcrumb="" className={cn('not-prose text-sm text-muted-foreground mb-4', className)}>
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, i) => [
          i > 0 ? (
            <li key={`sep-${i}`} aria-hidden="true">
              /
            </li>
          ) : null,
          i === last ? (
            <li key={item.href} aria-current="page" className="min-w-0 text-card-foreground" lang={item.lang} dir={item.lang ? 'auto' : undefined}>
              {item.struck ? (
                <>
                  {item.struck.before} <span className="line-through text-muted-foreground">{item.struck.word}</span> {item.struck.after}
                </>
              ) : (
                item.name
              )}
            </li>
          ) : (
            <li key={item.href}>
              <Link href={item.href} className="hover:text-card-foreground transition-colors">
                {item.name}
              </Link>
            </li>
          ),
        ])}
      </ol>
    </nav>
  );
}

export default Breadcrumbs;
