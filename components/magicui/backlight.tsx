import { useId, type ReactElement } from 'react';

/**
 * Magic UI `backlight` (https://magicui.design/r/backlight.json), MM145: the glow behind
 * the launch film's poster on /sign-up. MM148: the teal glow behind the home page's "Try
 * Darkroom" card.
 *
 * It draws its child's own colours as a saturated blur behind it (an SVG filter), so the
 * light comes from the content rather than from a token, which is the point. Unchanged from
 * the registry apart from a lower default saturation (at 4 the coral end card turned the
 * whole hero orange) and `contentClassName`, which sizes the filtered box (the home card
 * backlights a plate that fills an absolutely positioned layer).
 */
type BacklightProps = {
  children?: ReactElement;
  className?: string;
  contentClassName?: string;
  blur?: number;
  saturate?: number;
};

export function Backlight({ blur = 20, saturate = 2.5, children, className, contentClassName }: BacklightProps) {
  const id = useId();
  return (
    <div className={className}>
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <filter id={id} y="-50%" x="-50%" width="200%" height="200%">
          <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="blurred" />
          <feColorMatrix type="saturate" in="blurred" values={String(saturate)} />
          <feComposite in="SourceGraphic" operator="over" />
        </filter>
      </svg>
      <div className={contentClassName} style={{ filter: `url(#${id})` }}>{children}</div>
    </div>
  );
}

export default Backlight;
