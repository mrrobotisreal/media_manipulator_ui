import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

import en from '@/i18n/locales/en-us/interface/components.json';

// The client island is covered by app-waitlist-form.test.tsx; here only the server half.
vi.mock('./app-waitlist-form', () => ({
  AppWaitlistForm: ({ lead, placement }: { lead: React.ReactNode; placement: string }) => (
    <div data-island={placement}>{lead}</div>
  ),
}));

import { AppWaitlistNote } from './app-waitlist-note';

afterEach(() => vi.unstubAllEnvs());

describe('AppWaitlistNote (MM180)', () => {
  it('puts the sentence naming the Android app in the server HTML, as a section heading', () => {
    const html = renderToStaticMarkup(<AppWaitlistNote locale="en-US" />);
    expect(en.appWaitlist.noteTitle).toMatch(/the Media Manipulator app for Android/i);
    expect(html).toContain(`<h2 class="text-lg font-semibold tracking-tight text-foreground">${en.appWaitlist.noteTitle}</h2>`);
    expect(html).toContain('data-section="home-app-waitlist"');
    expect(html).toContain('data-island="home"');
  });

  it('renders in the page language', () => {
    const ru = renderToStaticMarkup(<AppWaitlistNote locale="ru-RU" />);
    expect(ru).not.toContain(en.appWaitlist.noteBody);
  });

  it('renders nothing on a translator deployment', () => {
    vi.stubEnv('NEXT_PUBLIC_DEPLOY_ROLE', 'translator');
    expect(renderToStaticMarkup(<AppWaitlistNote locale="en-US" />)).toBe('');
  });
});
