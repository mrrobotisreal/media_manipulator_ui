import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';

import { CatalogCount } from '@/components/tools/catalog-count';

afterEach(cleanup);

describe('CatalogCount (MM155)', () => {
  it('server-renders the filled sentence as plain text, so crawlers and no-JS see the number', () => {
    const html = renderToStaticMarkup(<CatalogCount template="Showing {{count}} of {{total}} tools" count={12} total={95} />);
    expect(html).toContain('Showing 12 of 95 tools');
    expect(html).not.toContain('{{');
  });

  it('keeps the locale word order when {{total}} comes first', () => {
    render(<CatalogCount template="{{total}} 件中 {{count}} 件のツールを表示" count={7} total={95} />);
    expect(screen.getByTestId('tool-catalog-count').textContent).toBe('95 件中 7 件のツールを表示');
  });

  it('the visible line is aria-hidden; one polite sr-only live region says the sentence', () => {
    const { container } = render(<CatalogCount template="Showing {{count}} of {{total}} tools" count={3} total={95} />);
    expect(screen.getByTestId('tool-catalog-count').getAttribute('aria-hidden')).toBe('true');
    const live = container.querySelectorAll('[aria-live="polite"]');
    expect(live).toHaveLength(1);
    expect(live[0].textContent).toBe('Showing 3 of 95 tools');
  });
});
