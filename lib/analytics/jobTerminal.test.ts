/**
 * The terminal half of the job funnel: job_completed / job_failed exactly once per job id per
 * page load, from either poller, with the catalog's props (no server error text).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ track: vi.fn(), activation: vi.fn() }));
vi.mock('./client', () => ({ analytics: { track: h.track } }));
vi.mock('./activationEvents', () => ({ activationEvents: { jobCompleted: h.activation } }));

import { markJobSpeakers, markJobStarted, resetJobTimingsForTests } from './jobTimings';
import { reportJobTerminal, resetJobTerminalForTests, resultFormatOf } from './jobTerminal';
import { noteJobScale } from './jobScale';
import { noteJobStems, resetJobStemsForTests } from './jobStems';

beforeEach(() => {
  h.track.mockReset();
  h.activation.mockReset();
  resetJobTerminalForTests();
  resetJobTimingsForTests();
  resetJobStemsForTests();
});

describe('reportJobTerminal', () => {
  it('reports a completed job once, with duration, output and queue wait, plus activation', () => {
    markJobStarted('j1', 'compress-video', 'video');
    const job = { id: 'j1', status: 'completed', resultSizeBytes: 42, resultFileName: 'my wedding.mp4', queueWaitMs: 1200 };
    expect(reportJobTerminal(job)).toBe('completed');
    expect(reportJobTerminal({ ...job })).toBeNull();
    expect(h.track).toHaveBeenCalledTimes(1);
    const [name, props, opts] = h.track.mock.calls[0];
    expect(name).toBe('job_completed');
    expect(props).toMatchObject({ job_id: 'j1', output_bytes: 42, output_format: 'mp4', queue_wait_ms: 1200 });
    expect(typeof props.duration_ms).toBe('number');
    // The tool and media kind the job was started under, not the page's current context.
    expect(opts).toEqual({ job_id: 'j1', tool_slug: 'compress-video', media_kind: 'video' });
    expect(h.activation).toHaveBeenCalledTimes(1);
  });

  it('a failed job reports the fixed reason and the stage, never the server error text', () => {
    expect(reportJobTerminal({ id: 'j2', status: 'failed', currentStage: 'Upscale', error: 'ffmpeg: /tmp/passport scan.jpg' } as never)).toBe('failed');
    expect(h.track).toHaveBeenCalledWith(
      'job_failed',
      { job_id: 'j2', duration_ms: undefined, reason: 'processing_failed', stage: 'upscale' },
      { job_id: 'j2' },
    );
    expect(h.activation).not.toHaveBeenCalled();
  });

  it('MM200: a transcription repeats its speakers on|off on the terminal event; other jobs carry none', () => {
    markJobStarted('t1', 'transcribe-audio', 'audio');
    markJobSpeakers('t1', 'on');
    reportJobTerminal({ id: 't1', status: 'completed', resultFileName: 'talk.vtt' });
    expect(h.track.mock.calls[0][1]).toMatchObject({ job_id: 't1', speakers: 'on' });
    markJobStarted('t2', 'transcribe-audio', 'video');
    markJobSpeakers('t2', 'off');
    reportJobTerminal({ id: 't2', status: 'failed', currentStage: 'transcribe' });
    expect(h.track.mock.calls[1][1]).toMatchObject({ job_id: 't2', speakers: 'off', reason: 'processing_failed' });
    markJobStarted('c1', 'compress-video', 'video');
    reportJobTerminal({ id: 'c1', status: 'completed' });
    expect(h.track.mock.calls[2][1]).not.toHaveProperty('speakers');
    // A job that was never started in this tab is not given one.
    markJobSpeakers('ghost', 'on');
    reportJobTerminal({ id: 'ghost', status: 'completed' });
    expect(h.track.mock.calls[3][1]).not.toHaveProperty('speakers');
  });

  it('MM201: a stem split carries its count on job_completed and job_failed', () => {
    noteJobStems('s1', { ai: { operation: 'split_stems', stems: 4 } });
    noteJobStems('s2', { ai: { operation: 'split_stems', stems: 2 } });
    reportJobTerminal({ id: 's1', status: 'completed', resultFileName: 'Song_stems.zip' });
    reportJobTerminal({ id: 's2', status: 'failed', currentStage: 'Separating' });
    expect(h.track.mock.calls[0][1]).toMatchObject({ job_id: 's1', stems: 4, output_format: 'zip' });
    expect(h.track.mock.calls[1][1]).toMatchObject({ job_id: 's2', stems: 2 });
    reportJobTerminal({ id: 'plain', status: 'completed' });
    expect(h.track.mock.calls[2][1]).not.toHaveProperty('stems');
  });

  it('MM195: an AI upscale carries its size on job_completed and job_failed', () => {
    noteJobScale('u1', { ai: { operation: 'ai_upscale', upscaleScale: 8 } });
    noteJobScale('u2', { ai: { operation: 'ai_upscale', upscaleScale: 2 } });
    reportJobTerminal({ id: 'u1', status: 'completed', resultFileName: 'converted.png' });
    reportJobTerminal({ id: 'u2', status: 'failed', currentStage: 'Upscale' });
    expect(h.track.mock.calls[0][1]).toMatchObject({ job_id: 'u1', scale: 8, output_format: 'png' });
    expect(h.track.mock.calls[1][1]).toMatchObject({ job_id: 'u2', scale: 2, reason: 'processing_failed' });
    reportJobTerminal({ id: 'plain2', status: 'completed' });
    expect(h.track.mock.calls[2][1]).not.toHaveProperty('scale');
  });

  it('a stage that is not a short identifier falls back to processing', () => {
    reportJobTerminal({ id: 'j3', status: 'failed', currentStage: 'step for /home/a b.mov' });
    expect(h.track.mock.calls[0][1].stage).toBe('processing');
  });

  it('non-terminal snapshots report nothing and do not burn the job', () => {
    expect(reportJobTerminal({ id: 'j4', status: 'processing' })).toBeNull();
    expect(reportJobTerminal({ id: 'j4', status: 'completed' })).toBe('completed');
  });

  it('each job id is reported independently', () => {
    expect(reportJobTerminal({ id: 'a', status: 'completed' })).toBe('completed');
    expect(reportJobTerminal({ id: 'b', status: 'completed' })).toBe('completed');
    expect(h.track).toHaveBeenCalledTimes(2);
  });

  it('explicit options win over the recorded start', () => {
    markJobStarted('j5', 'home', 'video');
    reportJobTerminal({ id: 'j5', status: 'completed' }, { tool_slug: 'compress-video' });
    expect(h.track.mock.calls[0][2]).toMatchObject({ tool_slug: 'compress-video', media_kind: 'video' });
  });

  it('never throws when the client does', () => {
    h.track.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => reportJobTerminal({ id: 'j6', status: 'completed' })).not.toThrow();
  });

  it('still returns the outcome when analytics.track throws (toast / refund never depend on analytics)', () => {
    h.track.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(reportJobTerminal({ id: 'j7', status: 'completed' })).toBe('completed');
    expect(reportJobTerminal({ id: 'j8', status: 'failed' })).toBe('failed');
    // Still once per job: the repeat is null even though the first emission failed.
    expect(reportJobTerminal({ id: 'j7', status: 'completed' })).toBeNull();
  });
});

describe('resultFormatOf', () => {
  it('keeps only a plain extension', () => {
    expect(resultFormatOf('Trip Final.MP4')).toBe('mp4');
    expect(resultFormatOf('noext')).toBeUndefined();
    expect(resultFormatOf(undefined)).toBeUndefined();
    expect(resultFormatOf('a.this-is-not-an-ext')).toBeUndefined();
  });

  it('MM185: a target-size job repeats its compress props on job_completed and job_failed', () => {
    const tags = { compress_mode: 'target_size' as const, target_size_bytes: 20_000_000, target_preset: 'discord' as const };
    markJobStarted('t1', 'compress-video', 'video', tags);
    reportJobTerminal({ id: 't1', status: 'completed', resultSizeBytes: 19_100_000, resultFileName: 'clip.mp4' });
    expect(h.track.mock.calls.at(-1)![1]).toMatchObject(tags);
    markJobStarted('t2', 'compress-video', 'video', tags);
    reportJobTerminal({ id: 't2', status: 'failed' } as never);
    expect(h.track.mock.calls.at(-1)![0]).toBe('job_failed');
    expect(h.track.mock.calls.at(-1)![1]).toMatchObject(tags);
    markJobStarted('t3', 'compress-video', 'video', { compress_mode: 'quality' });
    reportJobTerminal({ id: 't3', status: 'completed', resultSizeBytes: 1, resultFileName: 'a.mp4' });
    expect(h.track.mock.calls.at(-1)![1]).toMatchObject({ compress_mode: 'quality' });
    expect(h.track.mock.calls.at(-1)![1]).not.toHaveProperty('target_size_bytes');
  });
});
