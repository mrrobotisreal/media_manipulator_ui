'use client';

/**
 * Receive a recording on the tool it was sent to (MM203 decision 6). A page opened with
 * `?handoff=recorder` takes the pending recording for its own slug, once, and hands it to the
 * same code path as a picked file. The query is then removed so a reload asks for nothing.
 *
 * StrictMode mounts effects twice; the take is shared per slug while it is in flight, so the
 * second mount receives the file the first one took.
 */
import * as React from 'react';

import { isRecorderHandoff, takeRecorderHandoff } from './handoff';

const inflight = new Map<string, Promise<File | null>>();

function takeShared(slug: string): Promise<File | null> {
  const pending = inflight.get(slug);
  if (pending) return pending;
  const p = takeRecorderHandoff(slug).finally(() => {
    setTimeout(() => inflight.delete(slug), 0);
  });
  inflight.set(slug, p);
  return p;
}

function dropHandoffParam() {
  try {
    const url = new URL(window.location.href);
    if (!isRecorderHandoff(url.searchParams)) return;
    url.searchParams.delete('handoff');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // The file is already taken; a stale query only means a reload finds nothing.
  }
}

/** Calls `onFile` once with the recording sent to `slug`, when this page was opened to receive one. */
export function useRecorderHandoff(slug: string | null | undefined, onFile: (file: File) => void, enabled = true): void {
  const cb = React.useRef(onFile);
  React.useEffect(() => {
    cb.current = onFile;
  });
  React.useEffect(() => {
    if (!enabled || !slug || typeof window === 'undefined') return;
    if (!isRecorderHandoff(new URLSearchParams(window.location.search))) return;
    let live = true;
    void takeShared(slug).then((file) => {
      if (!live || !file) return;
      dropHandoffParam();
      cb.current(file);
    });
    return () => {
      live = false;
    };
  }, [slug, enabled]);
}
