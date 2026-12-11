import Link from 'next/link';

import { localizeHref } from '@/i18n/locales';
import { getServerT, ServerTrans } from '@/lib/i18n/server';
import { cn } from '@/lib/utils';
import { YOUR_FILES_ID } from '@/components/how-it-works/your-files-section';

/**
 * MM228: the fine print under "no third-party AI on your files".
 *
 * The promise is true for every media tool (their models run on our own GPU server), so it stays
 * strong; the one place the site itself uses an outside model is Medi, and an AI app a user connects
 * also sees the open Darkroom project. The note says so in one quiet paragraph of real text, linked
 * from a coral footnote marker in the claim. Copy: `homeContent.whatWeDont.aiNote` (the note) and
 * `.aiNoteRef` (the marker's screen-reader name), shared by the home page and About so the two can
 * never drift. What the note claims is checked against the API's Medi request (openrouter_provider.go:
 * no user field, no forwarded IP; prompt.go: plan, page, digest, preview) and Privacy Policy §1.13.
 */

export const AI_NOTE_ID = 'ai-note';

const KEY = 'interface:homeContent.whatWeDont';

/** The footnote marker inside the claim: `<fn></fn>` in the copy. */
export function AiNoteMarker({ label, noteId = AI_NOTE_ID }: { label: string; noteId?: string }) {
  return (
    <a
      href={`#${noteId}`}
      aria-describedby={noteId}
      data-ai-note-marker=""
      className={cn(
        // A superscript coral asterisk; the pseudo-element gives it a finger-sized hit area
        // without moving the line.
        'relative ms-0.5 align-super text-[0.8em] font-semibold leading-none text-primary no-underline',
        'after:absolute after:-inset-2.5 after:content-[""]',
        'rounded-sm transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] hover:text-[var(--accent-primary-hover)]',
      )}
    >
      <span aria-hidden="true">*</span>
      <span className="sr-only">{label}</span>
    </a>
  );
}

/** The note itself: a hairline, the coral asterisk, one small paragraph. */
export function AiFinePrint({ locale, noteId = AI_NOTE_ID, className }: { locale?: string; noteId?: string; className?: string }) {
  const href = localizeHref(`/how-it-works#${YOUR_FILES_ID}`, locale ?? 'en-US');
  return (
    <p
      id={noteId}
      data-ai-note=""
      className={cn(
        // scroll-mt clears the sticky header when the marker jumps here; on arrival the hairline
        // and the text light up, so the eye lands on the note.
        'mt-4 flex scroll-mt-24 gap-1.5 border-t border-edge pt-3 text-xs leading-relaxed text-muted-foreground',
        'transition-colors duration-500 ease-[var(--ease-instrument)] target:border-primary/60 target:text-foreground',
        className,
      )}
    >
      <span aria-hidden="true" className="font-semibold text-primary">
        *
      </span>
      <span className="min-w-0">
        <ServerTrans
          i18nKey={`${KEY}.aiNote`}
          locale={locale}
          components={{
            link: (
              <Link
                href={href}
                className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
              />
            ),
          }}
        />
      </span>
    </p>
  );
}

/** The marker as a `ServerTrans` component map entry, with its localized label. */
export function aiNoteMarkerFor(locale?: string, noteId = AI_NOTE_ID) {
  const t = getServerT('interface', locale);
  return <AiNoteMarker label={t(`${KEY}.aiNoteRef`)} noteId={noteId} />;
}
