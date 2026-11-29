import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';

import { HeroVideoDialog } from './hero-video-dialog';

afterEach(cleanup);

function Harness({ onClosed }: { onClosed: (ms: number, done: boolean) => void }) {
  const [open, setOpen] = React.useState(false);
  const trigger = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <main data-testid="page">
        <button ref={trigger} type="button" onClick={() => setOpen(true)}>
          play
        </button>
      </main>
      <HeroVideoDialog
        open={open}
        onClose={() => setOpen(false)}
        onClosed={onClosed}
        videoSrc="https://example.com/film.mp4"
        posterSrc="/poster.webp"
        title="Launch film"
        closeLabel="Close the film"
        returnFocusTo={trigger}
      />
    </>
  );
}

describe('HeroVideoDialog (MM145)', () => {
  it('is a real modal dialog: labelled, scroll-locked, page inert, Esc closes, video pauses', async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    fireEvent.click(screen.getByText('play'));

    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('Launch film');
    expect(screen.getByRole('button', { name: 'Close the film' })).toBeTruthy();
    const video = dialog.querySelector('video')!;
    expect(video.getAttribute('preload')).toBe('none');
    expect(video.hasAttribute('controls')).toBe(true);
    expect(video.hasAttribute('playsinline')).toBe(true);
    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByTestId('page').parentElement?.hasAttribute('inert')).toBe(true);

    await act(async () => {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    });
    expect(pause).toHaveBeenCalled();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(onClosed).toHaveBeenCalledWith(expect.any(Number), false);
    vi.restoreAllMocks();
  });

  it('Space inside the dialog does not close it (it pauses the video, not the dialog)', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
    render(<Harness onClosed={vi.fn()} />);
    fireEvent.click(screen.getByText('play'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: ' ' });
    fireEvent.keyDown(dialog, { key: 'Enter' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    vi.restoreAllMocks();
  });
});
