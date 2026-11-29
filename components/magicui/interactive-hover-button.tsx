import * as React from 'react';
import { ArrowRight } from 'lucide-react';

import { cn } from '@/lib/utils';

/**
 * Magic UI `interactive-hover-button` (https://magicui.design/r/interactive-hover-button.json),
 * MM145: every primary plan CTA on /sign-up, and only those.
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
 *  - The flood and slide use --ease-instrument and run regardless of reduced motion inside a
 *    `.mm-motion-always` subtree (Mitch, 2026-11-28).
 *  - The duplicate hover label is aria-hidden, so the accessible name is said once.
 *  - Keyboard: :focus-visible gets the same flood as hover.
 */
type Tone = 'primary' | 'quiet';

export interface InteractiveHoverButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: Tone;
}

export const InteractiveHoverButton = React.forwardRef<HTMLButtonElement, InteractiveHoverButtonProps>(
  ({ children, className, tone = 'primary', type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'group relative inline-flex h-11 min-w-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border px-6 text-sm font-semibold',
        'transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)]',
        'disabled:cursor-not-allowed disabled:opacity-60',
        tone === 'primary'
          ? 'border-primary bg-primary text-primary-foreground hover:shadow-[var(--glow-primary)] focus-visible:shadow-[var(--glow-primary)]'
          : 'border-edge-strong bg-surface-1 text-foreground hover:border-primary focus-visible:border-primary',
        className,
      )}
      {...props}
    >
      <span className="flex items-center justify-center gap-2">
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
        <span className="truncate">{children}</span>
        <ArrowRight className="size-4 shrink-0" />
      </span>
    </button>
  ),
);
InteractiveHoverButton.displayName = 'InteractiveHoverButton';

export default InteractiveHoverButton;
