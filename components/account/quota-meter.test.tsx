/**
 * MM90: the nav shows the everyday allowance and, beside it, the AI allowance. They are two
 * separate daily counters, so they are two meters; an AI job moves only the AI meter.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';

import { createI18nInstance } from '@/i18n';

const h = vi.hoisted(() => ({ auth: null as unknown, track: vi.fn() }));

vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/analytics', () => ({
  analytics: { track: h.track },
  EVENTS: { QUOTA_WARNING_SHOWN: 'quota_warning_shown' },
}));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useUpgradeAction: () => ({ run: vi.fn() }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/tools' }));

import { QuotaMeter } from './quota-meter';
import { AccountMenu } from './account-menu';

const ALLOWANCES: Record<string, { ops: number; ai_ops: number }> = {
  anonymous: { ops: 5, ai_ops: 3 },
  free: { ops: 30, ai_ops: 10 },
  premium: { ops: 300, ai_ops: 100 },
  pro: { ops: 700, ai_ops: 200 },
  operator: { ops: -1, ai_ops: -1 },
};

function auth(tier: string, over: Record<string, unknown> = {}) {
  const a = ALLOWANCES[tier];
  return {
    loading: false,
    user: tier === 'anonymous' ? null : { uid: 'u1' },
    tier,
    usage: { ops: 0, ai_ops: 0 },
    resetsAt: null,
    allowanceOf: (m: 'ops' | 'ai_ops') => a[m] ?? 0,
    ...over,
  };
}

function renderEn(ui: React.ReactElement) {
  return render(<I18nextProvider i18n={createI18nInstance('en-US')}>{ui}</I18nextProvider>);
}

const meter = (metric: 'ops' | 'ai_ops') => document.querySelector(`[data-quota-meter="${metric}"]`) as HTMLElement | null;

/** The box classes that must not change between states (no layout shift). */
function box(el: HTMLElement): string[] {
  return el.className.split(/\s+/).filter((c) => /^(h-9|w-\[\d+px\]|shrink-0|px-[\d.]+|py-[\d.]+)$/.test(c)).sort();
}

beforeEach(() => {
  try {
    window.sessionStorage.clear();
  } catch {
    // ignore
  }
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('nav meters (MM90)', () => {
  it.each([
    ['anonymous', 'Jobs 0 / 5', 'AI 0 / 3'],
    ['free', 'Jobs 0 / 30', 'AI 0 / 10'],
    ['premium', 'Jobs 0 / 300', 'AI 0 / 100'],
    ['pro', 'Jobs 0 / 700', 'AI 0 / 200'],
  ])('%s: the nav shows the everyday meter and the AI meter, each labelled (MM177)', (tier, everyday, ai) => {
    h.auth = auth(tier);
    renderEn(<AccountMenu />);
    expect(meter('ops')!.textContent).toBe(everyday);
    expect(meter('ai_ops')!.textContent).toBe(ai);
  });

  it('an AI job moves only the AI meter; the everyday meter keeps its own count', () => {
    h.auth = auth('premium', { usage: { ops: 12, ai_ops: 100 } });
    renderEn(<AccountMenu />);
    expect(meter('ops')!.textContent).toBe('Jobs 12 / 300');
    expect(meter('ai_ops')!.textContent).toBe('AI 100 / 100');
    // The AI wall is coral; the everyday meter is nowhere near its own.
    expect(meter('ai_ops')!.className).toContain('border-primary/40');
    expect(meter('ops')!.className).not.toContain('border-primary/40');
  });

  it('the AI meter is hidden when the AI allowance is unlimited (operator)', () => {
    h.auth = auth('operator');
    renderEn(<AccountMenu />);
    expect(meter('ops')!.textContent).toBe('Jobs ∞');
    expect(meter('ops')!.getAttribute('aria-label')).toContain('Jobs ∞');
    expect(meter('ai_ops')).toBeNull();
  });

  it('the AI meter sits in the row from md and is kept out of the narrow row', () => {
    h.auth = auth('free');
    renderEn(<AccountMenu />);
    expect(meter('ai_ops')!.className).toMatch(/(?:^|\s)hidden(?:\s|$)/);
    expect(meter('ai_ops')!.className).toMatch(/(?:^|\s)md:flex(?:\s|$)/);
    expect(meter('ops')!.className).not.toMatch(/(?:^|\s)hidden(?:\s|$)/);
  });

  it.each(['ops', 'ai_ops'] as const)('%s: the box is the same in every state (loading, signed out, signed in, at limit)', (metric) => {
    const states = [
      auth('anonymous', { loading: true, user: null }),
      auth('anonymous'),
      auth('free'),
      auth('free', { usage: { ops: 30, ai_ops: 10 } }),
    ];
    const boxes = states.map((state) => {
      h.auth = state;
      renderEn(<QuotaMeter metric={metric} />);
      const b = box(meter(metric)!);
      cleanup();
      return b;
    });
    for (const b of boxes) expect(b).toEqual(boxes[0]);
    expect(boxes[0]).toContain('h-9');
    // MM177: both meters share one box; the label sits over the count, never beside it.
    expect(boxes[0]).toContain('w-[74px]');
  });

  it('the box fits its widest count ("700 / 700" in 11px JetBrains Mono, 0.6em advance)', () => {
    const chars = '700 / 700'.length;
    const text = Math.ceil(chars * 0.6 * 11);
    // px-1.5 both sides (12) + the 1px border both sides (2).
    expect(text + 12 + 2).toBeLessThanOrEqual(74);
  });

  it('MM177: each meter names its allowance in a one-line legend over the count, in every state', () => {
    for (const state of [auth('anonymous', { loading: true, user: null }), auth('anonymous'), auth('pro', { usage: { ops: 700, ai_ops: 200 } })]) {
      h.auth = state;
      renderEn(<AccountMenu />);
      const labels = [...document.querySelectorAll('[data-testid="quota-meter-label"]')].map((el) => el.textContent);
      expect(labels).toEqual(['Jobs', 'AI']);
      for (const el of document.querySelectorAll('[data-testid="quota-meter-label"]')) {
        // Truncates rather than wraps, so a long translation never grows the box.
        expect(el.className).toMatch(/(?:^|\s)truncate(?:\s|$)/);
      }
      for (const el of document.querySelectorAll('[data-testid="quota-meter-readout"]')) {
        expect(el.className).toMatch(/(?:^|\s)whitespace-nowrap(?:\s|$)/);
      }
      cleanup();
    }
  });

  it('the accessible name contains the visible readout (WCAG 2.5.3), signed out and signed in', () => {
    for (const state of [auth('anonymous', { usage: { ops: 1, ai_ops: 2 } }), auth('premium', { usage: { ops: 1, ai_ops: 2 } })]) {
      h.auth = state;
      renderEn(<AccountMenu />);
      for (const metric of ['ops', 'ai_ops'] as const) {
        const el = meter(metric)!;
        const visible = el.textContent!;
        expect(el.getAttribute('aria-label')).toContain(visible);
      }
      const ai = screen.getByRole(state.user ? 'link' : 'button', { name: /^AI 2 \/ \d+ AI jobs used today\./ });
      expect(ai).toBeTruthy();
      const everyday = screen.getByRole(state.user ? 'link' : 'button', { name: /^Jobs 1 \/ \d+ everyday jobs used today\./ });
      expect(everyday).toBeTruthy();
      cleanup();
    }
  });

  it('warns once per session per allowance, keyed by metric', () => {
    h.auth = auth('free', { usage: { ops: 1, ai_ops: 9 } });
    renderEn(<AccountMenu />);
    expect(h.track).toHaveBeenCalledTimes(1);
    expect(h.track).toHaveBeenCalledWith('quota_warning_shown', { limit: 10, remaining: 1, scope: 'ai_ops' });
    cleanup();
    renderEn(<AccountMenu />);
    expect(h.track).toHaveBeenCalledTimes(1);
    h.auth = auth('free', { usage: { ops: 29, ai_ops: 9 } });
    cleanup();
    renderEn(<AccountMenu />);
    expect(h.track).toHaveBeenCalledTimes(2);
    expect(h.track).toHaveBeenLastCalledWith('quota_warning_shown', { limit: 30, remaining: 1, scope: 'ops' });
  });

  it.each(['ops', 'ai_ops'] as const)(
    'MM206: %s while loading is a quiet placeholder named "Loading your allowance", never dashes',
    (metric) => {
      h.auth = auth('anonymous', { loading: true, user: null });
      renderEn(<QuotaMeter metric={metric} />);
      const el = meter(metric)!;
      // No dash of any kind in the page text: "— / —" is what Grok read on the 404 header.
      expect(el.textContent).not.toMatch(/[\u2012-\u2015\u2212-]/);
      expect(el.querySelector('[data-testid="quota-meter-readout"]')).toBeNull();
      expect(el.querySelector('[data-testid="quota-meter-placeholder"]')).not.toBeNull();
      // Named, so a screen reader hears what the box is; not a control yet.
      expect(screen.getByRole('progressbar', { name: 'Loading your allowance' })).toBe(el);
      expect(el.getAttribute('aria-hidden')).toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.queryByRole('link')).toBeNull();
    },
  );

  it('MM206: when the limits cannot be loaded at all, neither meter is shown', () => {
    // Loading has finished (the usage request failed) and no allowance is known.
    h.auth = auth('anonymous', { allowanceOf: () => 0 });
    renderEn(<AccountMenu />);
    expect(meter('ops')).toBeNull();
    expect(meter('ai_ops')).toBeNull();
    expect(document.body.textContent).not.toContain('/');
    // The sign-in button still renders: only the counter goes.
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
  });

  it('MM206: a meter hidden for want of limits comes back once they arrive', () => {
    h.auth = auth('free', { allowanceOf: () => 0 });
    const { rerender } = renderEn(<QuotaMeter />);
    expect(meter('ops')).toBeNull();
    h.auth = auth('free');
    rerender(<I18nextProvider i18n={createI18nInstance('en-US')}><QuotaMeter /></I18nextProvider>);
    expect(meter('ops')!.textContent).toBe('Jobs 0 / 30');
  });

  it('renders nothing outside the provider', () => {
    h.auth = null;
    const { container } = renderEn(<QuotaMeter metric="ai_ops" />);
    expect(container.firstChild).toBeNull();
  });
});
