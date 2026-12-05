import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArticle, type ParsedArticle } from './article';

/**
 * The raw Markdown of a long-form post (content/blog/<slug>.md). Server and build time only:
 * the post pages are `force-static`, so this runs during `next build`, never per request.
 */
export function readArticleSource(slug: string, root = process.cwd()): string {
  return readFileSync(join(root, 'content', 'blog', `${slug}.md`), 'utf8');
}

/** The parsed body of a long-form post. */
export const loadArticle = (slug: string, root?: string): ParsedArticle => parseArticle(readArticleSource(slug, root));
