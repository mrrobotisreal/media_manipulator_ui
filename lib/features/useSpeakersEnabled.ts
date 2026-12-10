'use client';

import { useQuery } from '@tanstack/react-query';

import { fetchPublicFeatures } from './api';

/**
 * MM200: whether the transcription pages may offer "Label speakers" (`speakers` from
 * GET /api/features, the server's TRANSCRIBE_SPEAKERS_ENABLED). Off while loading, on an API from
 * before MM190/MM200 and on any failure: the API refuses a speakers request while the switch is
 * off, so the option must never show before the endpoint says it is on.
 *
 * The query key is the one every reader of /api/features shares (MM201's six-stem check reads the
 * same response), so a page asks the endpoint once.
 */
export function useSpeakersEnabled(enabled = true): boolean {
  const query = useQuery({
    queryKey: ['public-features'],
    queryFn: () => fetchPublicFeatures(),
    enabled,
    // The endpoint caches for five minutes; the switch changes only on a server restart.
    staleTime: 5 * 60_000,
    retry: false,
  });
  return query.data?.speakers === true;
}
