'use client';

import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';

import { fetchPublicFeatures } from './api';
import { PUBLIC_FEATURES_QUERY_KEY } from './useStems6';

// A form rendered outside the app's providers (a test, a host that mounts it alone) must not
// throw: it uses an idle client and reports "off", the same guard as useStems6.
let idleClient: QueryClient | null = null;
const idle = () => (idleClient ??= new QueryClient());

/**
 * MM200: whether the transcription pages may offer "Label speakers" (`speakers` from
 * GET /api/features, the server's TRANSCRIBE_SPEAKERS_ENABLED). Off while loading, on an API from
 * before MM190/MM200 and on any failure: the API refuses a speakers request while the switch is
 * off, so the option must never show before the endpoint says it is on.
 *
 * The query key is the one every reader of /api/features shares (MM201's six-stem check), so a
 * page asks the endpoint once.
 */
export function useSpeakersEnabled(enabled = true): boolean {
  const client = useContext(QueryClientContext);
  const query = useQuery(
    {
      queryKey: PUBLIC_FEATURES_QUERY_KEY,
      queryFn: () => fetchPublicFeatures(),
      enabled: enabled && client !== undefined,
      // The endpoint caches for five minutes; the switch changes only on a server restart.
      staleTime: 5 * 60_000,
      retry: false,
    },
    client ?? idle(),
  );
  return query.data?.speakers === true;
}
