import { Film } from 'lucide-react';

import { FeaturedEditorCard } from '@/components/featured-editor-card';
import type { RestorationCardCopy } from '@/lib/restoreFeatureCopy';

/** The tool's one public page (locale-neutral; localize it at the call site). */
export const RESTORATION_HREF = '/tools/ai-video-restoration';

/**
 * MM194: AI video restoration's feature card, on the home page beside the Darkroom card and in
 * the /tools featured row. The shared `FeaturedEditorCard` in its quiet variant: the Magic Card
 * spotlight and a teal hairline on hover and focus, nothing moving at rest, so Darkroom stays
 * each page's one focal moment (MM148, MM155).
 *
 * The words are built on the server from GET /api/video-restore/capabilities
 * (`restorationCardCopy`): the number of models in the title, the clip length in the body.
 * The caller renders nothing when that copy is null (restoration switched off).
 */
export function RestorationFeatureCard({
  copy,
  href,
  track,
  section,
  testId,
  linkTestId,
  className,
  stretch,
}: {
  copy: RestorationCardCopy;
  /** Already localized. */
  href: string;
  track: string;
  section: string;
  testId?: string;
  linkTestId?: string;
  className?: string;
  stretch?: boolean;
}) {
  return (
    <FeaturedEditorCard
      variant="quiet"
      href={href}
      track={track}
      section={section}
      testId={testId}
      linkTestId={linkTestId}
      className={className}
      stretch={stretch}
      icon={<Film aria-hidden="true" className="h-7 w-7 text-data" />}
      title={copy.title}
      badge={copy.badge}
      body={copy.body}
      cta={copy.cta}
    />
  );
}

export default RestorationFeatureCard;
