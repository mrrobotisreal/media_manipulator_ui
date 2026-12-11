import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JsonLdBlocks } from '@/components/seo/json-ld';
import { breadcrumbListLd } from '@/lib/breadcrumbs';
import { getBlogPost, blogPostMetadata, blogPostJsonLd } from '@/lib/blogPosts';
import { loadArticle } from '@/lib/blog/article-source';
import IntroducingSumrak from '@/views/blog/introducing-sumrak';
import { resolveLangParam } from '@/lib/i18n/routeLocale';

const PATH = '/blog/introducing-sumrak';
const post = getBlogPost(PATH)!;

type PageParams = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  return blogPostMetadata(post, resolveLangParam(lang));
}

export default async function Page({ params }: PageParams) {
  const { lang } = await params;
  const locale = resolveLangParam(lang);
  if (!post) notFound();
  // Read at build time (the locale tree is prerendered by the [lang] layout's static params).
  const article = loadArticle('introducing-sumrak');
  return (
    <>
      <JsonLdBlocks blocks={[...blogPostJsonLd(post), breadcrumbListLd(post.path, locale)]} />
      <IntroducingSumrak locale={locale} article={article} />
    </>
  );
}
