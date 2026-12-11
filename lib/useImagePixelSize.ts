'use client';

import { useEffect, useState } from 'react';

export interface PixelSize {
  width: number;
  height: number;
}

/**
 * MM195: the stored width and height of the image at `url` (an object URL of the chosen file),
 * read by the browser without uploading anything. Null until it loads, when `enabled` is false,
 * and for a format the browser cannot show (HEIC in most browsers, TIFF): the server measures
 * the file itself either way, so null only means the form cannot say in advance.
 */
export function useImagePixelSize(url: string | undefined, enabled = true): PixelSize | null {
  const [measured, setMeasured] = useState<{ url: string; size: PixelSize } | null>(null);

  useEffect(() => {
    if (!url || !enabled || typeof Image === 'undefined') return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      if (live && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setMeasured({ url, size: { width: img.naturalWidth, height: img.naturalHeight } });
      }
    };
    img.src = url;
    return () => {
      live = false;
      img.onload = null;
    };
  }, [url, enabled]);

  return enabled && url && measured?.url === url ? measured.size : null;
}
