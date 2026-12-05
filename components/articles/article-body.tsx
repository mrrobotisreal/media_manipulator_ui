import Image from 'next/image';
import { isValidElement, type ReactNode } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { ArticleMedia } from '@/content/blog/introducing-sumrak';
import { type ArticleSegment, fractionText, headingId, parseFraction } from '@/lib/blog/article';

/**
 * The body of a long-form Markdown post (content/blog/<slug>.md): GFM (tables,
 * strikethrough, code), media inserts as figures, and display formulas. A server component:
 * the Markdown is rendered at build time and ships as HTML. No raw HTML in the source is
 * honoured (react-markdown's default).
 */

/** Plain text of rendered children (for heading anchors). */
function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

const BODY = 'text-lg leading-relaxed text-muted-foreground';

const components: Components = {
  h2: ({ children }) => (
    <h2 id={headingId(textOf(children))} className="scroll-mt-24 pt-6 text-2xl font-semibold text-card-foreground md:text-3xl">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 id={headingId(textOf(children))} className="scroll-mt-24 pt-2 text-xl font-semibold text-card-foreground md:text-2xl">
      {children}
    </h3>
  ),
  p: ({ children }) => <p className={BODY}>{children}</p>,
  strong: ({ children }) => <strong className="font-semibold text-card-foreground">{children}</strong>,
  ul: ({ children }) => <ul className={`list-disc space-y-2 ps-6 ${BODY}`}>{children}</ul>,
  ol: ({ children }) => <ol className={`list-decimal space-y-2 ps-6 ${BODY}`}>{children}</ol>,
  li: ({ children }) => <li className="ps-1">{children}</li>,
  hr: () => <hr className="my-4 border-border" />,
  blockquote: ({ children }) => (
    <blockquote className="space-y-4 rounded-e-lg border-s-4 border-primary bg-muted/50 py-4 ps-5 pe-4 [&_p]:text-base">{children}</blockquote>
  ),
  a: ({ href = '', children }) => (
    <a
      href={href}
      {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="font-medium text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
    >
      {children}
    </a>
  ),
  table: ({ children }) => (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-start text-sm md:text-base">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-muted">{children}</thead>,
  th: ({ children }) => <th className="border-b border-border px-3 py-2 text-start font-semibold text-card-foreground">{children}</th>,
  td: ({ children }) => <td className="border-t border-border px-3 py-2 align-top text-muted-foreground">{children}</td>,
  pre: ({ children }) => (
    <pre dir="ltr" className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-xs leading-relaxed md:text-sm [&>code]:bg-transparent [&>code]:p-0">
      {children}
    </pre>
  ),
  code: ({ children, className }) => (
    <code className={`rounded bg-muted px-1 py-0.5 font-mono text-[0.9em] ${className ?? ''}`}>{children}</code>
  ),
};

function Figure({ item, caption, track }: { item: ArticleMedia; caption: string; track: string }) {
  const portrait = item.height > item.width;
  return (
    <figure className="space-y-3">
      {item.kind === 'video' ? (
        // Poster first, nothing downloads until play, sound on (the captions ask for it).
        // data-track: the MM170 engagement chunk reports play/pause as ui_interaction.
        <video
          src={item.src}
          poster={item.poster}
          width={item.width}
          height={item.height}
          controls
          playsInline
          preload="none"
          aria-label={item.alt}
          data-track={track}
          className={`h-auto w-full rounded-lg border border-border bg-black${portrait ? ' mx-auto max-w-sm' : ''}`}
        />
      ) : (
        <Image
          src={item.src}
          alt={item.alt}
          width={item.width}
          height={item.height}
          sizes="(min-width: 1024px) 768px, 100vw"
          className="h-auto w-full rounded-lg border border-border"
        />
      )}
      {caption && <figcaption className="text-center text-sm text-muted-foreground">{caption}</figcaption>}
    </figure>
  );
}

function Formula({ tex }: { tex: string }) {
  const f = parseFraction(tex);
  if (!f) return <pre className="overflow-x-auto rounded-lg border border-border bg-muted p-4 text-sm">{tex}</pre>;
  return (
    <div role="math" aria-label={fractionText(f)} dir="ltr" className="flex justify-center overflow-x-auto py-2">
      <div aria-hidden className="inline-flex items-center gap-3 font-serif text-xl italic text-card-foreground md:text-2xl">
        <span>{f.lhs}</span>
        <span className="not-italic">=</span>
        <span className="inline-flex flex-col items-center">
          <span className="px-2 pb-1">{f.numerator}</span>
          <span className="w-full border-t-2 border-current px-2 pt-1 text-center">{f.denominator}</span>
        </span>
      </div>
    </div>
  );
}

export function ArticleBody({
  segments,
  media,
  slug,
}: {
  segments: ArticleSegment[];
  media: Record<string, ArticleMedia>;
  /** Post slug, for the videos' data-track names (`blog.video:<slug>:<id>`). */
  slug: string;
}) {
  return (
    <div className="space-y-6">
      {segments.map((segment, i) => {
        if (segment.kind === 'media') {
          const item = media[segment.id];
          return item ? (
            <Figure key={i} item={item} caption={segment.caption} track={`blog.video:${slug}:${segment.id.toLowerCase()}`} />
          ) : null;
        }
        if (segment.kind === 'formula') return <Formula key={i} tex={segment.tex} />;
        return (
          <ReactMarkdown key={i} remarkPlugins={[remarkGfm]} components={components}>
            {segment.text}
          </ReactMarkdown>
        );
      })}
    </div>
  );
}
