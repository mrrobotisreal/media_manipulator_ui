'use client';

import dynamic from 'next/dynamic';

/**
 * The Premium panel's Border Beam, loaded after hydration (MM145 decision 10: motion-heavy
 * pieces stay out of the first load). The beam is decoration, so the panel renders with
 * its static amber hairline first and the beam fades in once `motion` has arrived.
 */
export const LazyBorderBeam = dynamic(() => import('@/components/magicui/border-beam').then((m) => m.BorderBeam), {
  ssr: false,
  loading: () => null,
});

export default LazyBorderBeam;
