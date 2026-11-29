/**
 * Mitch, 2026-11-29: the jobs counter must visibly count up from 0 to the real number,
 * fast at first and slowing as it lands, like the Magic UI demo (`startValue` → `value`).
 * The first build showed the real number, faded to 0 for a frame, then stayed put on
 * the real number, so no count-up was ever visible.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

let inView = false;
vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return { ...actual, useInView: () => inView };
});

import { NumberTicker } from './number-ticker';

afterEach(() => {
  cleanup();
  inView = false;
});

describe('NumberTicker count-up', () => {
  it('rests on startValue (not the real number) before it is in view', () => {
    render(<NumberTicker data-testid="n" startValue={0} value={667} />);
    expect(screen.getByTestId('n').textContent).toBe('0');
  });

  it('defaults startValue to 0', () => {
    render(<NumberTicker data-testid="n" value={667} />);
    expect(screen.getByTestId('n').textContent).toBe('0');
  });

  it('counts up through intermediate numbers and lands exactly on value', async () => {
    inView = true;
    render(<NumberTicker data-testid="n" startValue={0} value={667} />);
    const el = screen.getByTestId('n');
    const seen = new Set<string>();
    const deadline = Date.now() + 8000;
    while (el.textContent !== '667' && Date.now() < deadline) {
      seen.add(el.textContent ?? '');
      await new Promise((r) => setTimeout(r, 16));
    }
    expect(el.textContent).toBe('667');
    const intermediate = [...seen].map(Number).filter((n) => n > 0 && n < 667);
    expect(intermediate.length).toBeGreaterThan(5);
  }, 10_000);
});
