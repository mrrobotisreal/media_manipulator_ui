'use client';

import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';

import { fetchPublicFeatures } from './api';

/** One query key for GET /api/features, shared by every reader on the page. */
export const PUBLIC_FEATURES_QUERY_KEY = ['public-features'] as const;

// The audio form also renders outside the app's providers (unit tests, and any host that
// mounts the form alone). There it must not throw: it uses an idle client and reports "off".
let idleClient: QueryClient | null = null;
const idle = () => (idleClient ??= new QueryClient());

/**
 * MM201: whether the vocal remover may offer six stems (`stems6` from GET /api/features, the
 * server's AI_DEMUCS_6S_ENABLED). Off while loading, on an API from before MM190/MM201 and on
 * any failure: the form then offers 2 and 4, which every API that has the split accepts.
 * `enabled` lets the form ask only on the vocal remover page.
 */
export function useStems6(enabled = true): boolean {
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
  return query.data?.stems6 === true;
}
