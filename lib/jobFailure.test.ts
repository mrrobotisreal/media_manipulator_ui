import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase', () => ({ getCurrentIdToken: async () => 'tok' }));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'sess-1' }));

import enError from '@/i18n/locales/en-us/error/_core.json';
import { checkJobStatus } from './useGetJobStatus';
import { INTERRUPTED_BY_RESTART, jobFailureMessage } from './jobFailure';
import { parseVoiceoverJob } from './studio/voiceoverGenerate';
import { checkHeal } from './photo/aiApi';
import { createMmBackend } from './studio/studioBackend';

afterEach(() => vi.unstubAllGlobals());

const API_ENGLISH =
  'The server restarted while this job was running, so it stopped. It did not count against your daily allowance. Please run it again.';
const restartJob = { id: 'job-1', status: 'failed', error: API_ENGLISH, errorCode: INTERRUPTED_BY_RESTART };

// MM237: a job a restart cut off ends `failed` with errorCode interrupted_by_restart.
describe('jobFailureMessage (MM237)', () => {
  it('translates the restart code and leaves every other failure alone', () => {
    const t = (k: string) => (k === 'error:conversion.interruptedByRestart' ? 'Der Server wurde neu gestartet.' : k);
    expect(jobFailureMessage(restartJob, t)).toBe('Der Server wurde neu gestartet.');
    expect(jobFailureMessage({ error: 'Heal failed: x' }, t)).toBe('Heal failed: x');
    expect(jobFailureMessage({ errorCode: 'something_new', error: 'raw' }, t)).toBe('raw');
    expect(jobFailureMessage({}, t)).toBeUndefined();
  });

  it('falls back to the API text when the key is missing', () => {
    expect(jobFailureMessage(restartJob, (k) => k)).toBe(API_ENGLISH);
  });

  it('the en-US string is what the API sends, so old and new clients agree', () => {
    expect(enError.conversion.interruptedByRestart).toBe(API_ENGLISH);
    expect(jobFailureMessage(restartJob)).toBe(API_ENGLISH);
  });

  it('every job reader shows a failed snapshot, not a spinner', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(restartJob), { status: 200 })));
    const job = await checkJobStatus('job-1');
    expect(job.status).toBe('failed');
    expect(job.errorCode).toBe(INTERRUPTED_BY_RESTART);
    expect(job.error).toBe(API_ENGLISH);

    expect(parseVoiceoverJob(restartJob)).toMatchObject({ status: 'failed', error: API_ENGLISH });
    expect(createMmBackend().parseJob(restartJob)).toMatchObject({ status: 'failed', error: API_ENGLISH });
    const heal = await checkHeal('job-1', async () => new Response(JSON.stringify(restartJob), { status: 200 }));
    expect(heal).toEqual({ state: 'failed', error: API_ENGLISH });
  });
});
