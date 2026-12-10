import * as React from 'react';
import Link from 'next/link';
import { Cpu, MessageSquareText, Trash2, type LucideIcon } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { MagicCard } from '@/components/magicui/magic-card';
import { getServerT, ServerTrans } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';

/** The anchor the upload boxes and the Medi section link to (MM193 decision 1). */
export const YOUR_FILES_ID = 'your-files';

export interface YourFilesRow {
  tool: string;
  examples: string;
  uploaded: string;
  where: string;
  others: string;
  deleted: string;
}

/** The four columns, in order. `tool` is the row header. */
export const YOUR_FILES_COLUMNS = ['uploaded', 'where', 'others', 'deleted'] as const;

const NOTE_ICONS: Record<'gpu' | 'deletion' | 'medi', LucideIcon> = { gpu: Cpu, deletion: Trash2, medi: MessageSquareText };

/**
 * MM193: "What happens to your file". One table, one row per kind of tool: what is uploaded,
 * where the work runs, who else receives anything, and when it is deleted. Every cell is proved
 * from the code or the Privacy Policy (docs/evidence/mm193-your-files-proof-2026-12-10.md, in
 * the private docs repo); the policy is the authority.
 *
 * Wide screens get a real table with sticky row headers. Below `lg` each row becomes a stacked
 * block (tool name, then the four facts with their column names), so a phone never scrolls
 * sideways. The markup is one table in both cases: the column names on phones are the same
 * strings, hidden from assistive tech because the header cells already name each cell.
 */
export function YourFilesSection({ locale }: { locale?: string }) {
  const loc = locale ?? 'en-US';
  const t = getServerT('interface', loc);
  const rows = t('howItWorks.yourFiles.rows', { returnObjects: true }) as YourFilesRow[];
  const column = (key: (typeof YOUR_FILES_COLUMNS)[number] | 'tool') => t(`howItWorks.yourFiles.columns.${key}`);
  const link = 'text-primary underline decoration-primary/40 underline-offset-2 hover:text-[var(--accent-primary-hover)] hover:decoration-primary';

  return (
    <Panel
      level="2"
      as="section"
      id={YOUR_FILES_ID}
      aria-labelledby={`${YOUR_FILES_ID}-title`}
      data-section="how-your-files"
      data-testid="how-your-files"
      className="scroll-mt-24"
    >
      <h2 id={`${YOUR_FILES_ID}-title`} className="mb-2 text-2xl font-semibold text-card-foreground">
        {t('howItWorks.yourFiles.title')}
      </h2>
      <p className="mb-6 max-w-[72ch] text-muted-foreground">{t('howItWorks.yourFiles.intro')}</p>

      <div className="overflow-hidden rounded-lg border border-edge">
        <table className="w-full border-collapse text-sm" data-testid="your-files-table">
          <caption className="sr-only">{t('howItWorks.yourFiles.caption')}</caption>
          <thead className="hidden bg-surface-2 lg:table-header-group">
            <tr>
              <th scope="col" className="w-[16%] px-4 py-3 text-start align-bottom font-semibold text-card-foreground">
                {column('tool')}
              </th>
              {YOUR_FILES_COLUMNS.map((key) => (
                <th key={key} scope="col" className="w-[21%] border-s border-edge px-4 py-3 text-start align-bottom font-semibold text-card-foreground">
                  {column(key)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.tool}
                className="grid border-t border-edge first:border-t-0 sm:grid-cols-2 lg:table-row lg:first:border-t"
              >
                <th
                  scope="row"
                  className="bg-surface-2/60 px-4 pt-3 pb-2 text-start align-top sm:col-span-2 lg:bg-transparent lg:py-3"
                >
                  <span className="block font-semibold text-card-foreground">{row.tool}</span>
                  <span className="mt-0.5 block text-xs font-normal leading-snug text-muted-foreground">{row.examples}</span>
                </th>
                {YOUR_FILES_COLUMNS.map((key) => (
                  <td key={key} className="px-4 py-2 align-top leading-relaxed text-card-foreground lg:border-s lg:border-edge lg:py-3">
                    <span aria-hidden="true" className="mb-0.5 block text-xs font-medium text-muted-foreground lg:hidden">
                      {column(key)}
                    </span>
                    {row[key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t('howItWorks.yourFiles.providers')}</p>

      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {(['gpu', 'deletion', 'medi'] as const).map((key) => {
          const Icon = NOTE_ICONS[key];
          return (
            <MagicCard key={key} asChild tone="primary" strength="quiet" gradientSize={260} className="rounded-md">
              <div className="rounded-md border border-edge p-4" data-your-files-note={key}>
                <h3 className="mb-2 flex items-center gap-2 font-semibold text-card-foreground">
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" strokeWidth={1.75} />
                  {t(`howItWorks.yourFiles.${key}.title`)}
                </h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{t(`howItWorks.yourFiles.${key}.body`)}</p>
              </div>
            </MagicCard>
          );
        })}
      </div>

      <p className="mt-6 text-muted-foreground">
        <ServerTrans
          locale={loc}
          i18nKey="interface:howItWorks.yourFiles.policy"
          components={{ link: <Link href={localizeHref('/privacy-policy', loc)} className={link} data-track="how.your-files:privacy" /> }}
        />
      </p>
    </Panel>
  );
}

export default YourFilesSection;
