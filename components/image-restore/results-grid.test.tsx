/**
 * MM225: the compare dialog's title is only the model's name ("SwinIR"), so it carries a
 * visually hidden description of what it shows, and Radix finds it (no "Missing
 * `Description`" warning).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import panels from '@/i18n/locales/en-us/interface/panels.json';

vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string) => {
      const found = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], panels);
      return typeof found === 'string' ? found : key;
    },
  }),
}));
vi.mock('@/lib/analytics', () => ({ getSessionId: () => 'sid' }));

import ResultsGrid from './results-grid';

afterEach(cleanup);

const entry = (id: string, label: string) => ({
  id,
  label,
  kind: 'general' as const,
  width: 64,
  height: 64,
  fileName: `${id}.png`,
  sizeBytes: 10,
  status: 'completed' as const,
});

describe('MM225: AI restore compare dialog', () => {
  it('has an sr-only description that aria-describedby resolves to, and no Radix warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      render(<ResultsGrid jobId="j1" data={{ jobId: 'j1', original: entry('orig', 'Original'), results: [entry('r1', 'SwinIR')] }} />);
      fireEvent.click(screen.getByRole('button', { name: 'SwinIR' }));
      const dialog = await screen.findByRole('dialog', { name: 'SwinIR' });
      const description = document.getElementById(dialog.getAttribute('aria-describedby') ?? '');
      expect(description?.textContent).toBe("The original image beside this model's result.");
      expect(description?.className).toMatch(/(?:^|\s)sr-only(?:\s|$)/);
      expect(warn.mock.calls.filter((a) => String(a[0]).includes('Missing `Description`'))).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});
