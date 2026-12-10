/**
 * MM148: the Interactive Hover Button's link variant (home page CTAs and the "All tools"
 * chip). It must be a real <a> with the href, and the label (drawn twice for the hover
 * slide) must be in the accessible name once.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { InteractiveHoverButton, InteractiveHoverLabel, InteractiveHoverLink } from './interactive-hover-button';

afterEach(cleanup);

describe('InteractiveHoverLink (MM148)', () => {
  it('renders an <a> with the href and the label as its name, once', () => {
    render(<InteractiveHoverLink href="/tutorials">Browse Tutorials</InteractiveHoverLink>);
    const link = screen.getByRole('link', { name: 'Browse Tutorials' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/tutorials');
    expect(screen.queryByRole('button')).toBeNull();
    // MM206: drawn twice, in the page's text once. The hover copy is CSS generated content
    // from the label's data attribute, inside the aria-hidden overlay.
    expect(link.textContent).toBe('Browse Tutorials');
    const copy = link.querySelector('[data-label]')!;
    expect(copy.getAttribute('data-label')).toBe('Browse Tutorials');
    expect(copy.className).toMatch(/before:content-\[attr\(data-label\)\]/);
    expect(copy.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it.each([
    ['link', () => <InteractiveHoverLink href="/how-it-works">Read How It Works</InteractiveHoverLink>, 'Read How It Works'],
    ['button', () => <InteractiveHoverButton>Choose File</InteractiveHoverButton>, 'Choose File'],
    ['label', () => <InteractiveHoverLabel>Open</InteractiveHoverLabel>, 'Open'],
    ['numeric label', () => <InteractiveHoverButton>{42}</InteractiveHoverButton>, '42'],
  ])('MM206: a %s with a plain label holds it in its text once', (_kind, ui, label) => {
    const { container } = render(ui());
    expect(container.textContent).toBe(label);
    expect(container.textContent!.split(label)).toHaveLength(2);
  });

  it('MM206: a label that is not plain text keeps the drawn second copy, aria-hidden', () => {
    render(
      <InteractiveHoverButton>
        <span>Choose File</span>
      </InteractiveHoverButton>,
    );
    const button = screen.getByRole('button', { name: 'Choose File' });
    expect(button.textContent).toBe('Choose FileChoose File');
    expect(button.querySelector('[data-label]')).toBeNull();
    const hidden = button.querySelectorAll('[aria-hidden="true"]');
    expect([...hidden].some((el) => el.textContent === 'Choose File')).toBe(true);
  });

  it('passes props through and takes the tone classes', () => {
    render(
      <InteractiveHoverLink href="/how-it-works" tone="quiet" data-testid="l" className="mt-3">
        Read How It Works
      </InteractiveHoverLink>,
    );
    const link = screen.getByTestId('l');
    expect(link.className).toMatch(/border-edge-strong/);
    expect(link.className).toMatch(/mt-3/);
    expect(link.className).toMatch(/focus-visible:border-primary/);
  });

  it('the button variant is still a type="button" <button>', () => {
    render(<InteractiveHoverButton>Choose File</InteractiveHoverButton>);
    const button = screen.getByRole('button', { name: 'Choose File' });
    expect(button.getAttribute('type')).toBe('button');
  });
});
