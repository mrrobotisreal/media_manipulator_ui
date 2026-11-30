'use client';

import * as React from 'react';

import type { AnimatedBeamProps } from '@/components/magicui/animated-beam';
import { useAfterIdle } from '@/components/magicui/use-after-idle';

/**
 * MM157: the travelling light on the /how-it-works journey diagram (the page's one focal
 * moment). The diagram itself is server HTML in views/how-it-works.tsx: the stage nodes,
 * their icons and the hairline connectors are all there at first paint. This island only
 * adds Magic UI Animated Beams between consecutive `[data-journey-node]`s of its parent.
 *
 *  - `motion` stays out of the first load: the beam module is a plain import() fetched after
 *    idle, and nothing renders until it has arrived.
 *  - The beams run one after another, node to node, on a slow loop. When the chunk is in, the
 *    island sets `data-beam="on"` and the timing variables on the container, which starts the
 *    nodes' CSS lamp (`mm-journey-node` in app/globals.css) on the same clock, so each node
 *    lights as its beam arrives.
 *  - Direction comes from the layout: a row on desktop, a column on phones, right to left on
 *    RTL pages. The beam reads the nodes' positions, so it needs no flag for any of them.
 *    A container that is display:none (the desktop row on phones) has zero-size nodes, and
 *    the beam draws nothing there.
 *  - Runs regardless of reduced motion (the page root carries `.mm-motion-always`).
 */
const STEP = 1.2; // seconds between one beam leaving and the next
const DURATION = 2.2; // one beam's run, start node to past the end node
const PAUSE = 1.4; // dark gap after the last beam before the loop restarts
// Seconds into a run when a beam's head reaches the next node: the head travels 1 + trail
// (1.6) beam lengths, so it arrives at 62.5% of its travel, which the beam's in-out ease
// (0.45, 0, 0.55, 1) reaches at 57% of the run.
const ARRIVE = 0.57 * DURATION;
const LAMP_PEAK = 0.04; // where the lamp keyframe (mm-journey-lamp) peaks, as a fraction of the cycle

type Beam = React.ComponentType<AnimatedBeamProps>;
type NodeRef = React.RefObject<HTMLElement | null>;

export function JourneyBeams() {
  const idle = useAfterIdle();
  const anchor = React.useRef<HTMLSpanElement>(null);
  const containerRef = React.useRef<HTMLElement | null>(null);
  const [beam, setBeam] = React.useState<{ Beam: Beam; nodes: NodeRef[] } | null>(null);

  React.useEffect(() => {
    const container = anchor.current?.parentElement;
    if (!idle || !container) return;
    let live = true;
    import('@/components/magicui/animated-beam').then(
      (m) => {
        if (!live) return;
        const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-journey-node]'));
        const beams = Math.max(nodes.length - 1, 1);
        const cycle = (beams - 1) * STEP + DURATION + PAUSE;
        containerRef.current = container;
        container.style.setProperty('--journey-step', `${STEP}s`);
        container.style.setProperty('--journey-cycle', `${cycle}s`);
        // Node i lights when beam i-1 arrives: i × STEP − (STEP − ARRIVE); node 0 when the
        // first beam leaves.
        container.style.setProperty('--journey-lead', `${STEP - ARRIVE}s`);
        container.style.setProperty('--journey-peak', `${LAMP_PEAK * cycle}s`);
        container.dataset.beam = 'on';
        setBeam({ Beam: m.AnimatedBeam, nodes: nodes.map((el) => ({ current: el })) });
      },
      () => undefined,
    );
    return () => {
      live = false;
      delete container.dataset.beam;
    };
  }, [idle]);

  const nodes = beam?.nodes ?? [];
  const cycle = (nodes.length - 2) * STEP + DURATION + PAUSE;

  return (
    <>
      <span ref={anchor} hidden />
      {beam
        ? nodes.slice(1).map((to, i) => (
            <beam.Beam
              key={i}
              className="z-[1]"
              containerRef={containerRef}
              fromRef={nodes[i]}
              toRef={to}
              pathWidth={2}
              colorFrom="var(--accent-data)"
              colorTo="var(--accent-data)"
              delay={i * STEP}
              duration={DURATION}
              repeatDelay={cycle - DURATION}
            />
          ))
        : null}
    </>
  );
}

export default JourneyBeams;
