import { cn } from '@/lib/utils';

/**
 * MM181: an editor's name with what it is, "Darkroom · Video editor" (`inline`) or the brand
 * over the descriptor (`stacked`). Server-safe (no hooks): the home page's server-rendered grid
 * uses it as well as the client chrome.
 *
 * Decision 7: the accessible name reads "Darkroom, video editor". The visible middle dot is
 * hidden from assistive technology and a visually hidden comma stands in for it, so a screen
 * reader pauses between the brand and the descriptor instead of saying "dot".
 */
export function EditorLabel({
  brand,
  descriptor,
  layout = 'inline',
  brandClassName,
  descriptorClassName,
}: {
  brand: string;
  descriptor: string;
  layout?: 'inline' | 'stacked';
  brandClassName?: string;
  descriptorClassName?: string;
}) {
  const stacked = layout === 'stacked';
  return (
    <>
      <span className={cn(stacked && 'block', brandClassName)}>{brand}</span>
      {stacked ? null : <span aria-hidden="true" className={descriptorClassName}> ·</span>}
      <span className="sr-only">,</span>{' '}
      <span className={cn(stacked && 'block', descriptorClassName)}>{descriptor}</span>
    </>
  );
}

export default EditorLabel;
