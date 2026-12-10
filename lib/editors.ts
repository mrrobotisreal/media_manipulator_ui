/**
 * MM181: the one list of the site's four editors, with the short "what it is" each one
 * shows beside its name: Darkroom (video editor), Aperture (photo editor), Motion (SVG
 * animator), Medi (AI copilot). The footer, the header's Editors menu, the phone menu and
 * the home page read it; MM189 reuses the descriptors on /tools.
 *
 * `id` is the code name every identifier already uses (`studio`, `photo`, `vector`,
 * `assistant`; CONTEXT.md), so it doubles as the i18n key suffix and the `data-track`
 * suffix (`nav.editors:<id>`, `footer.editors:<id>`). Brands are never translated; the
 * descriptor is, under `interface:editors.descriptor.<id>` in all 18 locales.
 */
import { Aperture, Clapperboard, Spline, type LucideIcon } from 'lucide-react';

import { MEDI_BRAND, MEDI_MARK_SRC } from '@/lib/assistant/brand';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { MOTION_BRAND } from '@/lib/vector/brand';

export type EditorId = 'studio' | 'photo' | 'vector' | 'assistant';

/** A lucide glyph (the /tools featured cards' icons), or Medi's own mark from `public/`. */
export type EditorIcon = { kind: 'glyph'; Glyph: LucideIcon } | { kind: 'mark'; src: string };

export interface Editor {
  id: EditorId;
  /** The user-facing name, identical in every locale. */
  brand: string;
  /** The editor's public landing page (locale-neutral; localize it at the call site). */
  href: `/tools/${string}`;
  icon: EditorIcon;
}

/** In the order every surface lists them. "Darkroom" has no brand constant (CONTEXT.md). */
export const EDITORS: readonly Editor[] = [
  { id: 'studio', brand: 'Darkroom', href: '/tools/content-studio', icon: { kind: 'glyph', Glyph: Clapperboard } },
  { id: 'photo', brand: PHOTO_BRAND, href: '/tools/aperture', icon: { kind: 'glyph', Glyph: Aperture } },
  { id: 'vector', brand: MOTION_BRAND, href: '/tools/motion', icon: { kind: 'glyph', Glyph: Spline } },
  { id: 'assistant', brand: MEDI_BRAND, href: '/tools/medi', icon: { kind: 'mark', src: MEDI_MARK_SRC } },
];

/** The i18n key (namespace included) of an editor's short descriptor, e.g. "Video editor". */
export function editorDescriptorKey(id: EditorId): string {
  return `interface:editors.descriptor.${id}`;
}

/** The i18n key of the header's "Editors" menu and the phone menu's group heading. */
export const EDITORS_LABEL_KEY = 'interface:editors.label';

/** The editor whose landing page is `/tools/<slug>`, if any (the home page's tool grid). */
export function editorForToolSlug(slug: string): Editor | undefined {
  return EDITORS.find((editor) => editor.href === `/tools/${slug}`);
}
