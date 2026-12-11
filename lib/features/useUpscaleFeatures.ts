'use client';

import { useContext } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';

import { fetchPublicFeatures, type Upscale8xMethod } from './api';
import { PUBLIC_FEATURES_QUERY_KEY } from './useStems6';

// A form rendered outside the app's providers (a test, a host that mounts it alone) must not
// throw: it uses an idle client and reports "off", the same guard as useStems6.
let idleClient: QueryClient | null = null;
const idle = () => (idleClient ??= new QueryClient());

export interface UpscaleFeatures {
  /** AI_UPSCALE_8X_ENABLED: the form may offer 8x. */
  eightOn: boolean;
  /** How each model makes 8x (only while 8x is on). */
  methods: Record<string, Upscale8xMethod>;
  /** AI_UPSCALE_MAX_OUTPUT_PIXELS, or null when the API does not say (before MM195). */
  maxPixels: number | null;
}

const OFF: UpscaleFeatures = { eightOn: false, methods: {}, maxPixels: null };

/**
 * MM195: what the AI upscaler may offer, from GET /api/features. 8x is off and there is no limit
 * of the form's own while loading, on an API from before MM190/MM195 and on any failure: the API
 * refuses 8x while its switch is off and refuses an oversized result itself, so the form never
 * offers more than the server says. `enabled` keeps the request to the upscaler.
 */
export function useUpscaleFeatures(enabled = true): UpscaleFeatures {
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
  const data = query.data;
  if (!data) return OFF;
  return { eightOn: data.upscale8x === true, methods: data.upscale8xMethod ?? {}, maxPixels: data.upscaleMaxOutputPixels ?? null };
}
