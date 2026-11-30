'use client';

import * as React from 'react';

/**
 * MM158: the radio player's waveform, drawn as a horizontal coral lightning bolt.
 *
 * Each frame reads the analyser's time-domain samples, keeps the strongest sample of each
 * slice (48–96 slices, by width) so the voice's peaks survive as sharp kinks, and draws one
 * jagged polyline between two "electrodes" at the window's ends. Four strokes, added with
 * `lighter`, make the light: a wide haze, a blurred coral glow, a coral body and a thin
 * near-white core. On the loudest peaks a short fork flickers off the bolt.
 *
 * The loop runs only while the audio plays, the canvas is on screen and the tab is visible.
 * On pause it eases the bolt down to a dim, nearly flat line over a few frames, then stops:
 * the paused bolt is a still frame. Without an analyser (no Web Audio) the bolt runs a
 * gentle procedural shimmer instead. Without a 2D context (jsdom) it draws nothing.
 *
 * Canvas 2D only: no WebGL, no motion library. Not gated on Reduce Motion (Mitch's standing
 * preference, the player root carries .mm-motion-always).
 */

const CORAL = '255, 107, 74';
const CORAL_BODY = '255, 132, 104';
const CORE = '255, 232, 224';

/** Rest brightness of the strokes, relative to full; live frames rise from 0.55 to 1. */
const REST_INTENSITY = 0.38;

/**
 * Peak-preserving decimation: `out[i]` is the sample with the largest magnitude in slice `i`
 * of `samples` (sign kept). A plain stride would skip the peaks that make the bolt jagged.
 */
export function decimatePeaks(samples: ArrayLike<number>, out: Float32Array): void {
  const n = out.length;
  const step = samples.length / n;
  for (let i = 0; i < n; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let best = 0;
    for (let j = from; j < to && j < samples.length; j++) {
      const v = samples[j];
      if (Math.abs(v) > Math.abs(best)) best = v;
    }
    out[i] = best;
  }
}

/** Slices across the bolt for a canvas `cssWidth` wide: one kink every ~6 px, 48–96 of them. */
export function boltPoints(cssWidth: number): number {
  return Math.max(48, Math.min(96, Math.round(cssWidth / 6)));
}

/** A fixed small zig-zag for the resting line, so even the paused bolt reads as a bolt. */
function restOffset(i: number): number {
  const h = Math.sin(i * 12.9898) * 43758.5453;
  return (h - Math.floor(h) - 0.5) * 2;
}

interface BoltState {
  ctx: CanvasRenderingContext2D | null;
  w: number;
  h: number;
  dpr: number;
  pts: Float32Array;
  tgt: Float32Array;
  buf: Float32Array<ArrayBuffer> | null;
  level: number;
  intensity: number;
  visible: boolean;
  raf: number;
}

export interface LightningWaveformProps {
  playing: boolean;
  /** The live analyser, read every frame; `null` runs the procedural bolt. */
  analyser: React.RefObject<AnalyserNode | null>;
  /** Called every frame with the smoothed loudness, 0 to 1 (the player's backlight). */
  onFrame?: (level: number) => void;
  className?: string;
}

export function LightningWaveform({ playing, analyser, onFrame, className }: LightningWaveformProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const playingRef = React.useRef(playing);
  const onFrameRef = React.useRef(onFrame);
  const kickRef = React.useRef<() => void>(() => undefined);
  const s = React.useRef<BoltState>({
    ctx: null,
    w: 0,
    h: 0,
    dpr: 1,
    pts: new Float32Array(48),
    tgt: new Float32Array(48),
    buf: null,
    level: 0,
    intensity: REST_INTENSITY,
    visible: true,
    raf: 0,
  });

  React.useEffect(() => {
    onFrameRef.current = onFrame;
  });

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const st = s.current;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;
    st.ctx = ctx;

    const draw = (now: number) => {
      const live = playingRef.current;
      const n = st.pts.length;
      const { tgt, pts } = st;
      const a = analyser.current;

      if (live && a) {
        if (!st.buf || st.buf.length !== a.fftSize) st.buf = new Float32Array(a.fftSize);
        a.getFloatTimeDomainData(st.buf);
        decimatePeaks(st.buf, tgt);
      } else if (live) {
        // Procedural fallback: syllable-like bursts of a gentle random bolt.
        const t = now / 1000;
        const syllable = Math.max(0, Math.sin(t * 6.3) * Math.sin(t * 1.7 + 1.1));
        const env = 0.05 + 0.2 * syllable;
        for (let i = 0; i < n; i++) tgt[i] = (Math.random() * 2 - 1) * env;
      } else {
        tgt.fill(0);
      }

      let peak = 0;
      for (let i = 0; i < n; i++) {
        // Soft clip: quiet speech still moves the bolt, shouts never leave the window.
        const shaped = Math.tanh(tgt[i] * 2.6);
        pts[i] += (shaped - pts[i]) * (live ? 0.62 : 0.28);
        peak = Math.max(peak, Math.abs(pts[i]));
      }
      st.level += (peak - st.level) * (peak > st.level ? 0.5 : 0.1);
      const goal = live ? 0.55 + 0.45 * Math.min(1, st.level * 1.4) : REST_INTENSITY;
      st.intensity += (goal - st.intensity) * 0.2;

      paint(st, live, peak);
      onFrameRef.current?.(live ? Math.min(1, st.level) : st.level * 0.5);
      return live || peak > 0.004 || st.intensity - REST_INTENSITY > 0.01;
    };

    const tick = (now: number) => {
      st.raf = 0;
      const more = draw(now);
      if (more && st.visible && !document.hidden) st.raf = requestAnimationFrame(tick);
    };
    const kick = () => {
      if (!st.raf && st.w > 0) st.raf = requestAnimationFrame(tick);
    };
    kickRef.current = kick;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (w === st.w && h === st.h) return;
      st.w = canvas.width = w;
      st.h = canvas.height = h;
      st.dpr = dpr;
      const n = boltPoints(rect.width);
      if (n !== st.pts.length) {
        st.pts = new Float32Array(n);
        st.tgt = new Float32Array(n);
      }
      if (!st.raf) paint(st, playingRef.current, 0);
      kick();
    };
    resize();

    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    ro?.observe(canvas);
    const io =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            st.visible = entry.isIntersecting;
            if (st.visible) kick();
          });
    io?.observe(canvas);
    const onVisibility = () => {
      if (!document.hidden) kick();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      if (st.raf) cancelAnimationFrame(st.raf);
      st.raf = 0;
      st.ctx = null;
      kickRef.current = () => undefined;
    };
  }, [analyser]);

  React.useEffect(() => {
    playingRef.current = playing;
    kickRef.current();
  }, [playing]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}

/** One frame of the bolt. `live` frames jitter; the rest frame is a fixed dim zig-zag. */
function paint(st: BoltState, live: boolean, peak: number): void {
  const { ctx, w, h, dpr, pts } = st;
  if (!ctx || w === 0 || h === 0) return;
  const n = pts.length;
  const k = st.intensity;
  const mid = h / 2;
  const amp = h / 2 - 7 * dpr;
  const pad = 7 * dpr;
  const span = w - pad * 2;
  const gap = span / (n - 1);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.shadowBlur = 0;
  ctx.clearRect(0, 0, w, h);

  // The window's reticle: a faint dotted centre line, like the scale on a tuning dial.
  ctx.fillStyle = `rgba(${CORAL}, 0.13)`;
  const dot = Math.max(1, Math.round(dpr));
  for (let x = pad; x <= w - pad; x += 6 * dpr) ctx.fillRect(Math.round(x), Math.round(mid), dot, dot);

  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const jitter = live ? (0.9 + 3.2 * Math.min(1, st.level)) * dpr : 0;
  for (let i = 0; i < n; i++) {
    const end = i === 0 || i === n - 1;
    // Anchored at both electrodes: the bolt swells in the middle and pins to the ends.
    const taper = Math.sqrt(Math.sin((Math.PI * i) / (n - 1)));
    xs[i] = pad + gap * i + (end ? 0 : live ? (Math.random() - 0.5) * gap * 0.45 : restOffset(i + 7) * gap * 0.2);
    const rest = end ? 0 : restOffset(i) * 1.6 * dpr * (live ? 0.6 : 1);
    ys[i] = mid - pts[i] * taper * amp + rest + (end ? 0 : (Math.random() - 0.5) * jitter);
  }

  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < n; i++) ctx.lineTo(xs[i], ys[i]);
  };

  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 3;

  // 1. Haze: wide and faint, the light bleeding into the glass.
  trace();
  ctx.lineWidth = 11 * dpr;
  ctx.strokeStyle = `rgba(${CORAL}, ${0.06 * k})`;
  ctx.stroke();
  // 2. Glow: a blurred coral halo.
  ctx.shadowColor = `rgba(${CORAL}, ${0.95 * k})`;
  ctx.shadowBlur = 14 * dpr * k;
  ctx.lineWidth = 4 * dpr;
  ctx.strokeStyle = `rgba(${CORAL}, ${0.2 * k})`;
  ctx.stroke();
  // 3. Body: the coral bolt itself.
  ctx.shadowBlur = 4 * dpr;
  ctx.lineWidth = 1.9 * dpr;
  ctx.strokeStyle = `rgba(${CORAL_BODY}, ${0.9 * k})`;
  ctx.stroke();
  // 4. Core: the white-hot filament, only once there is energy in it.
  ctx.shadowBlur = 0;
  ctx.lineWidth = 0.9 * dpr;
  ctx.strokeStyle = live ? `rgba(${CORE}, ${0.35 + 0.6 * k})` : `rgba(${CORAL_BODY}, ${0.7 * k})`;
  ctx.stroke();

  // Forks: on the loudest kinks, a short branch flickers off away from the centre line.
  if (live && peak > 0.3) {
    const order = Array.from({ length: n - 2 }, (_, i) => i + 1).sort((a, b) => Math.abs(pts[b]) - Math.abs(pts[a]));
    for (const i of order.slice(0, 2)) {
      if (Math.abs(pts[i]) < 0.3 || Math.random() > 0.45) continue;
      const dir = pts[i] > 0 ? -1 : 1;
      const lean = Math.random() < 0.5 ? -1 : 1;
      let x = xs[i];
      let y = ys[i];
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let seg = 0; seg < 3; seg++) {
        x += lean * gap * (0.6 + Math.random() * 0.8);
        y += dir * amp * (0.08 + Math.random() * 0.12);
        ctx.lineTo(x, Math.max(2 * dpr, Math.min(h - 2 * dpr, y)));
      }
      ctx.shadowColor = `rgba(${CORAL}, ${0.8 * k})`;
      ctx.shadowBlur = 8 * dpr;
      ctx.lineWidth = 1.2 * dpr;
      ctx.strokeStyle = `rgba(${CORAL_BODY}, ${0.55 * k})`;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 0.6 * dpr;
      ctx.strokeStyle = `rgba(${CORE}, ${0.5 * k})`;
      ctx.stroke();
    }
  }

  // The electrodes: two small terminals the bolt runs between.
  ctx.shadowColor = `rgba(${CORAL}, ${0.9 * k})`;
  ctx.shadowBlur = 6 * dpr * k;
  ctx.fillStyle = `rgba(${CORAL_BODY}, ${0.55 + 0.45 * k})`;
  for (const x of [xs[0], xs[n - 1]]) {
    ctx.beginPath();
    ctx.arc(x, mid, 1.6 * dpr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'source-over';
}

export default LightningWaveform;
