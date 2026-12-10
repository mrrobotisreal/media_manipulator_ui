import * as React from 'react';
import { Upload } from 'lucide-react';

/**
 * MM179: the AI image restoration panel's empty state, shared by the live panel
 * (`image-restore-panel.tsx`) and the stand-in its `next/dynamic` loader shows until the
 * island arrives (`image-restore-host-client.tsx`), as MM88 did for the converter panels.
 * With the intro below the panel on a phone, any change in the panel's height while it
 * loads moves text on the first screen; the two share these boxes so nothing moves.
 * Presentational only: callers pass translated text.
 */
export function RestoreDropzone({
  title,
  hint,
  isDragOver = false,
  children,
  ...props
}: Omit<React.ComponentProps<'div'>, 'title'> & { title: string; hint: string; isDragOver?: boolean }) {
  return (
    <div
      className={`rounded-lg border-2 border-dashed p-6 sm:p-10 text-center transition-colors cursor-pointer ${
        isDragOver ? 'border-primary bg-primary/10' : 'border-border bg-background/40 hover:border-primary/60'
      }`}
      {...props}
    >
      <Upload className="w-8 h-8 mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground mt-1">{hint}</p>
      {children}
    </div>
  );
}

/** The panel's root box (the live panel renders the same class). */
export const RESTORE_PANEL_ROOT = 'my-6 space-y-6';

/** The empty state before the island loads: the chip skeleton (= QuotaChip loading) and an inert dropzone. */
export function RestoreShell({ title, hint }: { title: string; hint: string }) {
  return (
    <div className={RESTORE_PANEL_ROOT} aria-busy="true" data-testid="restore-shell">
      <div className="flex min-h-7 items-center" aria-hidden="true">
        <span className="block h-[30px] w-44 animate-pulse rounded-full bg-surface-2" />
      </div>
      <RestoreDropzone title={title} hint={hint} />
    </div>
  );
}
