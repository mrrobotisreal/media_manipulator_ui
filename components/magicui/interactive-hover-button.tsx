import * as React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `interactive-hover-button` (https://magicui.design/r/interactive-hover-button.json),
 * MM145: every primary plan CTA on /sign-up, and only those. MM148: the home page's Choose
 * File button, its Browse Tutorials / Read How It Works links and the "All tools" chip.
 *
 * Picked over glare-hover: the glare is a sheen across a surface (a glass habit), while
 * this one is a coral dot that floods the button and slides the label to an arrow, which
 * is a mechanical state change in the Darkroom vocabulary, and it works as a plain CSS
 * transition with no JS.
 *
 * Adapted to Darkroom Instrument:
 *  - `tone="primary"` is filled coral at rest (the label is always readable, 4.5:1 on the
 *    coral fill with --primary-foreground), `tone="quiet"` is a hairline button whose dot
 *    floods coral on hover. No `bg-background`/neutral literals.
 *  - The mechanical radius (rounded-md) instead of the registry's pill.
 *  - The flood and slide use --ease-instrument and run regardless of reduced motion: the
 *    root carries `.mm-motion-always` (Mitch, 2026-11-28).
 *  - The duplicate hover label is aria-hidden, so the accessible name is said once.
 *  - MM206: when the label is plain text, the hover copy is drawn by CSS (`::before` with
 *    `content: attr(data-label)`), so the page's text holds the label once. A crawler that
 *    reads the DOM's text used to read "Browse TutorialsBrowse Tutorials". Same element, same
 *    classes, same motion. A label that is not plain text (an element) keeps the second copy.
 *  - Keyboard: :focus-visible gets the same flood as hover.
 *
 * Two elements, one look: `InteractiveHoverButton` is a <button>, `InteractiveHoverLink` a
 * next/link <a> (MM148). A separate link component instead of `asChild`: the effect needs
 * the label twice (resting and hover), and a Slot would have to dig the label back out of
 * its child's props to repeat it.
 */
type Tone = 'primary' | 'quiet';

function rootClass(tone: Tone, className?: string, grouped = false) {
  return cn(
    'mm-motion-always relative inline-flex h-11 min-w-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border px-6 text-sm font-semibold',
    // `grouped` (MM156): the label sits inside a card that is itself the link and carries
    // `group`, so the card's hover/focus drives the flood instead of the label's own.
    !grouped && 'group',
    'transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
    'disabled:cursor-not-allowed disabled:opacity-60',
    tone === 'primary'
      ? grouped
        ? 'border-primary bg-primary text-primary-foreground group-hover:shadow-[var(--glow-primary)] group-focus-visible:shadow-[var(--glow-primary)]'
        : 'border-primary bg-primary text-primary-foreground hover:shadow-[var(--glow-primary)] focus-visible:shadow-[var(--glow-primary)]'
      : grouped
        ? 'border-edge-strong bg-surface-1 text-foreground group-hover:border-primary group-focus-visible:border-primary'
        : 'border-edge-strong bg-surface-1 text-foreground hover:border-primary focus-visible:border-primary',
    className,
  );
}

/** A label CSS can repeat from an attribute: a string or a number, nothing that renders markup. */
function plainLabel(children: React.ReactNode): string | null {
  return typeof children === 'string' || typeof children === 'number' ? String(children) : null;
}

function HoverContent({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const plain = plainLabel(children);
  return (
    <>
      <span className="flex min-w-0 items-center justify-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            'size-2 shrink-0 rounded-full transition-transform duration-300 ease-[var(--ease-instrument)] group-hover:scale-[100.8] group-focus-visible:scale-[100.8] group-disabled:scale-100',
            tone === 'primary' ? 'bg-primary-foreground/80 group-hover:bg-[var(--accent-primary-hover)] group-focus-visible:bg-[var(--accent-primary-hover)]' : 'bg-primary',
          )}
        />
        <span className="inline-block truncate transition-all duration-300 ease-[var(--ease-instrument)] group-hover:translate-x-12 group-hover:opacity-0 group-focus-visible:translate-x-12 group-focus-visible:opacity-0 group-disabled:translate-x-0 group-disabled:opacity-100">
          {children}
        </span>
      </span>
      <span
        aria-hidden="true"
        className="absolute inset-0 z-10 flex translate-x-12 items-center justify-center gap-2 text-primary-foreground opacity-0 transition-all duration-300 ease-[var(--ease-instrument)] group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 group-disabled:hidden"
      >
        {plain !== null ? (
          // Generated content is not part of the page's text, so the label is in it once.
          <span data-label={plain} className="truncate before:content-[attr(data-label)]" />
        ) : (
          <span className="truncate">{children}</span>
        )}
        <ArrowRight className="size-4 shrink-0" />
      </span>
    </>
  );
}

export interface InteractiveHoverButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
}

export const InteractiveHoverButton = React.forwardRef<HTMLButtonElement, InteractiveHoverButtonProps>(
  ({ children, className, tone = 'primary', type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={rootClass(tone, className)} {...props}>
      <HoverContent tone={tone}>{children}</HoverContent>
    </button>
  ),
);
InteractiveHoverButton.displayName = 'InteractiveHoverButton';

export type InteractiveHoverLinkProps = Omit<React.ComponentPropsWithoutRef<typeof Link>, 'children'> & {
  tone?: Tone;
  children: React.ReactNode;
};

/** The same effect on a link (MM148). Same props as next/link, plus `tone`. */
export const InteractiveHoverLink = React.forwardRef<HTMLAnchorElement, InteractiveHoverLinkProps>(
  ({ children, className, tone = 'primary', ...props }, ref) => (
    <Link ref={ref} className={rootClass(tone, className)} {...props}>
      <HoverContent tone={tone}>{children}</HoverContent>
    </Link>
  ),
);
InteractiveHoverLink.displayName = 'InteractiveHoverLink';

/**
 * MM156: the same look as a non-interactive <span>, for a card that is already one link
 * (the /voices "Make your own" cards). A link cannot hold a second link, so the card keeps
 * its `<a>` and its `group` class, and this label floods when the card is hovered or
 * focused. Its text is part of the card link's accessible name, said once.
 */
export function InteractiveHoverLabel({ children, className, tone = 'primary' }: { children: React.ReactNode; className?: string; tone?: Tone }) {
  return (
    <span className={rootClass(tone, cn('cursor-[inherit]', className), true)}>
      <HoverContent tone={tone}>{children}</HoverContent>
    </span>
  );
}

export default InteractiveHoverButton;
