/**
 * MM88: the four icon controls in the sticky nav (mobile-menu trigger, theme toggle,
 * language trigger, account trigger) each have a hit area of at least 44 x 44 px, and
 * neighbouring hit areas do not overlap.
 *
 * jsdom has no layout, so this asserts the class contract instead of measured boxes:
 * `size-9` (36px) plus an `after:-inset-1` pseudo-element (4px on every side) is 44px,
 * and the row's `gap-2` (8px) is exactly two extensions. The 320px no-overflow check is
 * on Mitch's phone checklist (MM88 ticket), with the width budget in top-nav.tsx.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';

import { createI18nInstance } from '@/i18n';
import { NAV_HIT_EXTENSION, NAV_ICON_CONTROL } from '@/components/nav-control';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/tools',
}));
vi.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ theme: 'dark', resolvedTheme: 'dark', setTheme: vi.fn() }),
}));
vi.mock('@/components/darkroom/aperture-motion', () => ({ AnimatedApertureMark: () => null }));
vi.mock('@/lib/analytics', () => ({ analytics: { track: vi.fn() }, EVENTS: {} }));
vi.mock('@/lib/billing/useUpgradeAction', () => ({ useUpgradeAction: () => ({ run: vi.fn() }) }));
vi.mock('@/lib/billing/useBillingStatus', () => ({ useCancelledEndsAt: () => null }));
// Signed in, so the account slot renders the meter + the (dynamic) account trigger.
vi.mock('@/lib/auth/AuthProvider', () => ({
  useAuth: () => ({
    loading: false,
    user: { uid: 'u1', email: 'a@b.c' },
    tier: 'free',
    usage: { ops: 1 },
    resetsAt: null,
    allowanceOf: () => 20,
    openAuth: vi.fn(),
    signOut: vi.fn(),
  }),
}));
// next/dynamic resolves asynchronously; render the real dropdown synchronously.
vi.mock('next/dynamic', async () => {
  const mod = await import('@/components/account/account-dropdown');
  return { default: () => mod.default };
});

import TopNav from './top-nav';

afterEach(cleanup);

const ACCOUNT_LABEL = 'Account menu';

/** px from Tailwind's spacing scale (0.25rem = 4px per step). */
function hitArea(className: string): number {
  const size = /(?:^|\s)size-(\d+)(?:\s|$)/.exec(className);
  const inset = /(?:^|\s)after:-inset-(\d+)(?:\s|$)/.exec(className);
  expect(size, `size-* in "${className}"`).not.toBeNull();
  expect(inset, `after:-inset-* in "${className}"`).not.toBeNull();
  expect(className).toMatch(/(?:^|\s)after:absolute(?:\s|$)/);
  expect(className).toMatch(/(?:^|\s)relative(?:\s|$)/);
  return Number(size![1]) * 4 + 2 * Number(inset![1]) * 4;
}

function renderNav() {
  render(
    <I18nextProvider i18n={createI18nInstance('en-US')}>
      <TopNav />
    </I18nextProvider>,
  );
}

describe('MM88 nav controls: 44 px hit areas', () => {
  it('the shared control class is a 36px box with a 4px extension (44px)', () => {
    expect(hitArea(NAV_ICON_CONTROL)).toBe(44);
    expect(NAV_ICON_CONTROL).toContain(NAV_HIT_EXTENSION);
  });

  it('hamburger, theme toggle, language trigger and account trigger each have a >= 44px hit area', () => {
    renderNav();
    const controls = {
      hamburger: screen.getByRole('button', { name: 'Open menu' }),
      theme: screen.getByRole('button', { name: 'Toggle theme' }),
      language: screen.getByRole('button', { name: 'Change language' }),
      account: screen.getByRole('button', { name: ACCOUNT_LABEL }),
    };
    for (const [name, el] of Object.entries(controls)) {
      expect(hitArea(el.className), name).toBeGreaterThanOrEqual(44);
    }
  });

  it('the control row is gap-2 (two 4px extensions), so neighbouring hit areas abut but never overlap', () => {
    renderNav();
    const row = screen.getByRole('button', { name: 'Open menu' }).parentElement!;
    expect(row.className).toMatch(/(?:^|\s)gap-2(?:\s|$)/);
    expect(row.className).not.toMatch(/space-x-/);
  });

  it('keeps the 56px nav bar (h-14) the controls are centred in', () => {
    renderNav();
    const bar = document.querySelector('[data-site-header] > div')!;
    expect(bar.className).toMatch(/(?:^|\s)h-14(?:\s|$)/);
    expect(bar.className).toMatch(/(?:^|\s)items-center(?:\s|$)/);
  });
});

describe('MM176: FAQ in the mobile menu', () => {
  it('is in the sheet (pricing page’s questions), never in the desktop row', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    renderNav();
    // The desktop row is unchanged: no FAQ link until the sheet opens.
    expect(screen.queryByRole('link', { name: 'FAQ' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const sheet = await screen.findByRole('dialog');
    const faq = within(sheet).getByRole('link', { name: 'FAQ' });
    expect(faq.getAttribute('href')).toBe('/pricing#faq');
    // Right after Contact, before the legal pages.
    const contact = within(sheet).getByRole('link', { name: 'Contact' });
    expect(contact.nextElementSibling).toBe(faq);
  });
});

describe('MM181: the Editors entry', () => {
  const EDITORS = [
    ['Darkroom', 'Video editor', '/tools/content-studio', 'nav.editors:studio'],
    ['Aperture', 'Photo editor', '/tools/aperture', 'nav.editors:photo'],
    ['Motion', 'SVG animator', '/tools/motion', 'nav.editors:vector'],
    ['Medi', 'AI copilot', '/tools/medi', 'nav.editors:assistant'],
  ] as const;

  it('wide screens: a menu right after Tools lists the four editors with descriptors', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    renderNav();
    const trigger = screen.getByRole('button', { name: 'Editors' });
    expect(trigger.getAttribute('data-track')).toBe('nav.editors');
    // In the desktop row, the item after Tools.
    const tools = screen.getAllByRole('link', { name: 'Tools' })[0];
    expect(tools.closest('li')!.nextElementSibling).toBe(trigger.closest('li'));
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const panel = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    const links = within(panel).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(EDITORS.map((e) => e[2]));
    for (const [brand, descriptor, href, track] of EDITORS) {
      // Decision 7: "Darkroom, Video editor".
      const link = within(panel).getByRole('link', { name: `${brand}, ${descriptor}` });
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('data-track')).toBe(track);
      expect(link.className).toMatch(/(?:^|\s)min-h-11(?:\s|$)/);
    }
  });

  it('phone menu: a group of the four right after Tools, 44px tiles', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    renderNav();
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const sheet = await screen.findByRole('dialog');
    const group = within(sheet).getByRole('group', { name: 'Editors' });
    const tools = within(sheet).getByRole('link', { name: 'Tools' });
    expect(tools.nextElementSibling).toBe(group);
    const links = within(group).getAllByRole('link');
    expect(links).toHaveLength(4);
    for (const [i, [brand, descriptor, href, track]] of EDITORS.entries()) {
      expect(within(group).getByRole('link', { name: `${brand}, ${descriptor}` })).toBe(links[i]);
      expect(links[i].getAttribute('href')).toBe(href);
      expect(links[i].getAttribute('data-track')).toBe(track);
      expect(links[i].className).toMatch(/(?:^|\s)min-h-11(?:\s|$)/);
    }
  });

  it('the desktop links and the Editors trigger are 44px tall (text-sm 20px line + py-3)', () => {
    renderNav();
    const trigger = screen.getByRole('button', { name: 'Editors' });
    expect(trigger.className).toMatch(/(?:^|\s)h-11(?:\s|$)/);
    const row = trigger.closest('ul')!;
    for (const link of row.querySelectorAll('a')) {
      expect(link.className).toMatch(/(?:^|\s)py-3(?:\s|$)/);
      expect(link.className).toMatch(/(?:^|\s)text-sm(?:\s|$)/);
      expect(link.className).toMatch(/(?:^|\s)whitespace-nowrap(?:\s|$)/);
    }
    expect(trigger.className).toMatch(/(?:^|\s)whitespace-nowrap(?:\s|$)/);
  });
});

describe('Voices is back in the desktop row (Mitch, 2026-12-11; MM207 had taken it out)', () => {
  it('the desktop row has Voices after Editors; the phone menu still has it, after the Editors group', async () => {
    const { fireEvent, within } = await import('@testing-library/react');
    renderNav();
    // Before the sheet opens only the desktop row is rendered.
    const trigger = screen.getByRole('button', { name: 'Editors' });
    const row = trigger.closest('ul')!;
    expect(within(row).getAllByRole('link').map((a) => a.textContent)).toEqual(['Home', 'Tools', 'Voices', 'About', 'How it works', 'Tutorials', 'Blog']);
    const voices = within(row).getByRole('link', { name: 'Voices' });
    expect(voices.getAttribute('href')).toBe('/voices');
    expect(trigger.closest('li')!.nextElementSibling).toBe(voices.closest('li'));
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
    const sheet = await screen.findByRole('dialog');
    const inSheet = within(sheet).getByRole('link', { name: 'Voices' });
    expect(inSheet.getAttribute('href')).toBe('/voices');
    expect(within(sheet).getByRole('group', { name: 'Editors' }).nextElementSibling).toBe(inSheet);
  });

  it('eight items fit from xl: links px-1.75 and a list gap of 0, so 44px hit areas abut', () => {
    renderNav();
    const row = screen.getByRole('button', { name: 'Editors' }).closest('ul')!;
    expect(row.className).toMatch(/(?:^|\s)gap-0(?:\s|$)/);
    for (const el of [...row.querySelectorAll('a'), screen.getByRole('button', { name: 'Editors' })]) {
      expect(el.className).toMatch(/(?:^|\s)px-1\.75(?:\s|$)/);
      expect(el.className).not.toMatch(/(?:^|\s)px-[234](?:\s|$)/);
      expect(el.className).toMatch(/(?:^|\s)after:inset-x-1\.75(?:\s|$)/);
    }
    // The row is still hidden below xl, where the sheet takes over.
    expect(row.closest('[data-slot="navigation-menu"]')!.className).toMatch(/(?:^|\s)hidden xl:flex(?:\s|$)/);
  });
});

// 2026-12-11: from 2xl the tagline beside the logo squeezed the brand onto two lines in six
// locales (uk, ru, es, fr, pt-PT, vi). It now sits under the brand, and neither line wraps.
describe('the home link: the brand never wraps; the 2xl tagline sits under it', () => {
  it('the brand text is whitespace-nowrap and keeps its 480px rule', () => {
    renderNav();
    const home = screen.getByRole('link', { name: 'Media Manipulator home' });
    const type = home.querySelector('span.font-semibold')!;
    expect(type.className).toMatch(/(?:^|\s)whitespace-nowrap(?:\s|$)/);
    expect(type.className).toMatch(/(?:^|\s)hidden(?:\s|$)/);
    expect(type.className).toMatch(/(?:^|\s)min-\[480px\]:inline(?:\s|$)/);
  });

  it('the tagline is a nowrap line inside the brand text, shown from 2xl, with no side-by-side divider', () => {
    renderNav();
    const home = screen.getByRole('link', { name: 'Media Manipulator home' });
    const type = home.querySelector('span.font-semibold')!;
    const tagline = [...type.querySelectorAll(':scope > span')].find((s) => s.textContent === 'Convert images, videos, and audio files with ease')!;
    expect(tagline).toBeDefined();
    // Hidden below 2xl (tailwind-merge keeps the caller's `hidden` over the base `block`).
    for (const c of ['hidden', '2xl:block', 'whitespace-nowrap', 'text-xs']) {
      expect(tagline.className.split(/\s+/), c).toContain(c);
    }
    // The old lockup put it beside the brand behind a border; nothing else is in the link.
    expect(home.querySelector('.border-s')).toBeNull();
    expect(home.children).toHaveLength(1);
  });
});

describe('MM225: the menu sheet has a description', () => {
  it('opening it logs no Radix Description warning, and aria-describedby names the sr-only description', async () => {
    const { fireEvent, waitFor } = await import('@testing-library/react');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      renderNav();
      fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
      const sheet = await screen.findByRole('dialog', { name: 'Navigation' });
      const id = sheet.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      const description = document.getElementById(id!);
      expect(description?.textContent).toBe('Links to the main pages, the editors and your account.');
      expect(description?.className).toMatch(/(?:^|\s)sr-only(?:\s|$)/);
      // Radix checks in an effect after mount.
      await waitFor(() => expect(sheet.isConnected).toBe(true));
      const radix = warn.mock.calls.filter((args) => String(args[0]).includes('Missing `Description`'));
      expect(radix).toEqual([]);
    } finally {
      warn.mockRestore();
    }
  });
});
