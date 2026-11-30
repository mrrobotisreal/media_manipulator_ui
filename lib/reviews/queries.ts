'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from 'firebase/auth';

import { authedFetch } from '@/lib/auth/authedFetch';
import { useAuth } from '@/lib/auth/AuthProvider';
import { onAuthStateChange } from '@/lib/firebase';
import {
  deleteMyReview,
  fetchMyReview,
  postPromptEvent,
  saveMyReview,
  type PromptEvent,
  type Review,
  type ReviewFetcher,
  type ReviewPut,
  type ReviewsMe,
} from './api';

/**
 * TanStack Query hooks over lib/reviews/api.ts (MM151 decision 2). One cache entry,
 * `['reviews','me']`, read by the result strip, the editors' export strips and the account
 * panel; every mutation writes its answer back into it so all of them agree at once.
 */

export const REVIEWS_ME_KEY = ['reviews', 'me'] as const;

const fetcher: ReviewFetcher = (input, init) => authedFetch(input, init ?? {});

/** Who is asking, from AuthProvider on the site, or straight from Firebase in the chromeless editors. */
export interface ReviewIdentity {
  /** False until the identity check finished. */
  ready: boolean;
  uid: string | null;
  verified: boolean;
  /** The account's display name, for the attribution preview. */
  name: string | null;
  /** The resolved plan, when known (AuthProvider only). */
  tier: string | null;
  /** Opens the sign-in panel; null outside AuthProvider. */
  openSignIn: ((source: string) => void) | null;
}

/**
 * Preview and test seam: a provided identity replaces the auth lookup (a design harness, a
 * future admin preview). Production code never provides it.
 */
export const ReviewIdentityContext = React.createContext<ReviewIdentity | null>(null);

/**
 * `/photo` and `/motion` mount no AuthProvider (no account listener, no quota polling), so the
 * strip in their export dialogs listens to Firebase itself, like `components/photo/use-signed-in`.
 */
export function useReviewIdentity(): ReviewIdentity {
  const auth = useAuth();
  const [fbUser, setFbUser] = React.useState<User | null | undefined>(undefined);
  React.useEffect(() => {
    if (auth) return;
    return onAuthStateChange((u) => setFbUser(u));
  }, [auth]);
  const override = React.useContext(ReviewIdentityContext);
  if (override) return override;
  if (auth) {
    const user = auth.user;
    return {
      ready: !auth.loading,
      uid: user?.uid ?? null,
      verified: !!user && (auth.emailVerified ?? user.emailVerified),
      name: user?.displayName ?? null,
      tier: auth.tier,
      openSignIn: (source) => auth.openAuth({ intent: 'signin', source }),
    };
  }
  return {
    ready: fbUser !== undefined,
    uid: fbUser?.uid ?? null,
    verified: !!fbUser?.emailVerified,
    name: fbUser?.displayName ?? null,
    tier: null,
    openSignIn: null,
  };
}

/**
 * GET /api/reviews/me: `null` data means the routes are off (404) and every surface hides.
 * Enabled only for a signed-in, verified account. The cache is dropped when the account
 * changes, so a sign-out never shows the previous person's review.
 */
export function useMyReview(identity: Pick<ReviewIdentity, 'uid' | 'verified'>, enabled = true) {
  const qc = useQueryClient();
  const lastUid = React.useRef(identity.uid);
  React.useEffect(() => {
    if (lastUid.current !== identity.uid) {
      lastUid.current = identity.uid;
      qc.removeQueries({ queryKey: REVIEWS_ME_KEY });
    }
  }, [identity.uid, qc]);
  return useQuery<ReviewsMe | null>({
    queryKey: REVIEWS_ME_KEY,
    queryFn: () => fetchMyReview(fetcher),
    enabled: enabled && !!identity.uid && identity.verified,
    staleTime: 5 * 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
  });
}

/** Writes a saved review into the cache: it is answered, so no surface asks again. */
function storeReview(qc: ReturnType<typeof useQueryClient>, review: Review | null) {
  qc.setQueryData<ReviewsMe | null>(REVIEWS_ME_KEY, (old) =>
    old
      ? {
          ...old,
          review,
          prompt: review ? { eligible: false, reason: 'has_review', next_eligible_at: null } : old.prompt,
        }
      : old,
  );
}

/** PUT /api/reviews/me. */
export function useSaveReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: ReviewPut; keepalive?: boolean }) => saveMyReview(fetcher, input.body, { keepalive: input.keepalive }),
    onSuccess: (review) => storeReview(qc, review),
  });
}

/** DELETE /api/reviews/me. */
export function useDeleteReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => deleteMyReview(fetcher),
    onSuccess: () => storeReview(qc, null),
  });
}

/**
 * POST /api/reviews/prompt-events. Fire-and-forget: the ladder is the server's, and a lost
 * event only means the ask may come back sooner. Any answer closes the prompt for this
 * session in the cache.
 */
export function usePromptEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PromptEvent & { keepalive?: boolean }) => {
      const { keepalive, ...event } = input;
      return postPromptEvent(fetcher, event, { keepalive });
    },
    onMutate: (input) => {
      if (input.action === 'shown') return;
      qc.setQueryData<ReviewsMe | null>(REVIEWS_ME_KEY, (old) =>
        old ? { ...old, prompt: { ...old.prompt, eligible: false, reason: input.action === 'never' ? 'opted_out' : 'cooldown' } } : old,
      );
    },
  });
}
