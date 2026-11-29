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

import { InteractiveHoverButton, InteractiveHoverLink } from './interactive-hover-button';

afterEach(cleanup);

describe('InteractiveHoverLink (MM148)', () => {
  it('renders an <a> with the href and the label as its name, once', () => {
    render(<InteractiveHoverLink href="/tutorials">Browse Tutorials</InteractiveHoverLink>);
    const link = screen.getByRole('link', { name: 'Browse Tutorials' });
    expect(link.tagName).toBe('A');
    expect(link.getAttribute('href')).toBe('/tutorials');
    expect(screen.queryByRole('button')).toBeNull();
    // Drawn twice, named once: the hover copy is aria-hidden.
    expect(link.textContent).toBe('Browse TutorialsBrowse Tutorials');
    const hidden = link.querySelectorAll('[aria-hidden="true"]');
    expect([...hidden].some((el) => el.textContent === 'Browse Tutorials')).toBe(true);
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
