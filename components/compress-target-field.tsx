'use client';

import React, { useId } from 'react';
import { cn } from '@/lib/utils';

/**
 * MM185: the size field and its chips, shared by the video compressor (MB) and the image
 * compressor (KB).
 *
 * The chips are a radio group: one size is chosen at a time, and the chosen chip is the one
 * whose size equals the field (typing 20 in the video field lights "Discord · 20 MB"; typing 19
 * lights none). Choosing a chip writes its number into the field, so the field is always the
 * one source of truth and the chip only names where the number came from.
 */
export interface TargetChip<T extends string> {
  id: T;
  /** The chip text, already localized ("Discord · 20 MB", "100 KB"). */
  label: string;
  /** The size in the field's unit. */
  value: number;
}

export interface CompressTargetFieldProps<T extends string> {
  /** The field's label ("Target size"). */
  label: string;
  /** Unit shown inside the field ("MB", "KB"), already localized. */
  unitLabel: string;
  /** Current value in the field's unit; '' when empty. */
  value: number | '';
  onValueChange: (value: number | '') => void;
  /** Field bounds in the field's unit (the API's bounds). */
  min: number;
  max: number;
  step: number;
  chips: readonly TargetChip<T>[];
  /** The chip that set the current value, if any. */
  activeChip: T | null;
  onChipSelect: (id: T) => void;
  /** Accessible name of the chip group. */
  chipsLabel: string;
  /** A line under the field (what happens, or why not). */
  hint?: React.ReactNode;
  /** Renders the hint as a warning (the file is already small enough, etc.). */
  hintTone?: 'muted' | 'warning';
  testId?: string;
}

export function CompressTargetField<T extends string>({
  label,
  unitLabel,
  value,
  onValueChange,
  min,
  max,
  step,
  chips,
  activeChip,
  onChipSelect,
  chipsLabel,
  hint,
  hintTone = 'muted',
  testId,
}: CompressTargetFieldProps<T>) {
  const inputId = useId();
  const hintId = useId();
  return (
    <div className="space-y-2" data-testid={testId}>
      <label htmlFor={inputId} className="block text-sm font-medium text-card-foreground">
        {label}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative sm:w-40 shrink-0">
          <input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={min}
            max={max}
            step={step}
            value={value}
            aria-describedby={hint ? hintId : undefined}
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') return onValueChange('');
              const n = Number(raw);
              if (Number.isFinite(n)) onValueChange(n);
            }}
            className="w-full rounded-lg border border-input bg-input p-2 pe-12 text-card-foreground tabular-nums focus:ring-2 focus:ring-ring"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted-foreground"
          >
            {unitLabel}
          </span>
        </div>
        <div role="radiogroup" aria-label={chipsLabel} className="flex flex-wrap gap-2">
          {chips.map((chip) => {
            const active = chip.id === activeChip;
            return (
              <button
                key={chip.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-chip={chip.id}
                onClick={() => onChipSelect(chip.id)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-sm tabular-nums whitespace-nowrap',
                  'transition-[border-color,background-color,color,transform] duration-[var(--dur-base)] ease-[var(--ease-instrument)] active:scale-[0.97]',
                  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-card-foreground hover:border-primary',
                )}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>
      {hint ? (
        <p
          id={hintId}
          role={hintTone === 'warning' ? 'status' : undefined}
          className={cn(
            'text-xs',
            hintTone === 'warning'
              ? 'rounded-md border border-edge bg-surface-2 px-3 py-2 text-card-foreground animate-in fade-in-0 slide-in-from-top-1 duration-200'
              : 'text-muted-foreground',
          )}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export default CompressTargetField;
