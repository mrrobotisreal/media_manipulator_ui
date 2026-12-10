'use client';

import { Suspense } from 'react';
import dynamic from 'next/dynamic';

import { PanelLoading } from '@/components/darkroom/panel-loading';
import { withToolShards } from '@/lib/i18n/ensureShard';

// The recorder is browser-only (media devices, MediaRecorder, IndexedDB, object URLs), so it
// never server-renders; it reads `?mode=` with useSearchParams, hence the Suspense boundary.
const RecorderPanel = dynamic(() => withToolShards(() => import('@/components/recorder/recorder-panel')), {
  ssr: false,
  loading: () => <PanelLoading label="Loading the recorder…" />,
});

export default function RecorderHostClient() {
  return (
    <Suspense fallback={<PanelLoading label="Loading the recorder…" />}>
      <RecorderPanel />
    </Suspense>
  );
}
