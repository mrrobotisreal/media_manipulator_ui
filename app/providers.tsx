'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import type { i18n as I18nInstance } from 'i18next';
import { Toaster } from 'sonner';
import { addLocaleResources, getI18nForLocale, defaultLanguage } from '@/i18n';
import { getLocaleDef } from '@/i18n/locales';
import type { ClientBundle } from '@/i18n/clientBundle';
import { ThemeProvider } from '@/components/theme-provider';
import TopNav from '@/components/top-nav';
import Footer from '@/components/footer';
// MobileAnchorAd is intentionally NOT rendered — the sticky mobile anchor ad
// is disabled for the AdSense review build.
import { ConsentGate } from '@/components/consent/consent-gate';
import { AccountTourHost } from '@/components/onboarding/account-tour-host';
import { AnalyticsProvider } from '@/lib/analytics';
import { AuthProvider } from '@/lib/auth/AuthProvider';
import { loadTranslatorWorkbench } from '@/lib/translator/mode';
import { MAIN_CONTENT_ID } from '@/components/skip-link';

// MM53: the translator workbench (gate + panel). The literal role check folds to
// `null` in production, so neither this nor its chunk exists outside translator
// deployments (`npm run check:no-translator`). Client-only: it reads auth, the
// DOM scanner and IndexedDB, and adds nothing to the prerendered HTML.
const TranslatorWorkbench =
  process.env.NEXT_PUBLIC_DEPLOY_ROLE === 'translator'
    ? dynamic(() => loadTranslatorWorkbench() ?? Promise.resolve({ default: () => null }), { ssr: false })
    : null;

// MM107: the Medi guide launcher. Client-only and lazy: its own module renders nothing until the
// browser is idle after the first interaction and the API says the guide is on, so no page gains
// server HTML, layout shift or first-load JS for it (the sheet and its i18n shard load on open).
const MediGuide = dynamic(() => import('@/components/assistant/medi-guide'), { ssr: false });

// One QueryClient for the app lifetime. Created lazily inside the component so
// each browser tab gets its own instance and it is never shared across requests
// on the server.
let browserQueryClient: QueryClient | undefined;
function getQueryClient(): QueryClient {
  if (!browserQueryClient) browserQueryClient = new QueryClient();
  return browserQueryClient;
}

/**
 * WHAT USED TO BE HERE, and why it is gone.
 *
 * This file previously owned a `RouteAnalytics` component that fired three page-view calls
 * (first-party + GA4 + Mixpanel) on every route change, plus an init effect that wired the
 * consent listener, web vitals, and a deferred Mixpanel bootstrap.
 *
 * All of it now lives in `AnalyticsProvider`, for one concrete reason: those concerns need
 * to share state. Page views need the current tier, `page_leave` needs the engagement
 * measurements for the page that is ending, and the consent gate needs to be able to flush
 * a pre-consent buffer into the same queue the route tracker writes to. Spread across a
 * provider and a sibling component, they could not.
 *
 * Mixpanel is removed entirely, along with Firebase Analytics and Performance.
 */
export default function Providers({
  children,
  locale = defaultLanguage,
  resources: localeResources,
  languageLinks,
}: {
  children: React.ReactNode;
  /** Locale code resolved from the `[lang]` URL segment by the root layout. */
  locale?: string;
  /**
   * That locale's client-eager bundle, read on the server by the root layout
   * (`i18n/localeResources.ts`). Undefined for English, which is bundled.
   */
  resources?: ClientBundle;
  /**
   * MM174: the server-rendered list of plain links to each indexable locale
   * (`components/language-links.tsx`), shown in the footer. Passed from the
   * localized root layout so its markup never enters the client bundle.
   */
  languageLinks?: React.ReactNode;
}) {
  const [queryClient] = useState(getQueryClient);
  // The i18next instance must speak the same language as the server HTML it
  // hydrates into, so it is created synchronously from the URL locale before
  // the first render — per-mount on the server (no cross-request sharing),
  // the process-wide singleton in the browser.
  const [i18nInstance] = useState<I18nInstance>(() => getI18nForLocale(locale, localeResources));
  // Client-side navigation across locales (e.g. the language selector calling
  // router.push('/ru/...')) re-renders this provider with a new locale prop;
  // switch the live singleton so every mounted component follows.
  useEffect(() => {
    if (i18nInstance.language !== locale) {
      addLocaleResources(i18nInstance, locale, localeResources);
      void i18nInstance.changeLanguage(locale);
    }
  }, [i18nInstance, locale, localeResources]);
  const pathname = usePathname();
  // MM88: toasts follow the page direction. Sonner's position is physical, so the
  // inline-end corner is bottom-left in Arabic and Hebrew; and its own `dir`
  // default reads <html> at render, which is 'ltr' during prerender.
  const dir = getLocaleDef(locale)?.dir ?? 'ltr';
  const toaster = <Toaster dir={dir} position={dir === 'rtl' ? 'bottom-left' : 'bottom-right'} />;
  // The /embed/* routes are chromeless app surfaces meant to be iframed by
  // CreaTV — no site nav/footer and no analytics of any kind. They still need
  // react-query + theme for the embedded editor.
  const isEmbed = pathname?.startsWith('/embed') ?? false;
  // The /dr Double Raven partner portal is private: no public top-nav/footer,
  // no ad components, and no site analytics. It gets its own chrome (DrShell)
  // and still needs react-query + theme, so it takes the same chromeless branch
  // as /embed.
  const isDoubleRaven = pathname?.startsWith('/dr') ?? false;
  // MM42: the Motion editor (`/motion/[projectId]`) is a chromeless app surface
  // like Darkroom's embed: no nav/footer/ads/consent bar. Exact match so a
  // `/motion-*` page keeps the site chrome. (Its analytics arrive with MM49.)
  const isMotionEditor = pathname === '/motion' || (pathname?.startsWith('/motion/') ?? false);
  // MM97: the Aperture photo editor (`/photo/[projectId]`) is chromeless too,
  // with no ad slot and no AdSense loader (analytics seams only until MM101).
  const isPhotoEditor = pathname === '/photo' || (pathname?.startsWith('/photo/') ?? false);
  const isChromeless = isEmbed || isDoubleRaven || isMotionEditor || isPhotoEditor;

  if (isChromeless) {
    // ANALYTICS-FREE BY CONSTRUCTION, not by a runtime flag. There is no
    // AnalyticsProvider, no ConsentGate and no GA4 bridge in this branch, so
    // there is nothing to accidentally leave enabled: `/embed/*` is an iframed
    // surface inside someone else's page, and `/dr/*` is a private partner
    // portal. Neither may mount a consent prompt or emit a single event.
    // `/motion/*` (MM42) is here too until MM49 decides its analytics surface.
    return (
      <I18nextProvider i18n={i18nInstance}>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            {/* MM88: the skip link's target on chromeless surfaces. A plain
                flex column, so the editors' own h-dvh / min-h-screen roots lay
                out exactly as they did as direct children of <body>. */}
            <div id={MAIN_CONTENT_ID} tabIndex={-1} className="flex flex-1 flex-col outline-none">
              {children}
            </div>
            {toaster}
          </ThemeProvider>
        </QueryClientProvider>
      </I18nextProvider>
    );
  }

  return (
    <I18nextProvider i18n={i18nInstance}>
      <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        {/* AuthProvider is deliberately inside the non-chromeless branch only:
            /embed/* is an iframed app surface with no site chrome, and /dr/* is
            the Double Raven portal with its own auth. Neither should mount an
            account listener or poll the quota endpoint. */}
        <AuthProvider>
          {/* AnalyticsProvider sits INSIDE AuthProvider because it reads the tier
              and the sign-in state: every event snapshots the tier at the time it
              happened, and identify()/reset() follow the auth state. */}
          <AnalyticsProvider>
            <TopNav />
            {/* Non-chromeless only, like AuthProvider: an iframed /embed surface
                and the /dr portal must never render a site-wide consent prompt.

                Mounted here rather than after the footer on purpose. The bar is
                fixed-positioned, so DOM order costs it nothing visually, but it
                deliberately is not a modal — nothing traps focus — and a consent
                choice placed last in the tab order is one a keyboard or
                screen-reader user only finds after traversing the entire page.
                Consent has to be offered, not discoverable. */}
            <ConsentGate />
            {/* MM35: renders nothing for guests; the tour itself is a lazy chunk. */}
            <AccountTourHost />
            {/* MM88: the skip link's target. tabIndex -1 so following the link
                moves focus here (the next Tab continues inside the content), and
                no outline because it is a landmark, not a control. */}
            <main id={MAIN_CONTENT_ID} tabIndex={-1} className="flex-1 outline-none">{children}</main>
            <Footer languageLinks={languageLinks} />
            {toaster}
            <MediGuide />
            {TranslatorWorkbench ? <TranslatorWorkbench /> : null}
          </AnalyticsProvider>
        </AuthProvider>
      </ThemeProvider>
      </QueryClientProvider>
    </I18nextProvider>
  );
}
