'use client';

import type { ReactNode } from 'react';

/**
 * MM185: "Use this size" under a preset section on /tools/compress-video. A plain link to the
 * tool panel that also names the preset in the URL hash (`#discord`), so the panel's chip is
 * selected. The panel listens for `hashchange`; clicking a link to the hash the page is already
 * on fires no `hashchange`, so the click also sends the panel's own event.
 */
export function SizePresetLink({ id, children }: { id: string; children: ReactNode }) {
  return (
    <a
      href={`#${id}`}
      data-track={`tool.size-preset:${id}`}
      onClick={(e) => {
        e.preventDefault();
        if (window.location.hash !== `#${id}`) {
          window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${id}`);
        }
        window.dispatchEvent(new Event('mm:compress-preset'));
        document.querySelector('[data-section="tool-panel"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }}
      className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2 hover:no-underline"
    >
      {children}
    </a>
  );
}

export default SizePresetLink;
