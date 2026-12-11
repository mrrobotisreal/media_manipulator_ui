'use client';

import React from 'react';
import Link from 'next/link';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { Wordmark } from '@/components/darkroom/wordmark';
import { requestConsentReview } from '@/lib/consent';
import { showGoogleConsentMessage } from '@/lib/consent/googleConsentMessage';
import { EDITORS, editorDescriptorKey } from '@/lib/editors';
import { EditorLabel } from '@/components/editor-label';
import { JobsCompletedCounter } from '@/components/stats/jobs-completed-counter';
import { SendFeedbackLink } from '@/components/feedback/send-feedback-link';
import { AppWaitlistFooterLine } from '@/components/app-waitlist/app-waitlist-footer-line';

// MM181: the four editors (lib/editors.ts) follow Tools, each as "Darkroom · Video editor".
const NAV_LINK_KEYS: { key: string; href: string; labelKey?: string }[] = [
  { key: 'home', href: '/' },
  { key: 'tools', href: '/tools' },
  { key: 'voices', href: '/voices' },
  { key: 'blog', href: '/blog' },
  { key: 'tutorials', href: '/tutorials' },
  { key: 'howItWorks', href: '/how-it-works' },
  { key: 'about', href: '/about' },
  // MM85: who runs the site and how to reach them.
  { key: 'contact', href: '/contact' },
  { key: 'pricing', href: '/pricing' },
  // MM176: the pricing page's questions (the only FAQ there is; `/faq` redirects there too).
  { key: 'faq', href: '/pricing#faq', labelKey: 'interface:footer.faq' },
];

// MM34: footer-only links (not in the header nav, per the ticket).
const FOOTER_EXTRA_LINKS: { key: string; href: string }[] = [
  { key: 'changelog', href: '/changelog' },
  { key: 'status', href: '/status' },
];

const LEGAL_LINK_KEYS: { key: string; href: string; labelKey?: string }[] = [
  { key: 'privacyPolicy', href: '/privacy-policy' },
  { key: 'termsOfService', href: '/terms-of-service' },
  // MM48: MM47's open-source licence notices.
  { key: 'licenses', href: '/licenses', labelKey: 'interface:footer.licenses' },
  // MA26: public account-deletion page (Google Play requirement).
  { key: 'deleteAccount', href: '/delete-account', labelKey: 'interface:footer.deleteAccount' },
];

type FooterProps = {
  /**
   * MM174: server-rendered links to each indexable locale's home page
   * (`components/language-links.tsx`), passed down from the localized root
   * layout through `Providers`. Rendered under the contact line.
   */
  languageLinks?: React.ReactNode;
};

const Footer: React.FC<FooterProps> = ({ languageLinks }) => {
  const { t } = useLocalization(['interface', 'accessibility']);
  const localized = useLocalizedHref();

  // Withdrawing consent has to be as easy as giving it, so this button tries
  // the two routes in order of authority (MM82):
  //
  //   1. Funding Choices, which exposes window.googlefc once the ad script has
  //      loaded and Privacy & messaging is on (EEA/UK/CH). When it is present
  //      it owns TCF state for ADS and is the only correct place to revoke
  //      those — a GDPR and AdSense requirement, and why it stays first.
  //   2. Otherwise the first-party preferences centre, which is what actually
  //      asked. `requestConsentReview()` opens the PREFERENCES DIALOG rather
  //      than re-showing the banner: someone clicking a settings link wants to
  //      see and adjust their current state. It is also the fallback when the
  //      Google message throws, so this control never does nothing.
  const handleCookieSettings = () => {
    if (showGoogleConsentMessage(requestConsentReview)) return;
    requestConsentReview();
  };

  return (
    <footer data-site-footer data-section="site-footer" className="mm-motion-always w-full border-t border-edge bg-surface-0 text-muted-foreground">
      <div className="container mx-auto px-4 py-8 sm:py-10">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            {/* min-w-0 matters: without it flex's `min-width: auto` stops the
                lockup shrinking and it overflows below ~400px.

                The tagline sits outside the anchor. It is not part of the
                link's purpose, and while it was inside, the `aria-label`
                replaced it in the accessible name — which fails WCAG 2.5.3
                Label in Name. With only the wordmark inside, "Media Manipulator
                home" properly contains the visible text. */}
            <div className="mb-3 flex min-w-0 flex-col">
              <Link
                href={localized('/')}
                className="flex items-center gap-3 hover:opacity-90 transition-opacity"
                aria-label={t('accessibility:footer.homeLink')}
              >
                <Wordmark size="lg" animated text={t('interface:common.brand')} />
              </Link>
              <span className="mt-1 truncate text-sm text-muted-foreground">
                {t('interface:common.brandTagline')}
              </span>
            </div>
            <p className="text-sm text-muted-foreground max-w-md">
              {t('interface:footer.tagline')}
            </p>
            <p className="text-sm text-muted-foreground mt-4">
              {t('interface:footer.contact')}{' '}
              <a
                href="mailto:support@media-manipulator.com"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                support@media-manipulator.com
              </a>
            </p>
            {/* MM180: one line about the app, with the same "Notify me" form as the home note. */}
            <AppWaitlistFooterLine />
            {languageLinks}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-3">
              {t('interface:footer.explore')}
            </h3>
            <ul className="space-y-2">
              {NAV_LINK_KEYS.map(link => (
                <React.Fragment key={link.key}>
                  <li>
                    <Link
                      href={localized(link.href)}
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {t(link.labelKey ?? `interface:topNav.${link.key}`)}
                    </Link>
                  </li>
                  {link.key === 'tools'
                    ? EDITORS.map((editor) => (
                        <li key={editor.id}>
                          <Link
                            href={localized(editor.href)}
                            data-track={`footer.editors:${editor.id}`}
                            className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                          >
                            <EditorLabel brand={editor.brand} descriptor={t(editorDescriptorKey(editor.id))} />
                          </Link>
                        </li>
                      ))
                    : null}
                  {/* MM166: the general "Send feedback" box, next to Contact. Renders only
                      once the API reports feedback on (FEEDBACK_ENABLED). */}
                  {link.key === 'contact' ? (
                    <SendFeedbackLink
                      entry="footer"
                      listItem
                      className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                    />
                  ) : null}
                </React.Fragment>
              ))}
              {FOOTER_EXTRA_LINKS.map(link => (
                <li key={link.key}>
                  <Link
                    href={localized(link.href)}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {t(`interface:footer.${link.key}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wider mb-3">
              {t('interface:footer.legal')}
            </h3>
            <ul className="space-y-2">
              {LEGAL_LINK_KEYS.map(link => (
                <li key={link.key}>
                  <Link
                    href={localized(link.href)}
                    className="text-sm text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {t(link.labelKey ?? `interface:topNav.${link.key}`)}
                  </Link>
                </li>
              ))}
              <li>
                {/*
                  A SEPARATE link from "Cookie settings", by the literal name CPRA
                  §1798.135 requires: "Do Not Sell or Share My Personal Information".
                  The statute names the link, so paraphrasing it or folding it into a
                  generic settings entry does not satisfy it — even though, here, both
                  open the same dialog. Rendered unconditionally rather than only for
                  US visitors: region detection is best-effort, and a missing link is a
                  compliance failure while an extra one costs a line of text.
                */}
                <button
                  type="button"
                  onClick={requestConsentReview}
                  className="text-sm text-muted-foreground hover:text-foreground transition-colors text-start"
                >
                  {t('interface:footer.doNotSell')}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={handleCookieSettings}
                  className="text-sm text-muted-foreground hover:text-foreground transition-colors text-start"
                >
                  {t('interface:footer.cookieSettings')}
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-edge flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {t('interface:footer.copyright', { year: new Date().getFullYear() })}
          </p>
          {/* MM145: the live jobs counter, one quiet line; renders nothing until (and
              unless) the public stats endpoint answers. */}
          <JobsCompletedCounter variant="footer" />
          <p className="text-xs text-muted-foreground">
            {t('interface:footer.operatedBy')}
          </p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
