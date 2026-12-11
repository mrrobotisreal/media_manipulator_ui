'use client';

/**
 * Small controls the Compose panels share (MM221 text panel, MM222 shape panel): a row of
 * choice chips, a labelled checkbox, and a colour swatch with its opacity slider.
 */
import { useLocalization } from '@/i18n/useLocalization';
import { AdjustSlider, ToggleChip } from '../controls';
import { useCompose } from './compose-context';

/** The plan's text-and-shape layer count and, after a blocked add, the limit line with its upgrade link. No literal plan numbers: the cap comes from `photoContentLayers`. */
export function ContentLimitLines({ count }: { count: number }) {
  const { t } = useLocalization('interface');
  const compose = useCompose();
  return (
    <>
      {compose.contentLimit !== null ? (
        <p className="text-xs text-muted-foreground" data-testid="compose-limit">
          {t('photo.compose.limit', { used: count, limit: compose.contentLimit })}
        </p>
      ) : null}
      {compose.gated ? (
        <p role="status" className="text-xs" data-testid="compose-gated">
          {t('photo.compose.limitReached', { count: compose.contentLimit ?? count })} {compose.upgrade}
        </p>
      ) : null}
    </>
  );
}

export function Choice<T extends string>({ label, value, options, name, onChange }: { label: string; value: T; options: readonly T[]; name: (o: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="flex gap-1">
        {options.map((o) => (
          <ToggleChip key={o} pressed={value === o} onClick={() => onChange(o)} className="min-h-7 px-2">
            {name(o)}
          </ToggleChip>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      {label}
      <input type="checkbox" checked={on} onChange={onToggle} className="size-4 accent-primary" />
    </label>
  );
}

export function ColorRow({ label, color, alpha, onColor, onAlpha, gesture }: { label: string; color: string; alpha: number; onColor: (c: string) => void; onAlpha: (a: number) => void; gesture: string }) {
  const { t } = useLocalization('interface');
  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {label}
        <input type="color" aria-label={label} value={color} className="h-7 w-10 rounded border border-edge bg-transparent" onChange={(e) => onColor(e.target.value.toLowerCase())} />
      </label>
      <AdjustSlider label={t('photo.compose.opacity')} value={Math.round(alpha * 100)} min={0} max={100} step={1} defaultValue={100} unit="%" gestureLabel={`${gesture}Alpha`} onChange={(v) => onAlpha(v / 100)} />
    </div>
  );
}
