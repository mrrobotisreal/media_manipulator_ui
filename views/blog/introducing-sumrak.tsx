import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import ContentReadTracker from '@/components/analytics/content-read-tracker';
import { Panel } from '@/components/darkroom/panel';
import { ArticleBody } from '@/components/articles/article-body';
import { formatArticleDate } from '@/components/articles/article-byline';
import { INTRODUCING_SUMRAK as POST } from '@/content/blog/introducing-sumrak';
import { readMinutes, type ParsedArticle } from '@/lib/blog/article';
import { getServerT } from '@/lib/i18n/server';
import { FOUNDER_NAME } from '@/lib/seo';
import { localizeHref } from '@/i18n/locales';
import { Breadcrumbs } from '@/components/seo/breadcrumbs';

const BACK_LINK =
  'inline-flex items-center gap-2 text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary font-medium text-sm transition-colors';
const X_LINK = 'text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary';

/**
 * "Introducing: Сумрак (Sumrak)": Mitch's X Article, hosted in full. The body is his English
 * text in every locale (content/blog/introducing-sumrak.md, marked lang="en"); the chrome around
 * it (back link, byline, read time, the X link and the English-only note) is localized.
 */
const IntroducingSumrak: React.FC<{ locale?: string; article: ParsedArticle }> = ({ locale, article }) => {
  const loc = locale ?? 'en-US';
  const t = getServerT('interface', loc);
  const english = loc.startsWith('en');
  const date = formatArticleDate(POST.publishedOn, loc);

  return (
    <>
      {/* content_read_progress at 25/50/75, content_read_completed at >=90% scroll AND >=15s active. */}
      <ContentReadTracker slug={POST.slug} contentType="blog" />
      <div className="max-w-[1600px] mx-auto my-2 flex flex-col lg:flex-row gap-6 px-4">
        <aside className="hidden lg:block w-[300px] shrink-0" />
        <div className="flex-1 min-w-0">
          <Panel level="1">
            <article>
              <Breadcrumbs path="/blog/introducing-sumrak" locale={locale} />
              <div className="mb-4">
                <Link href={localizeHref('/blog', loc)} data-track="blog.nav:back" className={BACK_LINK}>
                  {t('blog.post.backToBlog')}
                </Link>
              </div>

              <header data-section="blog-header" className="mx-auto max-w-3xl space-y-6">
                <Image
                  src={POST.cover.src}
                  alt={POST.cover.alt}
                  width={POST.cover.width}
                  height={POST.cover.height}
                  priority
                  sizes="(min-width: 1024px) 768px, 100vw"
                  className="h-auto w-full rounded-lg border border-border"
                />
                <h1 lang="en" dir="ltr" className="text-3xl font-bold leading-tight text-card-foreground md:text-4xl">
                  {article.title}
                </h1>
                <div className="flex items-center gap-3">
                  <Image src="/ProfilePic.webp" alt="" width={40} height={40} className="size-10 rounded-full border border-edge object-cover" />
                  <div className="text-sm">
                    <p className="font-medium text-card-foreground">
                      <Link href={localizeHref('/about', loc)} rel="author" className="hover:underline">
                        {t('articleMeta.byline', { values: { name: FOUNDER_NAME } })}
                      </Link>
                    </p>
                    <p className="text-muted-foreground">
                      <time dateTime={POST.publishedOn}>{date}</time>
                      {' · '}
                      {t('blog.post.readTime', { values: { minutes: readMinutes(article) } })}
                      {' · '}
                      <a
                        href={POST.original.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-track="blog.post:original-x-top"
                        className={X_LINK}
                      >
                        {t('blog.post.originalOnX')}
                      </a>
                    </p>
                  </div>
                </div>
                {!english && (
                  <p className="rounded-lg border border-border bg-muted/50 px-4 py-2 text-sm text-muted-foreground" data-testid="english-only-note">
                    {t('blog.post.englishOnly')}
                  </p>
                )}
                <hr className="border-border" />
              </header>

              <div lang="en" dir="ltr" className="mx-auto mt-8 max-w-3xl" data-section="blog-article">
                <ArticleBody segments={article.segments} media={POST.media} slug={POST.slug} />
              </div>

              <footer
                className="mx-auto mt-10 flex max-w-3xl flex-col gap-3 border-t border-border pt-6 text-sm text-muted-foreground sm:flex-row sm:justify-between"
                data-section="blog-footer"
              >
                <span>
                  {t('blog.post.originalOnX')} · <time dateTime={POST.publishedOn}>{date}</time> ·{' '}
                  <a
                    href={POST.original.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-track="blog.post:original-x-footer"
                    className={X_LINK}
                  >
                    {t('blog.post.readOnX')}
                  </a>
                </span>
                <Link href={localizeHref('/blog', loc)} data-track="blog.nav:back-footer" className={BACK_LINK}>
                  {t('blog.post.backToBlog')}
                </Link>
              </footer>
            </article>
          </Panel>
        </div>
        <aside className="hidden lg:block w-[300px] shrink-0" />
      </div>
    </>
  );
};

export default IntroducingSumrak;
