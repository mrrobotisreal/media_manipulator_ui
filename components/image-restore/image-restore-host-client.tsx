'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { PanelLoading } from '@/components/darkroom/panel-loading';
import { withToolShards } from '@/lib/i18n/ensureShard';
import { RestoreShell } from './restore-dropzone';

// The restoration panel is browser-only (object URLs, EventSource, pointer
// drag) — ssr:false keeps it out of the server render, exactly like the video
// restoration host island.
//
// MM179: until it loads (and in the prerendered HTML) the page shows the panel's own empty
// state, localized on the server (`labels`), instead of a loading box of another height: on
// a phone the intro sits under the panel and would jump when the island arrived. `loading`
// receives no props from next/dynamic, so the labels reach it through this context.
export interface ImageRestoreShellLabels {
  dropTitle: string;
  dropHint: string;
}

const LabelsContext = React.createContext<ImageRestoreShellLabels | null>(null);

function ShellLoading() {
  const labels = React.useContext(LabelsContext);
  if (!labels) return <PanelLoading label="Loading AI Image Restoration…" />;
  return <RestoreShell title={labels.dropTitle} hint={labels.dropHint} />;
}

const ImageRestorePanel = dynamic(() => withToolShards(() => import('@/components/image-restore/image-restore-panel')), {
  ssr: false,
  loading: () => <ShellLoading />,
});

export default function ImageRestoreHostClient({ labels }: { labels?: ImageRestoreShellLabels }) {
  return (
    <LabelsContext.Provider value={labels ?? null}>
      <ImageRestorePanel />
    </LabelsContext.Provider>
  );
}
