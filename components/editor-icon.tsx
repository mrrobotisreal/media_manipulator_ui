import type { Editor } from '@/lib/editors';
import { cn } from '@/lib/utils';

/**
 * MM181: an editor's icon in the header's Editors menu and the phone menu. The lucide glyph
 * sits on a teal wash (the /tools featured cards' tile, smaller); Medi's mark is already a
 * tile, so it is drawn at the same size as is. Decorative: the link's text names the editor.
 */
export function EditorIcon({ editor, className }: { editor: Editor; className?: string }) {
  const { icon } = editor;
  if (icon.kind === 'mark') {
    return <img src={icon.src} alt="" aria-hidden="true" width={36} height={36} className={cn('size-9 shrink-0', className)} />;
  }
  const { Glyph } = icon;
  return (
    <span aria-hidden="true" className={cn('grid size-9 shrink-0 place-items-center rounded-lg bg-data/10', className)}>
      <Glyph className="size-4.5 text-data" />
    </span>
  );
}

export default EditorIcon;
