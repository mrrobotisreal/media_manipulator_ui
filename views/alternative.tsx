// MM175: one comparison page, `/alternatives/<slug>` (content/alternatives.ts).
//
// A React Server Component, ISR like /pricing: our limits and prices are filled from
// GET /api/tiers at build/revalidate time (lib/alternatives/live.ts), so the prerendered
// HTML carries the real numbers and no literal. English only, no ads, no embedded tool:
// the one primary action opens the tool page, and a `tools` block (MM187) links the other tool
// pages a comparison talks about. The only motion is the hero's status board (its lamps, CSS
// keyframes in app/globals.css), which runs whatever prefers-reduced-motion says (the root
// carries .mm-motion-always).

import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import {
  paraCites,
  paraCopy,
  type AlternativeBlock,
  type AlternativePage,
  type AlternativeSource,
  type Para,
} from '@/content/alternatives';
import { resolveCopy, type Copy, type LiveContext } from '@/lib/alternatives/live';
import { cn } from '@/lib/utils';

const LINK =
  'text-primary underline decoration-primary/40 underline-offset-4 transition-colors hover:decoration-primary';

/** "9 December 2026" from YYYY-MM-DD, independent of the server's time zone. */
export function formatReadDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

type Numbering = Map<string, number>;

/** Footnote numbers in order of first citation, so [1] is the first source a reader meets. */
function sourceNumbering(page: AlternativePage, paras: Para[]): Numbering {
  const order: Numbering = new Map();
  for (const para of paras) {
    for (const id of paraCites(para)) if (!order.has(id)) order.set(id, order.size + 1);
  }
  for (const s of page.sources) if (!order.has(s.id)) order.set(s.id, order.size + 1);
  return order;
}

function Cites({ ids, numbering }: { ids: readonly string[]; numbering: Numbering }) {
  if (!ids.length) return null;
  const sorted = [...ids].sort((a, b) => (numbering.get(a) ?? 0) - (numbering.get(b) ?? 0));
  return (
    <sup className="ms-0.5 whitespace-nowrap text-[0.7em] font-medium">
      {sorted.map((id, i) => (
        <span key={id}>
          {i > 0 ? <span aria-hidden="true">,</span> : null}
          <a href={`#source-${id}`} className="num text-data no-underline hover:underline" aria-label={`Source ${numbering.get(id)}`}>
            [{numbering.get(id)}]
          </a>
        </span>
      ))}
    </sup>
  );
}

function Text({ para, ctx, numbering }: { para: Para; ctx: LiveContext; numbering: Numbering }) {
  return (
    <>
      {resolveCopy(paraCopy(para), ctx)}
      <Cites ids={paraCites(para)} numbering={numbering} />
    </>
  );
}

function ToolAction({ page, label, note, ctx, area }: { page: AlternativePage; label: string; note: Copy; ctx: LiveContext; area: string }) {
  return (
    <div className="flex flex-col items-start gap-2">
      <Link
        href={`/tools/${page.toolSlug}`}
        data-track="alt.cta:open-tool"
        data-track-value={area}
        data-testid={`alt-cta-${area}`}
        className="group inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_10px_24px_-14px_var(--accent-primary)] transition-[background-color,box-shadow,transform] duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:bg-[var(--accent-primary-hover)] active:translate-y-px"
      >
        {label}
        <ArrowRight
          aria-hidden="true"
          className="size-4 transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:translate-x-0.5"
        />
      </Link>
      <p className="text-xs text-muted-foreground">{resolveCopy(note, ctx)}</p>
    </div>
  );
}

function StatusBoard({ page, ctx, numbering }: { page: AlternativePage; ctx: LiveContext; numbering: Numbering }) {
  return (
    <Panel level="2" className="mm-alt-board" data-section="alt-status">
      <ul className="grid gap-0">
        {page.readout.map((row) => (
          <li
            key={row.label}
            data-state={row.state}
            className="mm-alt-row grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b border-edge py-4 first:pt-1 last:border-0 last:pb-1"
          >
            <span aria-hidden="true" className="mm-alt-lamp mt-1.5" />
            <div className="min-w-0">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span className="text-sm font-semibold text-card-foreground">{row.label}</span>
                <span
                  className={cn(
                    'num text-xs uppercase tracking-[0.08em]',
                    row.state === 'open' ? 'text-data' : row.state === 'limited' ? 'text-premium' : 'text-muted-foreground',
                  )}
                >
                  {row.value}
                </span>
              </p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                <Text para={row.detail} ctx={ctx} numbering={numbering} />
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Block({
  block,
  page,
  ctx,
  numbering,
}: {
  block: AlternativeBlock;
  page: AlternativePage;
  ctx: LiveContext;
  numbering: Numbering;
}) {
  if (block.kind === 'timeline') {
    return (
      <ol aria-label={block.label} className="mt-6 grid gap-0 border-s border-edge-strong ps-5">
        {block.events.map((e) => (
          <li key={e.dateTime} className="relative pb-5 last:pb-0">
            <span aria-hidden="true" className="absolute -start-[1.6rem] top-1.5 size-2.5 rounded-full border border-edge-strong bg-surface-2" />
            <time dateTime={e.dateTime} className="num block text-xs text-muted-foreground">
              {e.when}
            </time>
            <p className="mt-0.5 text-card-foreground">
              <Text para={e.text} ctx={ctx} numbering={numbering} />
            </p>
          </li>
        ))}
      </ol>
    );
  }
  if (block.kind === 'terms') {
    return (
      <dl className="mt-5 grid gap-0">
        {block.items.map((item) => (
          <div key={item.term} className="grid gap-1 border-b border-edge py-4 first:pt-0 last:border-0 sm:grid-cols-[13rem_1fr] sm:gap-6">
            <dt className="font-semibold text-card-foreground">{item.term}</dt>
            <dd className="text-muted-foreground">
              <Text para={item.body} ctx={ctx} numbering={numbering} />
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  if (block.kind === 'comparison') {
    return (
      <div className="mt-6 overflow-hidden rounded-lg border border-edge">
        <table className="w-full border-collapse text-sm" data-testid="alt-comparison">
          <caption className="sr-only">{block.caption}</caption>
          <thead className="hidden bg-surface-2 md:table-header-group">
            <tr>
              <th scope="col" className="w-[22%] px-4 py-3 text-start font-medium text-muted-foreground">
                <span className="sr-only">Feature</span>
              </th>
              <th scope="col" className="w-[39%] px-4 py-3 text-start font-semibold text-muted-foreground">
                {block.columns.them}
              </th>
              <th scope="col" className="w-[39%] border-s border-edge px-4 py-3 text-start font-semibold text-data">
                {block.columns.us}
              </th>
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row) => (
              <tr key={row.label} className="grid border-t border-edge first:border-t-0 md:table-row md:first:border-t">
                <th scope="row" className="bg-surface-2/60 px-4 pt-3 pb-1 text-start font-semibold text-card-foreground md:bg-transparent md:py-3 md:align-top">
                  {row.label}
                </th>
                <td className="px-4 py-1.5 text-muted-foreground md:py-3 md:align-top">
                  <span className="me-1.5 text-xs font-medium uppercase tracking-[0.06em] text-text-subtle md:hidden">
                    {page.competitor}:
                  </span>
                  <Text para={row.them} ctx={ctx} numbering={numbering} />
                </td>
                <td className="px-4 pt-1.5 pb-3 text-card-foreground md:border-s md:border-edge md:bg-data/5 md:py-3 md:align-top">
                  <span className="me-1.5 text-xs font-medium uppercase tracking-[0.06em] text-data md:hidden">Here:</span>
                  <Text para={row.us} ctx={ctx} numbering={numbering} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (block.kind === 'tools') {
    return (
      <ul className="mt-6 grid gap-3 sm:grid-cols-2" data-testid="alt-tools">
        {block.items.map((item) => (
          <li key={item.toolSlug} className="flex flex-col gap-1.5 rounded-lg border border-edge bg-surface-2/40 p-4">
            <Link
              href={`/tools/${item.toolSlug}`}
              data-track="alt.tool:open"
              data-track-value={item.toolSlug.slice(0, 32)}
              className={cn(LINK, 'group inline-flex w-fit items-center gap-1.5 font-semibold')}
            >
              {item.label}
              <ArrowRight
                aria-hidden="true"
                className="size-3.5 transition-transform duration-[var(--dur-base)] ease-[var(--ease-instrument)] group-hover:translate-x-0.5"
              />
            </Link>
            <p className="text-sm leading-relaxed text-muted-foreground">
              <Text para={item.body} ctx={ctx} numbering={numbering} />
            </p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ol className="mt-6 grid gap-4 md:grid-cols-3">
      {block.steps.map((step, i) => (
        <li key={step.title} className="flex flex-col gap-2 rounded-lg border border-edge bg-surface-2/40 p-4">
          <span aria-hidden="true" className="num grid size-7 place-items-center rounded-full border border-primary/40 bg-primary/10 text-xs text-primary">
            {i + 1}
          </span>
          <h3 className="font-semibold text-card-foreground">
            {step.linksToTool ? (
              <Link href={`/tools/${page.toolSlug}`} data-track="alt.cta:open-tool" data-track-value="steps" className={LINK}>
                {step.title}
              </Link>
            ) : (
              step.title
            )}
          </h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            <Text para={step.body} ctx={ctx} numbering={numbering} />
          </p>
        </li>
      ))}
    </ol>
  );
}

function SourceList({ sources, numbering }: { sources: AlternativeSource[]; numbering: Numbering }) {
  const ordered = [...sources].sort((a, b) => (numbering.get(a.id) ?? 0) - (numbering.get(b.id) ?? 0));
  return (
    <ol className="mt-4 grid gap-2 text-sm">
      {ordered.map((s) => (
        <li key={s.id} id={`source-${s.id}`} className="grid scroll-mt-24 grid-cols-[2.25rem_1fr] gap-1">
          <span className="num text-data">[{numbering.get(s.id)}]</span>
          <span className="min-w-0 text-muted-foreground">
            {s.publisher}:{' '}
            <a href={s.href} rel="nofollow noopener noreferrer" target="_blank" className={cn(LINK, 'break-words')}>
              {s.title}
              <ArrowUpRight aria-hidden="true" className="ms-0.5 inline size-3.5 align-[-0.1em]" />
            </a>
            . Read on <time dateTime={s.read}>{formatReadDate(s.read)}</time>.
          </span>
        </li>
      ))}
    </ol>
  );
}

export function AlternativeView({ page, ctx }: { page: AlternativePage; ctx: LiveContext }) {
  const allParas: Para[] = [page.lede, ...page.readout.map((r) => r.detail)];
  for (const section of page.sections) {
    allParas.push(...(section.paragraphs ?? []));
    const b = section.block;
    if (b?.kind === 'timeline') allParas.push(...b.events.map((e) => e.text));
    if (b?.kind === 'terms') allParas.push(...b.items.map((i) => i.body));
    if (b?.kind === 'comparison') allParas.push(...b.rows.flatMap((r) => [r.them, r.us]));
    if (b?.kind === 'steps') allParas.push(...b.steps.map((s) => s.body));
    if (b?.kind === 'tools') allParas.push(...b.items.map((i) => i.body));
  }
  allParas.push(...page.faq.map((f) => f.answer));
  const numbering = sourceNumbering(page, allParas);

  return (
    <div className="mm-motion-always mx-auto my-2 max-w-[1100px] px-4" data-testid="alternative-page" data-alternative={page.slug}>
      <Panel level="1">
        <article className="mx-auto max-w-[68rem]">
          <section aria-labelledby="alt-headline" className="grid gap-8 pb-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center lg:gap-12" data-section="alt-hero">
            <div className="flex flex-col gap-5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-data">{page.kicker}</p>
              <h1
                id="alt-headline"
                className="text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-balance text-card-foreground sm:text-[2.75rem]"
              >
                {page.h1}
              </h1>
              <p className="max-w-[60ch] text-base leading-relaxed text-muted-foreground sm:text-lg">
                <Text para={page.lede} ctx={ctx} numbering={numbering} />
              </p>
              <ToolAction page={page} label={page.cta.label} note={page.cta.note} ctx={ctx} area="hero" />
            </div>
            <StatusBoard page={page} ctx={ctx} numbering={numbering} />
          </section>

          {page.sections.map((section) => (
            <section
              key={section.id}
              aria-labelledby={`alt-${section.id}`}
              className="border-t border-edge py-10"
              data-section={`alt-${section.id}`}
            >
              <h2 id={`alt-${section.id}`} className="text-2xl font-semibold tracking-[-0.02em] text-balance text-card-foreground">
                {section.heading}
              </h2>
              {section.paragraphs?.length ? (
                <div className="mt-4 flex max-w-[68ch] flex-col gap-4 leading-relaxed text-card-foreground">
                  {section.paragraphs.map((p, i) => (
                    <p key={i}>
                      <Text para={p} ctx={ctx} numbering={numbering} />
                    </p>
                  ))}
                </div>
              ) : null}
              {section.block ? <Block block={section.block} page={page} ctx={ctx} numbering={numbering} /> : null}
            </section>
          ))}

          <section aria-labelledby="alt-faq" className="border-t border-edge py-10" data-section="alt-faq">
            <h2 id="alt-faq" className="text-2xl font-semibold tracking-[-0.02em] text-card-foreground">
              Questions people ask
            </h2>
            <div className="mt-6 grid gap-0">
              {page.faq.map((item) => (
                <div key={item.question} className="grid gap-1.5 border-b border-edge py-5 first:pt-0 last:border-0 md:grid-cols-[18rem_1fr] md:gap-8">
                  <h3 className="font-semibold text-card-foreground">{item.question}</h3>
                  <p className="leading-relaxed text-muted-foreground">
                    <Text para={item.answer} ctx={ctx} numbering={numbering} />
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="alt-final" className="border-t border-edge py-10" data-section="alt-final">
            <div className="flex flex-col gap-6 rounded-lg border border-edge-strong bg-surface-2/50 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
              <h2 id="alt-final" className="max-w-[36ch] text-xl font-semibold tracking-[-0.02em] text-card-foreground">
                {page.closing}
              </h2>
              <ToolAction page={page} label={page.cta.label} note={page.cta.note} ctx={ctx} area="final" />
            </div>
          </section>

          <footer className="border-t border-edge pt-8" data-section="alt-sources">
            <h2 className="text-base font-semibold text-card-foreground">Sources</h2>
            <SourceList sources={page.sources} numbering={numbering} />
            <p className="mt-6 max-w-[68ch] text-xs leading-relaxed text-text-subtle" data-testid="alt-disclaimer">
              {page.disclaimer} Written on <time dateTime={page.written}>{formatReadDate(page.written)}</time>.
            </p>
          </footer>
        </article>
      </Panel>
    </div>
  );
}

export default AlternativeView;
