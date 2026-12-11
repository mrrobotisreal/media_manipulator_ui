'use client';

import { Clapperboard } from 'lucide-react';

import { EditorLabel } from '@/components/editor-label';
import { FeaturedEditorCard } from '@/components/featured-editor-card';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { editorDescriptorKey } from '@/lib/editors';

/**
 * The home page's "Try Darkroom" card: MM148's one focal moment (decision 2). Same link,
 * same copy, same accessible name as before. The three Magic UI layers (Backlight, a lazy
 * teal Border Beam after idle, the Magic Card spotlight) live in the shared
 * `FeaturedEditorCard` (MM155), which the /tools featured cards use too.
 *
 * Everything else on the page stays quiet so this reads as the one thing that moves at rest.
 *
 * MM181: the title says what Darkroom is, "Darkroom · Video editor", from lib/editors.ts.
 */
export function DarkroomCtaCard({
  className = 'mt-8 mb-8 w-full max-w-5xl',
  stretch = false,
}: {
  /** Spacing and width. MM194: inside the home feature row the row owns the spacing. */
  className?: string;
  /** MM194: fill the row's height beside the restoration card. */
  stretch?: boolean;
} = {}) {
  const { t } = useLocalization(['interface']);
  const localized = useLocalizedHref();

  return (
    <FeaturedEditorCard
      variant="focal"
      testId="home-darkroom-card"
      section="home-darkroom"
      track="home.darkroom:open"
      className={className}
      stretch={stretch}
      href={localized('/tools/content-studio')}
      icon={<Clapperboard aria-hidden="true" className="h-7 w-7 text-data" />}
      title={
        <EditorLabel
          brand={t('interface:home.contentStudioCta.title')}
          descriptor={t(editorDescriptorKey('studio'))}
          descriptorClassName="font-normal text-muted-foreground"
        />
      }
      badge={t('interface:home.contentStudioCta.badge')}
      badgeTone="success"
      body={t('interface:home.contentStudioCta.body')}
      cta={t('interface:home.contentStudioCta.cta')}
    />
  );
}

export default DarkroomCtaCard;
