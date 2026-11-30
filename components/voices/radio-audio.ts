/**
 * MM158: the Web Audio graph behind the radio player's live waveform.
 *
 *   <audio> → MediaElementAudioSourceNode → AnalyserNode → destination
 *
 * An element can feed only one MediaElementAudioSourceNode in its lifetime, so the graph is
 * built once per element and remembered in a WeakMap. A language switch calls load() on the
 * same element; the node survives that and is reused. One AudioContext is shared by every
 * player on the page (browsers cap how many a page may open).
 *
 * Everything here is optional. No Web Audio, or a constructor that throws, caches `null` for
 * the element and the player falls back to a procedural bolt while the audio plays as usual.
 */

type AudioContextCtor = typeof AudioContext;

let shared: AudioContext | null = null;
const graphs = new WeakMap<HTMLMediaElement, AnalyserNode | null>();

/** Samples per analyser read: about 85 ms of audio at 48 kHz, enough to read as a bolt. */
export const RADIO_FFT_SIZE = 4096;

function audioContextCtor(): AudioContextCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext;
}

/**
 * The analyser for `el`, building the graph on the first call. `null` means there is no
 * Web Audio here (the procedural fallback). Call it from the play gesture: a context made
 * outside one starts suspended.
 */
export function analyserFor(el: HTMLMediaElement): AnalyserNode | null {
  if (graphs.has(el)) return graphs.get(el) ?? null;
  let node: AnalyserNode | null = null;
  try {
    const Ctor = audioContextCtor();
    if (Ctor) {
      if (!shared) {
        shared = new Ctor();
        // iOS: route Web Audio like media playback, so the ring/silent switch does not mute
        // it (the bare <audio> element never obeyed the switch). Safari 16.4+.
        const nav = navigator as Navigator & { audioSession?: { type: string } };
        if (nav.audioSession) nav.audioSession.type = 'playback';
      }
      // The analyser is wired to the speakers before the element is captured: once
      // createMediaElementSource succeeds, the element is only heard through the graph.
      const analyser = shared.createAnalyser();
      analyser.fftSize = RADIO_FFT_SIZE;
      analyser.connect(shared.destination);
      const source = shared.createMediaElementSource(el);
      source.connect(analyser);
      node = analyser;
    }
  } catch {
    node = null;
  }
  graphs.set(el, node);
  return node;
}

/** Resume the shared context if the browser suspended it (autoplay policy, tab switch). */
export function resumeRadioAudio(): void {
  if (shared && shared.state === 'suspended') void shared.resume().catch(() => undefined);
}

/** Tests only: forget the shared context so each test can install its own fake. */
export function resetRadioAudioForTests(): void {
  shared = null;
}
