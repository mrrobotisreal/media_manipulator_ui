'use client';

import * as React from 'react';
import Link from 'next/link';

import { EditorIcon } from '@/components/editor-icon';
import { EditorLabel } from '@/components/editor-label';
import {
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuTrigger,
} from '@/components/ui/navigation-menu';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { EDITORS, EDITORS_LABEL_KEY, editorDescriptorKey, type Editor } from '@/lib/editors';
import { cn } from '@/lib/utils';

/**
 * MM181 decision 4: the header's "Editors" entry. On wide screens a menu in the link row
 * (`EditorsNavMenu`); in the phone sheet a group of four tiles (`EditorsSheetGroup`). Both list
 * the four editors from `lib/editors.ts`, each with its icon, brand and descriptor, and track
 * `nav.editors:<id>`.
 */

/** True on an editor's landing page or below it (any editor, or the one given). */
export function isEditorPath(neutralPath: string, editor?: Editor): boolean {
  return (editor ? [editor] : EDITORS).some(
    (e) => neutralPath === e.href || neutralPath.startsWith(`${e.href}/`),
  );
}

/**
 * The desktop menu. `triggerClassName` is the link row's own class string, so the trigger
 * reads as one more link (same type, colour and underline) with a chevron.
 *
 * The panel is two columns of two: icon tile, brand, descriptor. It opens on hover, click or
 * Enter (Radix NavigationMenu). The trigger is underlined, like an active link, on any
 * editor's page.
 */
export function EditorsNavMenu({ neutralPath, triggerClassName }: { neutralPath: string; triggerClassName: string }) {
  const { t } = useLocalization(['interface']);
  const localized = useLocalizedHref();

  return (
    <NavigationMenuItem>
      {/* h-11: 44 px, the height of the row's links (the primitive's own trigger is h-9). */}
      <NavigationMenuTrigger
        data-track="nav.editors"
        className={cn(
          triggerClassName,
          'h-11 rounded-none bg-transparent',
          'hover:bg-transparent focus-visible:bg-transparent data-[state=open]:bg-transparent data-[state=open]:hover:bg-transparent data-[state=open]:focus-visible:bg-transparent',
          'data-[state=open]:text-foreground',
        )}
      >
        {t(EDITORS_LABEL_KEY)}
      </NavigationMenuTrigger>
      {/* Anchored to the item's inline start: hangs right in LTR, left in Arabic and Hebrew. */}
      <NavigationMenuContent className="p-2 rtl:left-auto rtl:right-0">
        <ul className="grid w-[30rem] grid-cols-2 gap-1">
          {EDITORS.map((editor) => (
            <li key={editor.id}>
              <NavigationMenuLink
                asChild
                active={isEditorPath(neutralPath, editor)}
                className="min-h-11 flex-row items-center gap-3 rounded-md p-2.5 data-active:bg-accent/50"
              >
                <Link href={localized(editor.href)} data-track={`nav.editors:${editor.id}`}>
                  <EditorIcon editor={editor} />
                  <span className="min-w-0">
                    <EditorLabel
                      layout="stacked"
                      brand={editor.brand}
                      descriptor={t(editorDescriptorKey(editor.id))}
                      brandClassName="text-sm font-semibold text-foreground"
                      descriptorClassName="text-xs text-muted-foreground"
                    />
                  </span>
                </Link>
              </NavigationMenuLink>
            </li>
          ))}
        </ul>
      </NavigationMenuContent>
    </NavigationMenuItem>
  );
}

/**
 * The phone (and tablet) sheet's group, placed right after "Tools": a small heading and the four
 * editors as a two-by-two grid of tiles, so the group costs two rows of the sheet, not four.
 * Each tile is at least 44 px tall; a long descriptor wraps inside its tile.
 */
export function EditorsSheetGroup({ neutralPath, onNavigate }: { neutralPath: string; onNavigate: () => void }) {
  const { t } = useLocalization(['interface']);
  const localized = useLocalizedHref();
  const headingId = React.useId();

  return (
    <div role="group" aria-labelledby={headingId} data-sheet-editors className="grid gap-2 px-4">
      <span id={headingId} className="text-center text-sm font-medium text-muted-foreground">
        {t(EDITORS_LABEL_KEY)}
      </span>
      <ul className="grid grid-cols-2 gap-2">
        {EDITORS.map((editor) => {
          const active = isEditorPath(neutralPath, editor);
          return (
            <li key={editor.id} className="min-w-0">
              <Link
                href={localized(editor.href)}
                aria-current={active ? 'page' : undefined}
                data-track={`nav.editors:${editor.id}`}
                onClick={onNavigate}
                className={cn(
                  'flex h-full min-h-11 items-center gap-3 rounded-lg border p-2.5 text-start transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
                  active
                    ? 'border-primary/60 bg-surface-2'
                    : 'border-edge bg-surface-1 hover:border-edge-strong hover:bg-surface-2',
                )}
              >
                <EditorIcon editor={editor} />
                <span className="min-w-0 break-words hyphens-auto">
                  <EditorLabel
                    layout="stacked"
                    brand={editor.brand}
                    descriptor={t(editorDescriptorKey(editor.id))}
                    brandClassName="text-sm font-semibold text-foreground"
                    descriptorClassName="text-xs text-muted-foreground"
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
