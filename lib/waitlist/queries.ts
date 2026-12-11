'use client';

import { useMutation } from '@tanstack/react-query';

import { joinWaitlist, type JoinWaitlistInput, type WaitlistOutcome } from './api';

/**
 * TanStack Query mutation over POST /api/waitlist (MM180). The answer is an outcome, never a
 * thrown error, so the form reads `data` for every state and the cache keeps nothing: the
 * API gives the same 202 for every address on purpose.
 */
export function useJoinWaitlist() {
  return useMutation<WaitlistOutcome, never, JoinWaitlistInput>({
    mutationKey: ['waitlist', 'join'],
    mutationFn: (input) => joinWaitlist(input),
    retry: false,
  });
}
