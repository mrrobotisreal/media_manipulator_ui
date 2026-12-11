import React from 'react';
import Link from 'next/link';
import RelatedLinks from '@/components/related-links';
import { getServerT } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';
import { Panel } from '@/components/darkroom/panel';
import { INTRODUCING_SUMRAK } from '@/content/blog/introducing-sumrak';
import { loadArticle } from '@/lib/blog/article-source';
import { readMinutes } from '@/lib/blog/article';
import { Breadcrumbs } from '@/components/seo/breadcrumbs';

const RELATED_LINK_KEYS = ['allTools', 'compressVideo', 'removeExif', 'homepage', 'tutorials', 'howItWorks'] as const;
const RELATED_LINK_HREFS: Record<typeof RELATED_LINK_KEYS[number], string> = {
  allTools: '/tools',
  compressVideo: '/tools/compress-video',
  removeExif: '/tools/remove-exif-metadata',
  homepage: '/',
  tutorials: '/tutorials',
  howItWorks: '/how-it-works',
};

const BlogPage: React.FC<{ locale?: string }> = ({ locale }) => {
  const t = getServerT('interface', locale);
  const loc = locale ?? 'en-US';

  // Long-form posts carry their own English title and excerpt (the body is English everywhere).
  const sumrak = loadArticle(INTRODUCING_SUMRAK.slug);

  const articles: Array<{
    titleKey?: string;
    titleText?: string;
    titleNode?: React.ReactNode;
    excerptKey?: string;
    excerptText?: string;
    readTimeKey?: string;
    readTimeText?: string;
    date: string;
    slug: string;
    english?: boolean;
  }> = [
    {
      titleText: sumrak.title,
      excerptText: INTRODUCING_SUMRAK.excerpt,
      readTimeText: t('blog.post.readTime', { values: { minutes: readMinutes(sumrak) } }),
      date: INTRODUCING_SUMRAK.publishedOn,
      slug: 'introducing-sumrak',
      english: true,
    },
    {
      titleKey: 'blog.articles.videoCompression.title',
      excerptKey: 'blog.articles.videoCompression.excerpt',
      readTimeKey: 'blog.articles.videoCompression.readTime',
      date: '2025-06-13',
      slug: 'video/video-compression-guide',
    },
    {
      titleKey: 'blog.articles.imageOptimization.title',
      excerptKey: 'blog.articles.imageOptimization.excerpt',
      readTimeKey: 'blog.articles.imageOptimization.readTime',
      date: '2025-06-14',
      slug: 'image/image-optimization-guide',
    },
    {
      titleNode: (
        <>
          {t('blog.articles.audioQualityPrefix')}{' '}
          <span className="line-through text-muted-foreground">{t('blog.articles.audioQualityStrike')}</span>{' '}
          {t('blog.articles.audioQualitySuffix')}
        </>
      ),
      excerptKey: 'blog.articles.audioQuality.excerpt',
      readTimeKey: 'blog.articles.audioQuality.readTime',
      date: '2025-06-14',
      slug: 'audio/audio-quality-guide',
    },
  ];

  return (
    <>
      <div className="max-w-[1600px] mx-auto my-2 flex flex-col lg:flex-row gap-6 px-4">
        <aside className="hidden lg:block w-[300px] shrink-0">
          
        </aside>
        <div className="flex-1 min-w-0">
          <Panel level="1">
              <Breadcrumbs path="/blog" locale={locale} />
              <h1 className="text-4xl font-bold mb-8 text-card-foreground">{t('blog.title')}</h1>
              <p className="text-lg text-muted-foreground mb-8" data-section="blog-intro">{t('blog.intro')}</p>

              <div className="grid gap-8" data-section="blog-list">
                {articles.map((article, index) => (
                  <Panel key={index} level="2" as="article" className="lg:p-6 transition-shadow">
                    <h2
                      className="text-2xl font-semibold mb-2 text-card-foreground hover:text-data"
                      {...(article.english ? { lang: 'en', dir: 'ltr' } : {})}
                    >
                      <Link href={localizeHref(`/blog/${article.slug}`, loc)} data-track={`blog.card:${article.slug.split('/').pop()}`}>
                        {article.titleNode ?? article.titleText ?? t(article.titleKey!)}
                      </Link>
                    </h2>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground mb-3">
                      <span>{article.date}</span>
                      <span>•</span>
                      <span>{article.readTimeText ?? t(article.readTimeKey!)}</span>
                    </div>
                    <p className="text-muted-foreground mb-4" {...(article.english ? { lang: 'en', dir: 'ltr' } : {})}>
                      {article.excerptText ?? t(article.excerptKey!)}
                    </p>
                    <Link
                      href={localizeHref(`/blog/${article.slug}`, loc)}
                      data-track={`blog.read:${article.slug.split('/').pop()}`}
                      className="text-data hover:text-data font-medium"
                    >
                      {t('blog.readMore')}
                    </Link>
                  </Panel>
                ))}
              </div>

              <RelatedLinks
                title={t('blog.relatedLinks.title')}
                intro={t('blog.relatedLinks.intro')}
                links={RELATED_LINK_KEYS.map((key) => ({
                  label: t(`blog.relatedLinks.${key}.label`),
                  to: RELATED_LINK_HREFS[key],
                  description: t(`blog.relatedLinks.${key}.description`),
                }))}
              />
            
          </Panel>
        </div>
        <aside className="hidden lg:block w-[300px] shrink-0">
          
        </aside>
      </div>
      </>
  );
};

export default BlogPage;
