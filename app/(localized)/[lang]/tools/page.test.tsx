import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render as mount, screen, within } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The catalog is a client component (useLocalization reads the router).
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/tools' }));
vi.mock('@/lib/analytics', () => ({ analytics: { track: vi.fn() }, EVENTS: { FEATURE_USED: 'feature_used' } }));

import ToolsIndexPage from './page';

afterEach(cleanup);

const render = async (lang = 'en') => renderToStaticMarkup(await ToolsIndexPage({ params: Promise.resolve({ lang }) }));

/** The opening tag of the element carrying `data-testid="<id>"`. */
const tag = (html: string, id: string) => new RegExp(`<[a-z]+ [^>]*data-testid="${id}"[^>]*>`).exec(html)?.[0] ?? '';

/** The markup of the featured card whose link carries `data-testid="<id>"`, up to its closing </a>. */
const card = (html: string, id: string) => {
  const start = html.indexOf(tag(html, id));
  return start < 0 ? '' : html.slice(start, html.indexOf('</a>', start));
};

describe('/tools featured editors (MM189)', () => {
  it('Medi is the fourth featured card: /tools/medi, its mark, its name, the "AI copilot" badge, Open', async () => {
    const html = await render();
    const order = ['tools-featured-darkroom', 'tools-featured-motion', 'tools-featured-aperture', 'tools-featured-medi'].map((id) =>
      html.indexOf(`data-testid="${id}"`),
    );
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    const link = tag(html, 'tools-featured-medi');
    expect(link).toContain('href="/tools/medi"');
    expect(link).toContain('data-track="tools.featured:medi"');
    const medi = card(html, 'tools-featured-medi');
    expect(medi).toContain('src="/medi-mark.svg"');
    expect(medi).toContain('>Medi<');
    expect(medi).toContain('AI copilot');
    expect(medi).toContain('Open');
    expect(html).toContain('data-section="tools-featured-medi"');
  });

  it('the card links inside the visitor\'s language and translates its badge', async () => {
    const html = await render('ru');
    const link = tag(html, 'tools-featured-medi');
    expect(link).toContain('href="/ru/tools/medi"');
    const medi = card(html, 'tools-featured-medi');
    expect(medi).toContain('>Medi<');
    expect(medi).not.toContain('AI copilot');
  });

  it('"New here?" links Medi\'s tutorial after the three editors\' (MM189)', async () => {
    const html = await render();
    const learn = html.slice(html.indexOf('data-section="tools-learn-more"'));
    const at = (href: string) => learn.indexOf(`href="${href}"`);
    for (const href of ['/tutorials/content-studio', '/tutorials/motion', '/tutorials/aperture', '/tutorials/medi']) expect(at(href), href).toBeGreaterThan(0);
    expect(at('/tutorials/medi')).toBeGreaterThan(at('/tutorials/aperture'));
    expect(learn).toMatch(/href="\/tutorials\/medi"[^>]*>[\s\S]*?Medi tutorial/);
    expect(learn).not.toContain('{{brand}}');

    const ru = await render('ru');
    expect(ru).toContain('href="/ru/tutorials/medi"');
    expect(ru).not.toContain('{{brand}}');
  });

  it('the page\'s search finds Medi and opens /tools/medi; the grid never lists it (MM189)', async () => {
    mount(await ToolsIndexPage({ params: Promise.resolve({ lang: 'en' }) }));
    const catalog = screen.getByTestId('tool-catalog');
    expect(within(catalog).queryByTestId('tool-card-medi')).toBeNull();
    expect(catalog.querySelector('a[href="/tools/medi"]')).toBeNull();
    fireEvent.change(screen.getByTestId('tool-catalog-search'), { target: { value: 'medi' } });
    const hit = within(catalog).getByTestId('tool-card-medi');
    expect(hit.getAttribute('href')).toBe('/tools/medi');
    expect(hit.textContent).toContain('AI copilot');
  });
});
