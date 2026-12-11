/**
 * Server-rendered parts of the `/tools/motion` page (ticket MM48 decision 1):
 * the quick-start guide, the live examples (MM196) and the plan table. All land
 * in the prerendered HTML (crawlable in view-source); the only client island is
 * the launcher.
 *
 * The plan table is built from the public `GET /api/tiers` body by
 * `lib/vector/planTable.ts`, so there is no numeric literal here: a retuned
 * allowance, a format added to a tier or MM49's Pro row show up on the next
 * revalidation with no code change (decisions 1 and 10).
 */
import Link from 'next/link';
import { ArrowUpRight, Check, Info, Minus } from 'lucide-react';

import { localizeHref } from '@/i18n/locales';
import { getServerMetadataT, getServerT, ServerTrans } from '@/lib/i18n/server';
import type { TiersResponse } from '@/lib/auth/accountApi';
import { MOTION_BRAND } from '@/lib/vector/brand';
import { buildPlanTable, PLAN_TABLE_FORMATS, type PlanTable, type RasterCap } from '@/lib/vector/planTable';
import { exampleTrackLabel, templateEditorHref, templateExampleSvg, type Translate } from '@/lib/vector/templateExamples';
import { TEMPLATE_KINDS } from '@/lib/vector/templates';
import { cn } from '@/lib/utils';

type T = ReturnType<typeof getServerT>;
const brand = { values: { brand: MOTION_BRAND } };
const K = 'motionPage';

/**
 * MM188: the "Beta" chip after the page's H1 (passed as `titleBadge`), styled like the editor's
 * chip (`vector-beta-chip`). Motion has no feature switch: it is in beta and open to everyone.
 * The leading space keeps the H1's text "… Editor Beta", not "…EditorBeta", for crawlers and
 * screen readers.
 */
export function MotionBetaChip({ locale }: { locale: string }) {
  const t = getServerT('interface', locale);
  return (
    <>
      {' '}
      <span
        className="ms-1 inline-block whitespace-nowrap rounded-full border border-premium/40 bg-premium/10 px-2.5 py-1 align-middle text-xs font-medium uppercase leading-none tracking-wider text-premium"
        data-testid="motion-beta-chip"
      >
        {t(`${K}.beta`)}
      </span>
    </>
  );
}

/** The four-step guide under the intro (a native <details>, open, like Darkroom's). */
export function MotionGuide({ locale }: { locale: string }) {
  const t = getServerT('interface', locale);
  return (
    <details className="my-4 rounded-lg border border-primary/30 bg-primary/8" open data-testid="motion-guide" data-section="motion-guide">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-semibold text-card-foreground">
        <Info className="h-4 w-4 text-primary" aria-hidden="true" />
        <h2 className="text-base font-semibold">{t(`${K}.guide.summaryTitle`, brand)}</h2>
      </summary>
      <div className="space-y-4 px-4 pb-4 text-sm text-muted-foreground">
        <div>
          <h3 className="font-medium text-card-foreground">{t(`${K}.guide.whatItIsTitle`)}</h3>
          <p>{t(`${K}.guide.whatItIsBody`, brand)}</p>
        </div>
        <div>
          <h3 className="font-medium text-card-foreground">{t(`${K}.guide.stepsTitle`)}</h3>
          <ol className="mt-1 list-decimal space-y-1 ps-5">
            <li>{t(`${K}.guide.step1`)}</li>
            <li>{t(`${K}.guide.step2`)}</li>
            <li>{t(`${K}.guide.step3`)}</li>
            <li>{t(`${K}.guide.step4`)}</li>
          </ol>
        </div>
        <div>
          <h3 className="font-medium text-card-foreground">{t(`${K}.guide.editorTitle`)}</h3>
          <p>{t(`${K}.guide.editorBody`, brand)}</p>
        </div>
      </div>
    </details>
  );
}

/** Names that keep their capital in a sentence (the rest of a label's first word is common). */
const KEEP_CASE = /^(Lottie|Flutter|React|JavaScript|TypeScript)\b/u;

/**
 * A plan-table label as it reads inside a sentence: a leading common word loses its capital
 * ("Animated SVG" → "animated SVG", "Видео MP4" → "видео MP4"); brand names, acronyms and
 * words with a second capital ("React-Komponente", "PNG-Sequenz") stay as they are.
 */
export function inSentence(label: string): string {
  const first = label.split(/[\s/]/u)[0] ?? '';
  if (KEEP_CASE.test(first) || !/^\p{Lu}[\p{Ll}\p{M}]+$/u.test(first)) return label;
  return label.charAt(0).toLocaleLowerCase() + label.slice(1);
}

/** Counted export formats (the plan table's rows without the imports), in its order. */
const EXPORT_FORMATS = PLAN_TABLE_FORMATS.filter((f) => !f.startsWith('import_'));

/**
 * MM196 decision 5: what an example costs to take home, per export kind, from the served
 * /api/tiers body. A static SVG is never counted (`svg_static` is not a countable format). The
 * formats a visitor without an account can export, with that tier's daily number, then the
 * formats a free account adds; every name is the plan table's label and every number is served.
 * With no table (or a tier that exports nothing) the sentence just points at the plan table.
 */
export function examplesFreeNote(data: TiersResponse | null, locale: string): string[] {
  const t = getServerT('interface', locale);
  const limits = (tier: string) => data?.tiers?.find((d) => d.tier === tier)?.limits;
  const formatsOf = (tier: string) => new Set(limits(tier)?.vectorFormats ?? []);
  const list = (fmts: string[]) =>
    new Intl.ListFormat(locale, { type: 'conjunction' }).format(fmts.map((f) => inSentence(t(`${K}.plans.formats.${f}`))));
  const out = [t(`${K}.examples.free.static`)];
  const anon = formatsOf('anonymous');
  const anonFormats = EXPORT_FORMATS.filter((f) => anon.has(f));
  const perDay = limits('anonymous')?.vectorExportsPerDay;
  if (anonFormats.length > 0 && typeof perDay === 'number' && perDay !== 0) {
    out.push(
      perDay < 0
        ? t(`${K}.examples.free.noAccountUnlimited`, { values: { formats: list(anonFormats) } })
        : t(`${K}.examples.free.noAccount`, { values: { formats: list(anonFormats), count: perDay } }),
    );
    const free = formatsOf('free');
    const added = EXPORT_FORMATS.filter((f) => free.has(f) && !anon.has(f));
    if (added.length > 0) out.push(t(`${K}.examples.free.freeAccount`, { values: { formats: list(added) } }));
  }
  out.push(t(`${K}.examples.free.table`));
  return out;
}

/**
 * MM196: six live examples, one per Motion template (decisions 1 to 4). Each is the template
 * applied to a new document and exported by the editor's own animated-SVG (CSS) exporter, here
 * on the server, inlined as SVG: it loops and plays whatever the reduced-motion setting says
 * (the page root carries `.mm-motion-always`). The text inside is the Templates menu's own
 * localized placeholders. "Open in Motion" goes to `/motion/new?template=<kind>`, which starts
 * a new project from the same document. No client code: the link is a plain anchor and the
 * `data-track` click is picked up by the page's delegated listener.
 */
export function MotionExamples({ data, locale }: { data: TiersResponse | null; locale: string }) {
  const t = getServerT('interface', locale);
  // Text inside the SVG never carries translator key markers: the SVG is not scanned, and
  // zero-width markers would change the templates' text-width maths.
  const plain = getServerMetadataT('interface', locale);
  const svgT: Translate = (key, vars) => plain(key, { values: (vars ?? {}) as Record<string, string | number> });
  return (
    // `.mm-motion-always`: the examples play whatever the reduced-motion setting says (decision 2).
    <section className="mm-motion-always mt-12" aria-labelledby="motion-examples-heading" data-testid="motion-examples" data-section="motion-examples">
      <h2 id="motion-examples-heading" className="mb-4 border-b border-edge pb-2 text-xl font-semibold tracking-tight text-card-foreground">
        {t(`${K}.examples.title`)}
      </h2>
      <p className="mb-2 max-w-3xl text-sm text-muted-foreground">{t(`${K}.examples.intro`, brand)}</p>
      <p className="mb-5 max-w-3xl text-sm text-muted-foreground" data-testid="motion-examples-free">
        {examplesFreeNote(data, locale).join(' ')}
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATE_KINDS.map((kind) => {
          const svg = templateExampleSvg(kind, svgT);
          const nameId = `motion-example-${kind}-name`;
          return (
            <li key={kind} className="flex flex-col overflow-hidden rounded-lg border border-edge bg-surface-2/40" data-testid={`motion-example-${kind}`}>
              {svg ? (
                // The editor's stage and transparency checker (components/vector/canvas.tsx), so the
                // example reads as the artboard it opens on. LTR like the editor's canvas.
                <div
                  dir="ltr"
                  aria-hidden="true"
                  className="flex aspect-[4/3] items-center justify-center border-b border-edge bg-[#101216] p-3 [&>svg]:h-full [&>svg]:w-auto [&>svg]:max-w-full [&>svg]:[background:repeating-conic-gradient(#232830_0_25%,#1b1f25_0_50%)_0_0/16px_16px]"
                  data-testid="motion-example-stage"
                  // Trusted markup: our own exporter's output (escaped text, CSS checked for <, &, \).
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ) : null}
              <div className="flex flex-1 flex-col gap-1 p-4">
                <h3 id={nameId} className="font-medium text-card-foreground">
                  {t(`vector.templates.${kind}`)}
                </h3>
                <p className="text-sm text-muted-foreground">{t(`${K}.examples.lines.${kind}`)}</p>
                <div className="mt-auto pt-3">
                  <a
                    href={templateEditorHref(kind)}
                    aria-describedby={nameId}
                    data-track={exampleTrackLabel(kind)}
                    data-testid="motion-example-open"
                    className="inline-flex items-center gap-1.5 rounded-md border border-edge-strong px-3 py-1.5 text-sm font-medium text-card-foreground transition-colors hover:border-primary/60 hover:bg-surface-2"
                  >
                    {t(`${K}.examples.open`, brand)}
                    <ArrowUpRight className="size-3.5 rtl:-scale-x-100" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const count = (n: number, t: T) => (n < 0 ? t(`${K}.plans.values.unlimited`) : `${n}`);

function rasterCapText(cap: RasterCap, t: T): string {
  if (!cap) return t(`${K}.plans.values.notApplicable`);
  const parts = [
    cap.maxHeight > 0 ? t(`${K}.plans.values.capHeight`, { values: { height: cap.maxHeight } }) : '',
    cap.maxFps > 0 ? t(`${K}.plans.values.capFps`, { values: { fps: cap.maxFps } }) : '',
    cap.maxSeconds > 0 ? t(`${K}.plans.values.capSeconds`, { values: { seconds: cap.maxSeconds } }) : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : t(`${K}.plans.values.noCap`);
}

function Mark({ on, t }: { on: boolean; t: T }) {
  return on ? (
    <span className="inline-flex items-center gap-1 text-sm text-success" data-included="true">
      <Check className="size-4" aria-hidden="true" />
      <span className="sr-only">{t(`${K}.plans.values.included`)}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-sm text-muted-foreground" data-included="false">
      <Minus className="size-4" aria-hidden="true" />
      <span className="sr-only">{t(`${K}.plans.values.notIncluded`)}</span>
    </span>
  );
}

function PlanTableView({ table, t }: { table: PlanTable; t: T }) {
  const cols = table.columns;
  const th = 'py-3 pe-4 text-start text-xs font-medium uppercase tracking-wide text-muted-foreground';
  const rowTh = 'py-3 pe-4 text-start text-sm font-normal text-muted-foreground';
  const numeric = (rows: string[]) =>
    rows.map((v, i) => (
      <td key={cols[i].tier} className="num py-3 pe-4 text-sm text-foreground" data-tier={cols[i].tier}>
        {v}
      </td>
    ));
  return (
    // `relative` makes this scroll box the containing block of the cells' sr-only labels (absolutely
    // positioned); without it they escaped it and widened the page at 390 px (MM188).
    <div className="relative overflow-x-auto" data-testid="motion-plan-scroll">
      <table className="w-full min-w-[560px] border-collapse text-start" data-testid="motion-plan-table">
        <caption className="sr-only">{t(`${K}.plans.caption`, brand)}</caption>
        <thead>
          <tr className="border-b border-edge-strong">
            <th scope="col" className={cn(th, 'w-1/3')}>
              {t(`${K}.plans.format`)}
            </th>
            {cols.map((c) => (
              <th key={c.tier} scope="col" className={th} data-tier={c.tier}>
                <span className="flex flex-wrap items-center gap-2">
                  {t(`pricing.tier.${c.tier}`)}
                  {c.tier === 'pro' ? (
                    <span className="rounded-full bg-premium/15 px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-premium" data-testid="motion-pro-chip">
                      {t('pricing.proBadge')}
                    </span>
                  ) : null}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-edge">
            <th scope="row" className={rowTh}>
              {t(`${K}.plans.staticSvg`)}
            </th>
            <td colSpan={cols.length} className="py-3 pe-4 text-sm text-foreground" data-row="svg_static">
              {t(`${K}.plans.staticFree`)}
            </td>
          </tr>
          {table.formats.map((row) => (
            <tr key={row.format} className="border-b border-edge" data-row={row.format}>
              <th scope="row" className={rowTh}>
                {t(`${K}.plans.formats.${row.format}`)}
              </th>
              {row.onNoPlan ? (
                <td colSpan={cols.length} className="py-3 pe-4 text-sm text-muted-foreground" data-coming-soon="true">
                  {t(`${K}.plans.values.comingSoon`)}
                </td>
              ) : (
                row.included.map((on, i) => (
                  <td key={cols[i].tier} className="py-3 pe-4" data-tier={cols[i].tier}>
                    <Mark on={on} t={t} />
                  </td>
                ))
              )}
            </tr>
          ))}
          <tr className="border-b border-edge" data-row="exportsPerDay">
            <th scope="row" className={rowTh}>
              {t(`${K}.plans.rows.exportsPerDay`)}
            </th>
            {numeric(table.exportsPerDay.map((n) => count(n, t)))}
          </tr>
          <tr className="border-b border-edge" data-row="projects">
            <th scope="row" className={rowTh}>
              {t(`${K}.plans.rows.projects`)}
            </th>
            {numeric(
              table.projects.map((n, i) =>
                cols[i].tier === 'anonymous' && n > 0
                  ? t(`${K}.plans.values.localOnly`, { values: { count: n } })
                  : count(n, t),
              ),
            )}
          </tr>
          <tr className="border-b border-edge" data-row="maxDuration">
            <th scope="row" className={rowTh}>
              {t(`${K}.plans.rows.maxDuration`)}
            </th>
            {numeric(
              table.maxDurationSeconds.map((s) =>
                s > 0 ? t(`${K}.plans.values.capSeconds`, { values: { seconds: s } }) : t(`${K}.plans.values.noCap`),
              ),
            )}
          </tr>
          <tr className="last:border-0" data-row="rasterCap">
            <th scope="row" className={rowTh}>
              {t(`${K}.plans.rows.rasterCap`)}
            </th>
            {numeric(table.rasterCap.map((cap) => rasterCapText(cap, t)))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/** The plan section. `data` is the served /api/tiers body, or null when it could not be loaded. */
export function MotionPlans({ data, locale }: { data: TiersResponse | null; locale: string }) {
  const t = getServerT('interface', locale);
  const table = buildPlanTable(data);
  const hasComingSoon = !!table?.formats.some((f) => f.onNoPlan);
  return (
    <section className="mt-12" aria-labelledby="motion-plans-heading" data-testid="motion-plans" data-section="motion-plans">
      <h2 id="motion-plans-heading" className="mb-4 border-b border-edge pb-2 text-xl font-semibold tracking-tight text-card-foreground">
        {t(`${K}.plans.title`)}
      </h2>
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">{t(`${K}.plans.intro`, brand)}</p>
      {table ? (
        <>
          <PlanTableView table={table} t={t} />
          {hasComingSoon ? (
            <p className="mt-3 text-sm text-muted-foreground" data-testid="motion-coming-soon-note">
              {/* MM85: "available on request", with the contact page as the way to ask. */}
              <ServerTrans
                locale={locale}
                i18nKey={`interface:${K}.plans.comingSoonNote`}
                components={{
                  linkContact: (
                    <Link
                      href={localizeHref('/contact', locale)}
                      className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
                    />
                  ),
                }}
              />
            </p>
          ) : null}
          <p className="mt-3 text-sm text-muted-foreground">{t(`${K}.plans.resetNote`)}</p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground" data-testid="motion-plans-unavailable">
          {t(`${K}.plans.unavailable`)}
        </p>
      )}
      <Link
        href={localizeHref('/pricing', locale)}
        data-track="motion.plans:see-pricing"
        className="mt-3 inline-flex text-sm text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
      >
        {t(`${K}.plans.seePlans`)}
      </Link>
    </section>
  );
}
