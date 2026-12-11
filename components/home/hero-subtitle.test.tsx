/**
 * MM217 acceptance 3: the rotating hero line runs in every locale. `HeroSubtitle` falls back
 * to the plain subtitle while a locale's `home.hero.rotateTemplate` is still the English
 * placeholder (MM148), so this renders it with each locale's real bundle, the same one the
 * `[lang]` layout passes to the provider, and expects the rotating sentence, not the fallback.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';

import { createI18nInstance } from '@/i18n';
import { getClientResources } from '@/i18n/localeResources';
import { locales } from '@/i18n/locales';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/' }));

import { HeroSubtitle } from './hero-subtitle';

afterEach(cleanup);

function renderIn(code: string) {
  const i18n = createI18nInstance(code, getClientResources(code));
  render(
    <I18nextProvider i18n={i18n}>
      <HeroSubtitle />
    </I18nextProvider>,
  );
  return i18n;
}

describe('MM217: the hero line rotates in every locale', () => {
  it.each(locales.map((l) => [l.code]))('%s renders the rotating sentence around its own words', (code) => {
    const i18n = renderIn(code);
    const visible = screen.getByTestId('word-rotate-visible');
    const words = i18n.t('interface:home.hero.rotateWords', { returnObjects: true }) as string[];
    expect(words).toHaveLength(3);
    expect(visible.textContent).toContain(words[0]);
    // The static subtitle stays as the screen-reader text, once.
    const subtitle = i18n.t('interface:home.hero.subtitle');
    expect(screen.getByText(subtitle).className).toBe('sr-only');
    if (code !== 'en-US') {
      // Translated: neither the template nor the words are the English placeholders.
      const en = createI18nInstance('en-US');
      expect(i18n.t('interface:home.hero.rotateTemplate')).not.toBe(en.t('interface:home.hero.rotateTemplate'));
      expect(words).not.toEqual(en.t('interface:home.hero.rotateWords', { returnObjects: true }));
    }
  });
});
