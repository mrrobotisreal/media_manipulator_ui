import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { FakeIDBFactory } from '@/lib/vector/testing/fakeIndexedDb';
import { FakeRecorder, FakeStream, fakeMediaDevices, refusal, type FakeMediaDevices } from '@/lib/recorder/testing/fakeMedia';

// MM203 acceptance 2: with faked browser media, each mode asks for the right sources, a
// refusal shows the help, and a finished recording is handed to exactly the chosen tool.

const nav = vi.hoisted(() => ({ search: new URLSearchParams(), push: vi.fn() }));
const track = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useSearchParams: () => nav.search, useRouter: () => ({ push: nav.push }) }));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({ t: (k: string) => k, formatFileSize: (n: number) => `${n} B`, language: { code: 'en-US' } }),
}));
vi.mock('@/lib/analytics', async (orig) => ({ ...(await orig<typeof import('@/lib/analytics')>()), analytics: { track } }));
// The remux is proved in lib/recorder/finalize.test.ts; here the raw bytes are kept.
vi.mock('mediabunny', () => {
  throw new Error('not in this test');
});

import RecorderPanel from './recorder-panel';
import { takeRecorderHandoff } from '@/lib/recorder/handoff';

const originalIdb = globalThis.indexedDB;
let media: FakeMediaDevices;

beforeEach(() => {
  nav.search = new URLSearchParams();
  nav.push.mockReset();
  track.mockReset();
  media = fakeMediaDevices();
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: media });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('MediaStream', FakeStream);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:rec', revokeObjectURL: () => undefined }));
  Object.defineProperty(globalThis, 'indexedDB', { value: new FakeIDBFactory(), configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(globalThis, 'indexedDB', { value: originalIdb, configurable: true, writable: true });
});

async function press(name: string) {
  const button = await screen.findByRole('button', { name });
  await act(async () => {
    fireEvent.click(button);
  });
}

describe('RecorderPanel (MM203)', () => {
  it('says first that nothing is uploaded, and opens on the ?mode= it was given', () => {
    nav.search = new URLSearchParams('mode=camera');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    expect(screen.getByTestId('recorder-local-note').textContent).toContain('recorder.localNote');
    expect(screen.getByTestId('recorder-panel').dataset.mode).toBe('camera');
    // Nothing is asked for before Record (decision 9).
    expect(media.getUserMedia).not.toHaveBeenCalled();
    expect(media.getDisplayMedia).not.toHaveBeenCalled();
  });

  it('screen mode asks for the screen with the tab sound, then the microphone', async () => {
    nav.search = new URLSearchParams('mode=screen');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    expect(media.getDisplayMedia).toHaveBeenCalledTimes(1);
    expect(media.getDisplayMedia.mock.calls[0][0]).toMatchObject({ audio: { suppressLocalAudioPlayback: false }, systemAudio: 'include' });
    expect(media.getUserMedia).toHaveBeenCalledWith({ audio: expect.any(Object) });
    expect(await screen.findByRole('button', { name: 'recorder.stop' })).toBeTruthy();
    expect(track).toHaveBeenCalledWith('recorder_started', { mode: 'screen', surface: 'tool_page', audio: 'mic' }, { tool_slug: 'recorder' });
  });

  it('screen mode without the tab sound where the browser cannot record it', async () => {
    nav.search = new URLSearchParams('mode=screen');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio={false} />);
    expect(screen.getByTestId('recorder-no-system-sound')).toBeTruthy();
    await press('recorder.record');
    expect(media.getDisplayMedia.mock.calls[0][0]).toMatchObject({ audio: false });
  });

  it('camera mode asks for the camera and the microphone together', async () => {
    nav.search = new URLSearchParams('mode=camera');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    expect(media.getDisplayMedia).not.toHaveBeenCalled();
    expect(media.getUserMedia).toHaveBeenCalledTimes(1);
    expect(media.getUserMedia.mock.calls[0][0]).toMatchObject({ video: expect.any(Object), audio: expect.any(Object) });
  });

  it('microphone mode asks for sound only', async () => {
    nav.search = new URLSearchParams('mode=audio');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    expect(media.getDisplayMedia).not.toHaveBeenCalled();
    expect(media.getUserMedia.mock.calls[0][0]).toEqual({ audio: expect.any(Object) });
    expect(media.getUserMedia.mock.calls[0][0]).not.toHaveProperty('video');
  });

  it('a refused camera shows how to allow it, and nothing is recorded or sent', async () => {
    nav.search = new URLSearchParams('mode=camera');
    media.getUserMedia.mockRejectedValue(refusal('NotAllowedError'));
    FakeRecorder.last = null;
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    const help = screen.getByTestId('recorder-refusal');
    expect(help.textContent).toContain('recorder.refused.camera');
    expect(help.dataset.help).toMatch(/^recorder\.help\.denied\.camera\./);
    expect(FakeRecorder.last).toBeNull();
    expect(track).not.toHaveBeenCalled();
  });

  it('macOS blocking the screen names the system setting', async () => {
    nav.search = new URLSearchParams('mode=screen');
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36');
    media.getDisplayMedia.mockRejectedValue(refusal('NotAllowedError', 'Permission denied by system'));
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    expect(screen.getByTestId('recorder-refusal').dataset.help).toBe('recorder.help.osBlocked.mac.screen');
  });

  it('where the screen cannot be captured (phones) the mode is not offered and the page says why', () => {
    render(<RecorderPanel modes={['camera', 'audio']} systemAudio={false} />);
    expect(screen.queryByRole('radio', { name: /recorder\.modes\.screen/ })).toBeNull();
    expect(screen.getByTestId('recorder-no-screen').textContent).toContain('recorder.noScreen');
    expect(screen.getByTestId('recorder-panel').dataset.mode).toBe('camera');
  });

  it('stop, play back, then "Trim" hands the file to the trimmer only, once', async () => {
    nav.search = new URLSearchParams('mode=camera');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    await press('recorder.stop');
    await waitFor(() => expect(screen.getByTestId('recorder-result')).toBeTruthy());
    expect(track).toHaveBeenCalledWith('recorder_completed', expect.objectContaining({ mode: 'camera', surface: 'tool_page', container: 'webm', stopped_by: 'user' }), { tool_slug: 'recorder' });
    await waitFor(() => expect(document.querySelector('video[src="blob:rec"][controls]')).toBeTruthy());
    await press('recorder.result.send.trim');
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/tools/video-trimmer?handoff=recorder'));
    // Another tool cannot take it; the trimmer takes it exactly once.
    expect(await takeRecorderHandoff('compress-video')).toBeNull();
    const file = await takeRecorderHandoff('video-trimmer');
    expect(file?.name).toMatch(/^recorder\.fileName\.camera .*\.webm$/);
    expect(await file?.text()).toBe('slice-1slice-2');
    expect(await takeRecorderHandoff('video-trimmer')).toBeNull();
  });

  it('a microphone recording offers no Compress and sends Transcribe to the audio transcriber', async () => {
    nav.search = new URLSearchParams('mode=audio');
    render(<RecorderPanel modes={['screen', 'camera', 'audio']} systemAudio />);
    await press('recorder.record');
    await press('recorder.stop');
    await waitFor(() => expect(screen.getByTestId('recorder-result')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'recorder.result.send.compress' })).toBeNull();
    await press('recorder.result.send.transcribe');
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/tools/transcribe-audio?handoff=recorder'));
  });
});
