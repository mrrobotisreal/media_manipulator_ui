import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';

import { StarRating } from './star-rating';

const LABELS = ['1 star: Poor', '2 stars: Fair', '3 stars: Good', '4 stars: Great', '5 stars: Excellent'] as const;

function Harness({ dir = 'ltr', onChange }: { dir?: 'ltr' | 'rtl'; onChange?: (n: number, via: string) => void }) {
  const [value, setValue] = React.useState<number | null>(null);
  return (
    <StarRating
      value={value}
      label="Your rating"
      labels={LABELS}
      dir={dir}
      onChange={(n, via) => {
        setValue(n);
        onChange?.(n, via);
      }}
    />
  );
}

afterEach(cleanup);

const radios = () => screen.getAllByRole('radio');

describe('StarRating radiogroup', () => {
  it('is a labelled radiogroup of five labelled radios with one tab stop', () => {
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Your rating' })).toBeTruthy();
    expect(radios().map((r) => r.getAttribute('aria-label'))).toEqual([...LABELS]);
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('arrow keys move focus and check; Home/End jump; wraps around', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const [first] = radios();
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(radios()[1]);
    expect(radios()[1].getAttribute('aria-checked')).toBe('true');
    expect(onChange).toHaveBeenLastCalledWith(2, 'arrow');
    fireEvent.keyDown(radios()[1], { key: 'End' });
    expect(radios()[4].getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios()[4], { key: 'ArrowRight' });
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios()[0], { key: 'ArrowLeft' });
    expect(radios()[4].getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios()[4], { key: 'Home' });
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    // The checked star is now the tab stop.
    expect(radios().map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1]);
  });

  it('Space / Enter pick the focused star deliberately', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.keyDown(radios()[3], { key: ' ' });
    expect(onChange).toHaveBeenLastCalledWith(4, 'key');
    fireEvent.keyDown(radios()[2], { key: 'Enter' });
    expect(onChange).toHaveBeenLastCalledWith(3, 'key');
  });

  it('RTL mirrors the arrow keys', () => {
    const onChange = vi.fn();
    render(<Harness dir="rtl" onChange={onChange} />);
    expect(screen.getByRole('radiogroup').getAttribute('dir')).toBe('rtl');
    fireEvent.keyDown(radios()[0], { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith(2, 'arrow');
    fireEvent.keyDown(radios()[1], { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith(1, 'arrow');
  });

  it('hover and focus preview the fill without choosing', () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.pointerEnter(radios()[2]);
    expect(radios().map((r) => r.hasAttribute('data-filled'))).toEqual([true, true, true, false, false]);
    fireEvent.pointerLeave(screen.getByRole('radiogroup'));
    expect(radios().some((r) => r.hasAttribute('data-filled'))).toBe(false);
    fireEvent.focus(radios()[1]);
    expect(radios().map((r) => r.hasAttribute('data-filled'))).toEqual([true, true, false, false, false]);
    expect(onChange).not.toHaveBeenCalled();
  });
});
