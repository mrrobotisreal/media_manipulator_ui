import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

import { useImagePixelSize } from './useImagePixelSize';

// MM195: the chosen image's stored size, read by the browser (jsdom never loads images, so a
// stand-in Image reports the size when its src is set).
class FakeImage {
  static last: FakeImage | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  onload: (() => void) | null = null;
  private _src = '';
  constructor() { FakeImage.last = this; }
  set src(v: string) { this._src = v; }
  get src() { return this._src; }
  load(w: number, h: number) {
    this.naturalWidth = w;
    this.naturalHeight = h;
    this.onload?.();
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeImage.last = null;
});

describe('MM195 useImagePixelSize', () => {
  it('reports the natural size once the image loads, and only for the current url', async () => {
    vi.stubGlobal('Image', FakeImage);
    const { result, rerender } = renderHook(({ url }) => useImagePixelSize(url), { initialProps: { url: 'blob:a' as string | undefined } });
    expect(result.current).toBeNull();
    await act(async () => { FakeImage.last!.load(800, 600); });
    expect(result.current).toEqual({ width: 800, height: 600 });
    rerender({ url: 'blob:b' });
    expect(result.current).toBeNull();
    await act(async () => { FakeImage.last!.load(1024, 768); });
    expect(result.current).toEqual({ width: 1024, height: 768 });
  });

  it('asks nothing while disabled or without a url', () => {
    vi.stubGlobal('Image', FakeImage);
    const { result } = renderHook(() => useImagePixelSize('blob:a', false));
    expect(FakeImage.last).toBeNull();
    expect(result.current).toBeNull();
    renderHook(() => useImagePixelSize(undefined));
    expect(FakeImage.last).toBeNull();
  });
});
