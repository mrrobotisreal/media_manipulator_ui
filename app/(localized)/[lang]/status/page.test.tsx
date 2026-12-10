/**
 * MM206: /status runs its check from the visitor's browser, so the server's HTML says, in a
 * <noscript> line under the heading, that the page needs JavaScript. No server-side check.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import { createI18nInstance } from '@/i18n';
import { getClientResources } from '@/i18n/localeResources';
import { locales } from '@/i18n/locales';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/status' }));

import StatusRoute from './page';

const render = async (lang: string, locale: string) =>
  renderToStaticMarkup(
    <I18nextProvider i18n={createI18nInstance(locale, getClientResources(locale))}>
      {await StatusRoute({ params: Promise.resolve({ lang }) })}
    </I18nextProvider>,
  );

describe('/status without JavaScript (MM206)', () => {
  it('the server output has the <noscript> line under the heading, before the "Checking..." state', async () => {
    const html = await render('en', 'en-US');
    const noscript = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
    expect(noscript).not.toBeNull();
    expect(noscript![1]).toContain('This page checks the service from your browser, so it needs JavaScript.');
    expect(html.indexOf('</h1>')).toBeLessThan(html.indexOf('<noscript>'));
    expect(html.indexOf('</noscript>')).toBeLessThan(html.indexOf('Checking...'));
    // Still no server-side result: the state is only ever what the browser saw.
    expect(html).not.toMatch(/data-testid="status-state"/);
  });

  it.each(locales.map((l) => [l.prefix, l.code]))('%s: the line is translated, never a raw key or English', async (prefix, code) => {
    const html = await render(prefix, code);
    const line = html.match(/<noscript>([\s\S]*?)<\/noscript>/)![1].replace(/<[^>]+>/g, '').trim();
    expect(line).not.toContain('status.noScript');
    expect(line).not.toContain('{{');
    expect(line).toContain('JavaScript');
    if (code !== 'en-US') expect(line).not.toContain('This page checks the service');
  });
});
