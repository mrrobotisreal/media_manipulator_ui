import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import core from '@/i18n/locales/en-us/interface/_core.json';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/i18n/useLocalization', () => ({
  useLocalization: () => ({
    t: (key: string) => {
      const k = key.replace(/^(interface|accessibility):/, '');
      const v = k.split('.').reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], core);
      return typeof v === 'string' ? v : key;
    },
  }),
}));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => `/ru${p === '/' ? '' : p}` }));
vi.mock('@/components/darkroom/wordmark', () => ({ Wordmark: () => null }));
vi.mock('@/lib/consent', () => ({ requestConsentReview: vi.fn() }));
// MM145: the live counter has its own tests (it needs a QueryClient).
vi.mock('@/components/stats/jobs-completed-counter', () => ({ JobsCompletedCounter: () => null }));

import Footer from './footer';
import { requestConsentReview } from '@/lib/consent';

afterEach(() => {
  cleanup();
  vi.mocked(requestConsentReview).mockClear();
  delete (window as { googlefc?: unknown }).googlefc;
});

describe('footer (MM48 decision 9)', () => {
  it('links Motion and the open-source licences page, localized', () => {
    render(<Footer />);
    // MM181: the link now says what Motion is; the accessible name is "Motion, SVG animator".
    expect(screen.getByRole('link', { name: 'Motion, SVG animator' }).getAttribute('href')).toBe('/ru/tools/motion');
    expect(screen.getByRole('link', { name: core.footer.licenses }).getAttribute('href')).toBe('/ru/licenses');
    expect(screen.getByRole('link', { name: core.footer.deleteAccount }).getAttribute('href')).toBe('/ru/delete-account');
  });
});

describe('MM207: Voices stays in the footer', () => {
  it('links the Voices page, localized', () => {
    render(<Footer />);
    const voices = screen.getByRole('link', { name: core.topNav.voices });
    expect(voices.getAttribute('href')).toBe('/ru/voices');
  });
});

describe('footer language links (MM174)', () => {
  it('renders the server-built list it is handed, inside the footer', () => {
    render(<Footer languageLinks={<nav aria-label="Language" data-testid="langs"><span lang="de-DE">Deutsch</span></nav>} />);
    const nav = screen.getByTestId('langs');
    expect(nav.closest('footer')).not.toBeNull();
    expect(screen.getByRole('navigation', { name: 'Language' })).toBe(nav);
    expect(nav.textContent).toBe('Deutsch');
  });

  it('renders nothing extra without one (chromeless or translator)', () => {
    render(<Footer />);
    expect(screen.queryByRole('navigation', { name: 'Language' })).toBeNull();
  });
});

describe('footer Cookie settings (MM82 decision 4)', () => {
  it('reopens Google’s consent message when it is present', () => {
    const showRevocationMessage = vi.fn();
    const callbackQueue: Array<() => void> = [];
    (window as { googlefc?: unknown }).googlefc = { callbackQueue, showRevocationMessage };
    render(<Footer />);
    fireEvent.click(screen.getByRole('button', { name: core.footer.cookieSettings }));
    callbackQueue.forEach((cb) => cb());
    expect(showRevocationMessage).toHaveBeenCalledTimes(1);
    expect(requestConsentReview).not.toHaveBeenCalled();
  });

  it('otherwise opens the first-party preferences centre, never an explainer dialog', () => {
    render(<Footer />);
    fireEvent.click(screen.getByRole('button', { name: core.footer.cookieSettings }));
    expect(requestConsentReview).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('falls back to the preferences centre when Google’s message throws', () => {
    const callbackQueue: Array<() => void> = [];
    (window as { googlefc?: unknown }).googlefc = {
      callbackQueue,
      showRevocationMessage: () => {
        throw new Error('blocked');
      },
    };
    render(<Footer />);
    fireEvent.click(screen.getByRole('button', { name: core.footer.cookieSettings }));
    callbackQueue.forEach((cb) => cb());
    expect(requestConsentReview).toHaveBeenCalledTimes(1);
  });
});

describe('footer FAQ link (MM176)', () => {
  it('sits right after Pricing and opens the pricing page’s questions, localized', () => {
    render(<Footer />);
    const faq = screen.getByRole('link', { name: core.footer.faq });
    expect(faq.getAttribute('href')).toBe('/ru/pricing#faq');
    const pricing = screen.getByRole('link', { name: core.topNav.pricing });
    expect(faq.closest('li')!.previousElementSibling).toBe(pricing.closest('li'));
  });
});

describe('footer editors (MM181)', () => {
  const EXPECTED = [
    ['Darkroom', 'Video editor', '/ru/tools/content-studio', 'footer.editors:studio'],
    ['Aperture', 'Photo editor', '/ru/tools/aperture', 'footer.editors:photo'],
    ['Motion', 'SVG animator', '/ru/tools/motion', 'footer.editors:vector'],
    ['Medi', 'AI copilot', '/ru/tools/medi', 'footer.editors:assistant'],
  ] as const;

  it('lists the four editors right after Tools, each "Brand · descriptor", Medi included', () => {
    render(<Footer />);
    const tools = screen.getByRole('link', { name: core.topNav.tools });
    let row = tools.closest('li')!;
    for (const [brand, descriptor, href, track] of EXPECTED) {
      row = row.nextElementSibling as HTMLLIElement;
      const link = row.querySelector('a')!;
      // Decision 7: the accessible name reads "Darkroom, Video editor"; the dot is visual only.
      expect(screen.getByRole('link', { name: `${brand}, ${descriptor}` })).toBe(link);
      expect(link.textContent).toBe(`${brand} ·, ${descriptor}`);
      expect(link.querySelector('[aria-hidden="true"]')!.textContent).toBe(' ·');
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('data-track')).toBe(track);
    }
  });
});
