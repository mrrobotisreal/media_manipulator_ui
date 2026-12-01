/**
 * MM158: the backlit radio player and the voice showcase that uses it.
 *
 * jsdom has no media pipeline, no Web Audio and no canvas: play()/pause() are faked to flip
 * `paused` and fire the media events, AudioContext is a fake that counts its graph, and the
 * canvas's 2D context is absent (the waveform draws nothing, the player still works).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const track = vi.hoisted(() => vi.fn());
vi.mock('@/lib/analytics', () => ({
  analytics: { track },
  EVENTS: { FEATURE_USED: 'feature_used', CTA_CLICKED: 'cta_clicked' },
}));

import { RADIO_PLAYER_COPY_EN, RadioPlayer, formatClock } from './radio-player';
import { analyserFor, resetRadioAudioForTests } from './radio-audio';
import { boltPoints, decimatePeaks } from './lightning-waveform';
import { VoiceShowcase, type VoiceShowcaseCopy } from './voice-showcase';

const paused = new WeakMap<HTMLMediaElement, boolean>();

function fakeMedia() {
  const proto = HTMLMediaElement.prototype;
  vi.spyOn(proto, 'paused', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return paused.get(this) ?? true;
  });
  vi.spyOn(proto, 'play').mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) === false) return Promise.resolve();
    paused.set(this, false);
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  });
  vi.spyOn(proto, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (paused.get(this) ?? true) return;
    paused.set(this, true);
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(proto, 'load').mockImplementation(function (this: HTMLMediaElement) {
    paused.set(this, true);
    this.dispatchEvent(new Event('emptied'));
  });
  const times = new WeakMap<HTMLMediaElement, number>();
  vi.spyOn(proto, 'currentTime', 'get').mockImplementation(function (this: HTMLMediaElement) {
    return times.get(this) ?? 0;
  });
  vi.spyOn(proto, 'currentTime', 'set').mockImplementation(function (this: HTMLMediaElement, v: number) {
    times.set(this, v);
  });
  vi.spyOn(proto, 'duration', 'get').mockReturnValue(NaN);
}

class FakeAudioContext {
  static made = 0;
  static sources = 0;
  state = 'suspended';
  destination = {};
  resume = vi.fn(() => {
    this.state = 'running';
    return Promise.resolve();
  });
  constructor() {
    FakeAudioContext.made++;
  }
  createAnalyser() {
    return { fftSize: 2048, connect: vi.fn(), getFloatTimeDomainData: vi.fn() };
  }
  createMediaElementSource() {
    FakeAudioContext.sources++;
    return { connect: vi.fn() };
  }
}

const COPY: VoiceShowcaseCopy = {
  languageLabel: 'Demo language',
  languageHint: 'Both scenes switch together.',
  voices: {
    'mr-wintrow': { role: 'Narration', description: 'd', demoTitle: 'The Last Exit', demoDescription: 'dd', useVoice: 'Use Mr. Wintrow' },
    obsidian: { role: 'Characters', description: 'd', demoTitle: 'Obsidian scene', demoDescription: 'dd', useVoice: 'Use Obsidian' },
  },
};

function player(props: Partial<React.ComponentProps<typeof RadioPlayer>> = {}) {
  return render(
    <RadioPlayer label="Mr. Wintrow: The Last Exit (English)" copy={RADIO_PLAYER_COPY_EN} durationHint={45} {...props}>
      <source src="/audio/voices/mr-wintrow-en.webm" type="audio/webm" />
    </RadioPlayer>,
  );
}

const audioOf = (root: HTMLElement) => root.querySelector('audio')!;

beforeEach(() => {
  fakeMedia();
  // jsdom has no canvas backend: the waveform's no-context path (draws nothing).
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  resetRadioAudioForTests();
  FakeAudioContext.made = 0;
  FakeAudioContext.sources = 0;
  track.mockClear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RadioPlayer (MM158)', () => {
  it('wraps a real <audio> with the sources, preload="none", lang and the accessible name', () => {
    const { container } = player({ lang: 'en' });
    const audio = audioOf(container);
    expect(audio.getAttribute('preload')).toBe('none');
    expect(audio.getAttribute('lang')).toBe('en');
    expect(audio.hasAttribute('controls')).toBe(false);
    expect(audio.querySelector('source')?.getAttribute('src')).toBe('/audio/voices/mr-wintrow-en.webm');
    expect(screen.getByRole('group', { name: 'Mr. Wintrow: The Last Exit (English)' })).toBeTruthy();
    expect(container.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByTestId('radio-player').className).toMatch(/^mm-motion-always /);
  });

  it('the button toggles the element and its label', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { container } = player();
    const audio = audioOf(container);
    const button = screen.getByTestId('radio-toggle');
    expect(button.getAttribute('aria-label')).toBe('Play Mr. Wintrow: The Last Exit (English)');
    await act(async () => fireEvent.click(button));
    expect(audio.paused).toBe(false);
    expect(button.getAttribute('aria-label')).toBe('Pause Mr. Wintrow: The Last Exit (English)');
    expect(screen.getByTestId('radio-player').hasAttribute('data-playing')).toBe(true);
    await act(async () => fireEvent.click(button));
    expect(audio.paused).toBe(true);
    expect(button.getAttribute('aria-label')).toBe('Play Mr. Wintrow: The Last Exit (English)');
  });

  it('the seek bar sets currentTime, with an aria-valuetext', () => {
    const { container } = player();
    const audio = audioOf(container);
    const seek = screen.getByTestId('radio-seek') as HTMLInputElement;
    expect(seek.getAttribute('aria-label')).toBe('Seek Mr. Wintrow: The Last Exit (English)');
    expect(seek.getAttribute('aria-valuetext')).toBe('0:00 of 0:45');
    fireEvent.change(seek, { target: { value: '12' } });
    expect(audio.currentTime).toBe(12);
    expect(seek.getAttribute('aria-valuetext')).toBe('0:12 of 0:45');
  });

  it('keyboard: arrows seek 5 s, Home/End jump, Space plays and pauses', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { container } = player();
    const audio = audioOf(container);
    const seek = screen.getByTestId('radio-seek');
    fireEvent.keyDown(seek, { key: 'ArrowRight' });
    expect(audio.currentTime).toBe(5);
    fireEvent.keyDown(seek, { key: 'ArrowRight' });
    fireEvent.keyDown(seek, { key: 'ArrowLeft' });
    expect(audio.currentTime).toBe(5);
    fireEvent.keyDown(seek, { key: 'ArrowLeft' });
    fireEvent.keyDown(seek, { key: 'ArrowLeft' });
    expect(audio.currentTime).toBe(0);
    fireEvent.keyDown(seek, { key: 'End' });
    expect(audio.currentTime).toBe(45);
    fireEvent.keyDown(seek, { key: 'Home' });
    expect(audio.currentTime).toBe(0);
    await act(async () => fireEvent.keyDown(seek, { key: ' ' }));
    expect(audio.paused).toBe(false);
    await act(async () => fireEvent.keyDown(seek, { key: ' ' }));
    expect(audio.paused).toBe(true);
  });

  it('builds the analyser once, on the first play, and resumes the suspended context', async () => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const { container } = player();
    expect(FakeAudioContext.made).toBe(0);
    const button = screen.getByTestId('radio-toggle');
    for (let i = 0; i < 3; i++) {
      await act(async () => fireEvent.click(button));
      await act(async () => fireEvent.click(button));
    }
    expect(FakeAudioContext.made).toBe(1);
    expect(FakeAudioContext.sources).toBe(1);
    // The same element again (a language switch reloads it): the WeakMap hands back the node.
    const audio = audioOf(container);
    expect(analyserFor(audio)).toBe(analyserFor(audio));
    expect(FakeAudioContext.sources).toBe(1);
  });

  it('falls back without Web Audio: no AudioContext, or one that throws', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { container, unmount } = player();
    await act(async () => fireEvent.click(screen.getByTestId('radio-toggle')));
    expect(audioOf(container).paused).toBe(false);
    expect(analyserFor(audioOf(container))).toBeNull();
    unmount();

    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('no audio device');
        }
      },
    );
    const again = player();
    await act(async () => fireEvent.click(screen.getByTestId('radio-toggle')));
    expect(audioOf(again.container).paused).toBe(false);
    expect(screen.getByTestId('radio-player').hasAttribute('data-playing')).toBe(true);
  });

  it('formats the clock and decimates the waveform by peaks', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(114.6)).toBe('1:54');
    expect(formatClock(NaN)).toBe('0:00');
    const out = new Float32Array(4);
    decimatePeaks([0.1, -0.5, 0.2, 0.3, 0, 0.05, -0.1, 0.9], out);
    expect(Array.from(out).map((v) => Math.round(v * 100) / 100)).toEqual([-0.5, 0.3, 0.05, 0.9]);
    expect(boltPoints(100)).toBe(48);
    expect(boltPoints(420)).toBe(70);
    expect(boltPoints(2000)).toBe(96);
  });
});

describe('the bolt animates only while playing (MM158)', () => {
  it('runs rAF while playing, settles to a still frame on pause, and draws the procedural bolt', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const ctx = new Proxy({} as Record<string | symbol, unknown>, {
      get: (t, k) => (k in t ? t[k] : (t[k] = vi.fn())),
      set: (t, k, v) => ((t[k] = v), true),
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 420, height: 48 } as DOMRect);
    const queue: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const frames = (n: number) => {
      for (let i = 0; i < n && queue.length; i++) queue.shift()!(i * 16);
    };

    player();
    frames(40);
    expect(queue).toHaveLength(0);
    const strokes = () => (ctx.stroke as ReturnType<typeof vi.fn>).mock.calls.length;
    const atRest = strokes();
    expect(atRest).toBeGreaterThan(0);

    await act(async () => fireEvent.click(screen.getByTestId('radio-toggle')));
    frames(30);
    expect(queue).toHaveLength(1);
    expect(strokes()).toBeGreaterThan(atRest + 30 * 3);

    await act(async () => fireEvent.click(screen.getByTestId('radio-toggle')));
    frames(200);
    expect(queue).toHaveLength(0);
  });
});

describe('VoiceShowcase with the radio player (MM158)', () => {
  beforeEach(() => vi.stubGlobal('AudioContext', undefined));

  it('fires the play event once per voice + language and complete on end', async () => {
    const { container } = render(<VoiceShowcase copy={COPY} placement="voices_page" />);
    const [first] = screen.getAllByTestId('radio-toggle');
    await act(async () => fireEvent.click(first));
    await act(async () => fireEvent.click(first));
    await act(async () => fireEvent.click(first));
    const plays = track.mock.calls.filter(([, p]) => p.action === 'play');
    expect(plays).toEqual([
      ['feature_used', { feature: 'voice_demo', action: 'play', value: { voice: 'mr-wintrow', lang: 'en', placement: 'voices_page' } }],
    ]);
    fireEvent(container.querySelectorAll('audio')[0], new Event('ended'));
    expect(track.mock.calls.filter(([, p]) => p.action === 'complete')).toHaveLength(1);
  });

  it('plays one demo at a time', async () => {
    const { container } = render(<VoiceShowcase copy={COPY} placement="home" compact />);
    const [a, b] = Array.from(container.querySelectorAll('audio'));
    const [ta, tb] = screen.getAllByTestId('radio-toggle');
    await act(async () => fireEvent.click(ta));
    expect(a.paused).toBe(false);
    await act(async () => fireEvent.click(tb));
    expect(b.paused).toBe(false);
    expect(a.paused).toBe(true);
    expect(ta.getAttribute('aria-label')).toMatch(/^Play /);
  });

  it('a language switch reloads the same element and reports a new play', async () => {
    const { container } = render(<VoiceShowcase copy={COPY} placement="voices_page" />);
    const audio = container.querySelectorAll('audio')[0];
    await act(async () => fireEvent.click(screen.getAllByTestId('radio-toggle')[0]));
    await act(async () => fireEvent.change(screen.getByLabelText('Demo language'), { target: { value: 'ru' } }));
    expect(container.querySelectorAll('audio')[0]).toBe(audio);
    expect(audio.paused).toBe(true);
    expect(audio.getAttribute('lang')).toBe('ru');
    expect(audio.querySelector('source')?.getAttribute('src')).toBe('/audio/voices/mr-wintrow-ru.webm');
    expect(screen.getByRole('group', { name: 'Mr. Wintrow: The Last Exit (Русский)' })).toBeTruthy();
    await act(async () => fireEvent.click(screen.getAllByTestId('radio-toggle')[0]));
    expect(track.mock.calls.filter(([, p]) => p.action === 'play').map(([, p]) => p.value.lang)).toEqual(['en', 'ru']);
  });
});

describe("Apple engine: AAC first for the analyser (Web Audio reads WebM/Opus as silence there)", () => {
  it("keeps the caller's order everywhere else, and moves audio/mp4 first when asked", async () => {
    const { orderSources } = await import('./radio-player');
    const kids = [<source key="w" src="/a.webm" type='audio/webm; codecs="opus"' />, <source key="m" src="/a.m4a" type="audio/mp4" />];
    expect(orderSources(kids, false)).toBe(kids);
    const reordered = orderSources(kids, true) as React.ReactElement<{ src: string }>[];
    expect(reordered.map((c) => c.props.src)).toEqual(['/a.m4a', '/a.webm']);
  });

  it("detects Apple's engine by its vendor string AND GestureEvent", async () => {
    const { prefersAacForAnalyser } = await import('./radio-player');
    const w = window as { GestureEvent?: unknown };
    const vendor = vi.spyOn(navigator, 'vendor', 'get').mockReturnValue('Apple Computer, Inc.');
    try {
      expect(prefersAacForAnalyser()).toBe(false);
      w.GestureEvent = function GestureEvent() {};
      expect(prefersAacForAnalyser()).toBe(true);
      vendor.mockReturnValue('Google Inc.');
      expect(prefersAacForAnalyser()).toBe(false);
    } finally {
      delete w.GestureEvent;
      vendor.mockRestore();
    }
  });
});
