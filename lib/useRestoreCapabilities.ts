'use client';

import { useQuery } from '@tanstack/react-query';
import { getBaseURL } from '@/lib/utils';
import { authedFetch } from '@/lib/auth/authedFetch';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { RestoreCapabilities } from './restoreTypes';

const fetchRestoreCapabilities = async (): Promise<RestoreCapabilities> => {
  // authedFetch attaches the Firebase ID token when a user is signed in. Since MM236 the
  // answer depends on the caller's plan (clip limit, long-video mode), so the token matters.
  const response = await authedFetch(`${getBaseURL()}/video-restore/capabilities`);
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(body || `Failed to load capabilities: ${response.statusText}`);
  }
  return (await response.json()) as RestoreCapabilities;
};

// useRestoreCapabilities reports feature flags, the caller's limits, and per-model
// availability. The server stats its script/venv paths on every call, so a short staleTime
// keeps the picker honest without hammering the API. MM236: the key follows the signed-in
// account and its plan, so signing in or upgrading refetches the caller's own limits.
const useRestoreCapabilities = () => {
  const auth = useAuth();
  const uid = auth?.user?.uid ?? 'anonymous';
  const tier = auth?.tier ?? 'anonymous';
  return useQuery({
    queryKey: ['video-restore', 'capabilities', uid, tier],
    queryFn: fetchRestoreCapabilities,
    // While the account resolves, the anonymous answer would be the wrong one to cache.
    enabled: !auth?.loading,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });
};

export default useRestoreCapabilities;
