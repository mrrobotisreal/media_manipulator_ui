import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';

import { FakeIDBFactory } from '@/lib/vector/testing/fakeIndexedDb';
import { putRecorderHandoff, takeRecorderHandoff } from './handoff';
import { useRecorderHandoff } from './useRecorderHandoff';

// MM203 acceptance 2: the hand-off delivers the file once, to the tool it was sent to.

const originalIdb = globalThis.indexedDB;
beforeEach(() => {
  Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
  Object.defineProperty(globalThis, 'indexedDB', { value: originalIdb, configurable: true, writable: true });
});

function Receiver({ slug, onFile }: { slug: string; onFile: (f: File) => void }) {
  useRecorderHandoff(slug, onFile);
  return null;
}

const rec = () => new File(['frames'], 'Screen recording 2026-12-10 04.10.00.webm', { type: 'video/webm' });

describe('useRecorderHandoff', () => {
  it('the chosen tool receives the file exactly once, even under StrictMode, and the query is dropped', async () => {
    await putRecorderHandoff(rec(), 'video-trimmer');
    window.history.replaceState(null, '', '/tools/video-trimmer?handoff=recorder');
    const onFile = vi.fn();
    render(
      <StrictMode>
        <Receiver slug="video-trimmer" onFile={onFile} />
      </StrictMode>,
    );
    await waitFor(() => expect(onFile).toHaveBeenCalledTimes(1));
    expect((onFile.mock.calls[0][0] as File).name).toBe('Screen recording 2026-12-10 04.10.00.webm');
    expect(window.location.search).toBe('');
    // Gone from the store: a reload (or a second tab) gets nothing.
    expect(await takeRecorderHandoff('video-trimmer')).toBeNull();
  });

  it('another tool opened with the query does not take it', async () => {
    await putRecorderHandoff(rec(), 'compress-video');
    window.history.replaceState(null, '', '/tools/video-trimmer?handoff=recorder');
    const onFile = vi.fn();
    render(<Receiver slug="video-trimmer" onFile={onFile} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onFile).not.toHaveBeenCalled();
    expect((await takeRecorderHandoff('compress-video'))?.name).toMatch(/\.webm$/);
  });

  it('without ?handoff=recorder the store is not touched', async () => {
    await putRecorderHandoff(rec(), 'video-trimmer');
    window.history.replaceState(null, '', '/tools/video-trimmer');
    const onFile = vi.fn();
    render(<Receiver slug="video-trimmer" onFile={onFile} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(onFile).not.toHaveBeenCalled();
    expect(await takeRecorderHandoff('video-trimmer')).not.toBeNull();
  });
});
