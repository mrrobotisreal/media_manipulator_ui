'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { toast } from 'sonner';

import { subscribeLimitRefusal, subscribeQuotaExceeded } from '@/lib/auth/quotaBus';
import { useDownloadStatus } from '@/lib/results/downloadController';

/**
 * "Never after a failure" (design REVIEWS.md §2.1, §3.2): the review strip stays shut on a page
 * view that showed an error toast or a quota / plan-limit interstitial.
 *
 * A page view starts when a host mounts `useReviewPageGuard()` or its pathname changes. Error
 * toasts are read from Sonner's own history (`toast.getHistory()` keeps every toast it created,
 * with its `type`), so no call site has to report them; the quota and limit dialogs are heard
 * on the same bus AuthProvider listens to.
 */

interface PageView {
  path: string;
  /** Sonner history length when the page view began: later entries belong to it. */
  toastIndex: number;
  /** A quota or plan-limit refusal was announced, or a job failed, during it. */
  refused: boolean;
}

let current: PageView | null = null;
let subscribed = false;

function historyLength(): number {
  try {
    return toast.getHistory().length;
  } catch {
    return 0;
  }
}

function ensureSubscribed(): void {
  if (subscribed || typeof window === 'undefined') return;
  subscribed = true;
  const mark = () => {
    if (current) current.refused = true;
  };
  subscribeQuotaExceeded(mark);
  subscribeLimitRefusal(mark);
}

/** Starts a page view for `path` (a no-op when it is already the current one). */
export function beginReviewPageView(path: string): void {
  ensureSubscribed();
  if (current?.path === path) return;
  current = { path, toastIndex: historyLength(), refused: false };
}

/** True when this page view showed an error toast or a quota / limit interstitial. */
export function reviewPageViewBlocked(): boolean {
  if (!current) return false;
  if (current.refused) return true;
  try {
    return toast
      .getHistory()
      .slice(current.toastIndex)
      .some((t) => 'type' in t && t.type === 'error');
  } catch {
    return false;
  }
}

/** A job failed on this page view (the hosts report it; a failure never earns an ask). */
export function noteReviewPageFailure(): void {
  if (current) current.refused = true;
}

/**
 * Starts the page view from every surface that can host a review strip, mounted with the
 * page so an error before the result counts. `failed` = the host's job failed.
 */
export function useReviewPageGuard(failed = false): void {
  const pathname = usePathname();
  useEffect(() => {
    beginReviewPageView(pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/'));
  }, [pathname]);
  useEffect(() => {
    if (failed) noteReviewPageFailure();
  }, [failed]);
}

/** Test seam. */
export function resetReviewPageGuardForTests(): void {
  current = null;
}

/**
 * The review moment for a job: true once a download of `jobId` was handed to the browser
 * AFTER this hook mounted (the shared MM80 download store, which the default ResultPanel
 * download, home's own handler and Darkroom's export button all report to). A result that
 * was already downloaded before it was shown again does not count.
 */
export function useDownloadMoment(jobId: string | null | undefined): boolean {
  const status = useDownloadStatus(jobId);
  const [mountedAt] = useState(() => Date.now());
  return status.phase === 'started' && status.at >= mountedAt;
}
