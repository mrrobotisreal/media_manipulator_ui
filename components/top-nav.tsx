'use client';

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@/components/ui/navigation-menu"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { AnimatedThemeToggler } from "@/components/magicui/animated-theme-toggler";
import { Wordmark } from "@/components/darkroom/wordmark";
import LanguageSelector from "@/components/language-selector";
import { AccountMenu } from "@/components/account/account-menu";
import { AccountSheetLinks } from "@/components/account/account-sheet-links";
import { useLocalization } from "@/i18n/useLocalization";
import { useLocalizedHref } from "@/i18n/useLocalizedHref";
import { stripLocalePrefix } from "@/i18n/locales";
import React from "react";
import { cn } from "@/lib/utils";
import { NAV_ICON_CONTROL } from "@/components/nav-control";
import { EditorsNavMenu, EditorsSheetGroup, isEditorPath } from "@/components/editors-nav";

/**
 * A nav link is active when the URL exactly matches its href, or — for any
 * non-root link — when the URL is a sub-path (e.g. `/blog/video/...` keeps
 * "Blog" highlighted). Home is intentionally only active on `/` so it does
 * not match every page.
 */
const isNavActive = (currentPath: string, linkHref: string): boolean => {
  if (linkHref === "/") return currentPath === "/";
  return currentPath === linkHref || currentPath.startsWith(`${linkHref}/`);
};

// Link metadata: titles + descriptions are translated at render time so the
// nav stays in sync with whatever language is currently active.
// `desktop: false` keeps a link out of the desktop row but in the mobile sheet.
// The legal pages are linked from the footer on every page, and the desktop
// row has no room for them: with them, the links need 1297px (English) to
// 1432px (Russian) on one line, which either wrapped two-word links onto two
// lines or pushed the row off-screen on a 1280-1440px laptop.
//
// MM181: the "Editors" menu (components/editors-nav.tsx) follows Tools in both the desktop row
// and the sheet; it is not a link, so it is not in this list.
const NAV_LINKS: { key: string; href: string; desktop?: false; labelKey?: string }[] = [
  { key: "home", href: "/" },
  { key: "tools", href: "/tools" },
  // MM207 took Voices out of the desktop row (a planner's proposal); Mitch put it back on
  // 2026-12-11. It is in the desktop row, the sheet (after the Editors group) and the footer.
  { key: "voices", href: "/voices" },
  { key: "about", href: "/about" },
  { key: "howItWorks", href: "/how-it-works" },
  { key: "tutorials", href: "/tutorials" },
  { key: "blog", href: "/blog" },
  // MM85: mobile sheet only; the desktop row has no room (see above).
  { key: "contact", href: "/contact", desktop: false },
  // MM176: the pricing page's questions, beside the footer's link. Mobile sheet only.
  { key: "faq", href: "/pricing#faq", desktop: false, labelKey: "interface:footer.faq" },
  { key: "privacyPolicy", href: "/privacy-policy", desktop: false },
  { key: "termsOfService", href: "/terms-of-service", desktop: false },
  // { key: "blog", href: "/blog" },
];

// The desktop row's link type, colour and underline; the Editors trigger reuses it.
// MM181: py-3 makes each link 44px tall (was 36px), and the underline moved from bottom-1 to
// bottom-2 so it sits exactly where it did.
// 2026-12-11 (Voices back in the row): px-1.75 (7px; was px-3) and a list gap of 0 (was 4px)
// put 14px between labels instead of 28px, which is the room the eighth item needs in every
// locale (Vietnamese is the widest row); the 44px hit areas abut, as the controls' do. The
// underline's inset follows the padding.
const DESKTOP_LINK =
  "relative whitespace-nowrap px-1.75 py-3 text-sm transition-colors duration-[var(--dur-base)] ease-[var(--ease-instrument)] " +
  // Grows from the inline start: left in LTR, right in Arabic/Hebrew.
  "after:absolute after:inset-x-1.75 after:bottom-2 after:h-0.5 ltr:after:origin-left rtl:after:origin-right after:bg-primary " +
  "after:transition-transform after:duration-[var(--dur-base)] after:ease-[var(--ease-instrument)]";
const DESKTOP_LINK_ACTIVE = "font-semibold text-foreground after:scale-x-100";
const DESKTOP_LINK_IDLE = "font-medium text-muted-foreground hover:text-foreground after:scale-x-0";

const ThemeToggle = () => {
  const { t } = useLocalization("accessibility");

  // Was a 16-inline-SVG day/night scene animating on an infinite loop; then (MM88) a Radix
  // Toggle crossfading Sun/Moon. MM147: the Magic UI animated theme toggler, so the new theme
  // is revealed in a triangle growing from this button (View Transitions; a plain switch where
  // the API is missing). Same 36px box + 4px ::after extension as the other three nav
  // controls (44px hit area, see components/nav-control.ts) and the same Sun/Moon crossfade.
  return (
    <AnimatedThemeToggler
      variant="triangle"
      aria-label={t("topNav.toggleTheme")}
      className={cn(
        NAV_ICON_CONTROL,
        "inline-flex items-center justify-center rounded-md px-0 text-muted-foreground outline-none transition-[color,background-color] duration-[var(--dur-base)] ease-[var(--ease-instrument)]",
        "hover:bg-surface-2 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50",
        "aria-pressed:text-foreground"
      )}
    />
  );
};


const TopNav: React.FC = () => {
  const [isOpen, setIsOpen] = React.useState(false);
  const pathname = usePathname();
  const { t } = useLocalization(["interface", "accessibility"]);
  const localized = useLocalizedHref();
  // Active state is computed on locale-NEUTRAL paths: under a locale prefix,
  // Home's localized href is `/ru`, and every `/ru/...` pathname starts with
  // it — so matching localized-vs-localized kept Home lit on every page. The
  // localized href is only for the <Link>.
  const neutralPath = stripLocalePrefix(pathname ?? "/");
  const components = NAV_LINKS.map((link) => ({
    key: link.key,
    href: localized(link.href),
    active: isNavActive(neutralPath, link.href),
    title: t(link.labelKey ?? `interface:topNav.${link.key}`),
    desktop: link.desktop !== false,
  }));
  // The Editors trigger reads as active on any editor's page (`/tools/aperture`, ...), where
  // "Tools" stays lit too: the editors live under /tools.
  const editorsActive = isEditorPath(neutralPath);

  return (
    <nav data-site-header data-section="site-nav" className="mm-motion-always sticky top-0 z-50 w-full border-b border-edge bg-surface-0/92 shadow-[0_1px_0_var(--edge-highlight)]">
      <div className="container mx-auto flex h-14 items-center justify-between px-4 md:h-16">
        <Link href={localized("/")} className="flex min-w-0 items-center gap-3 hover:opacity-90 transition-opacity" aria-label={t("accessibility:topNav.homeLink")}>
          {/* Was an unsized 80x80 image tag (22% of a 360px viewport, and a CLS
              source) plus Rubik Glitch type. Now a CSS-only lockup.

              MM88: below 480px the lockup is the 36px mark alone. With the
              language picker back (MM51) and 44px targets, the controls need
              226px signed out and 250px signed in (three 36px icons, then the
              74px meter (MM177: "Jobs" over its count) + a 36px account
              trigger, all gap-2): 36 + 250 = 286 fits the 288px a 320px phone
              leaves inside px-4. The type (~150px at 18px semibold) plus its
              10px gap makes it 446px, which fits from 472px, hence 480. The
              link's aria-label names it at every width.

              MM90: the AI meter (74px since MM177 + an 8px gap) joins the row
              from md (768px): 446 + 82 = 528 signed in, and signed out with
              the longest "Sign in" label (~120px, es/pt) 36 + 3 x 36 + 74 + 74
              + 120 + 5 x 8 + 160 = 612, both inside the 736px md leaves. Below
              md the nav sheet shows both meters. */}
          {/* 2026-12-11: the brand never wraps (whitespace-nowrap), and from 2xl the tagline
              sits under it instead of beside it. Beside it (with its divider) the lockup was
              brand + tagline wide, up to 597px in French, and in six locales the row then
              squeezed the brand onto two lines; under it the lockup is as wide as the longer
              line (at most 417px). */}
          <Wordmark
            size="sm"
            animated
            text={t("interface:common.brand")}
            textClassName="hidden whitespace-nowrap min-[480px]:inline"
            subtitle={t("interface:common.brandTagline")}
            subtitleClassName="hidden 2xl:block"
          />
        </Link>

        {/* Desktop Navigation */}
        {/* Links never wrap. From xl to 2xl the row has 1248px (the container
            stops at 1280px). Measured signed out with both allowance meters,
            the widest case, on 2026-12-11 with eight items (Voices back) and
            7px link padding: the narrowest margin is Vietnamese, 12px spare at
            1280 (Russian 50, Ukrainian 83, English 220), so the desktop row
            starts at xl; below xl the sheet takes over, as on a phone. From 2xl
            the container is 1536px and the tagline sits under the brand (the
            narrowest margin there is Russian, 85px). */}
        <NavigationMenu viewport={false} className="hidden xl:flex">
          <NavigationMenuList className="gap-0">
            {components.filter((component) => component.desktop).map((component) => {
              const active = component.active;
              return (
                <React.Fragment key={component.key}>
                  <NavigationMenuItem>
                    <NavigationMenuLink asChild>
                      <Link
                        href={component.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(DESKTOP_LINK, active ? DESKTOP_LINK_ACTIVE : DESKTOP_LINK_IDLE)}
                      >
                        {component.title}
                      </Link>
                    </NavigationMenuLink>
                  </NavigationMenuItem>
                  {component.key === "tools" ? (
                    <EditorsNavMenu
                      neutralPath={neutralPath}
                      triggerClassName={cn(DESKTOP_LINK, editorsActive ? DESKTOP_LINK_ACTIVE : DESKTOP_LINK_IDLE)}
                    />
                  ) : null}
                </React.Fragment>
              );
            })}
          </NavigationMenuList>
        </NavigationMenu>

        {/* gap-2 (8px) is exactly two 4px ::after extensions, so the 44px hit
            areas of neighbouring controls abut without overlapping. */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Mobile Menu Button */}
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  NAV_ICON_CONTROL,
                  "xl:hidden rounded-full !bg-transparent hover:!bg-surface-2 dark:hover:!bg-surface-2 [&]:bg-transparent"
                )}
              >
                <Menu className="h-6 w-6 text-foreground" />
                <span className="sr-only">{t("accessibility:topNav.openMenu")}</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="bottom" className="mm-motion-always h-auto max-h-[80dvh]">
              <SheetHeader>
                <SheetTitle>{t("interface:topNav.navigationLabel")}</SheetTitle>
                {/* MM225: the dialog's aria-describedby needs a target (Radix warns without one);
                    for a screen reader only, so the sheet looks the same. */}
                <SheetDescription className="sr-only">{t("accessibility:topNav.menuDescription")}</SheetDescription>
              </SheetHeader>
              <div className="grid gap-4 py-4 overflow-y-auto max-h-[60dvh]">
                {components.map((component) => {
                  const active = component.active;
                  return (
                    <React.Fragment key={component.key}>
                      <Link
                        href={component.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setIsOpen(false)}
                        className={cn(
                          "flex min-h-[44px] items-center justify-center rounded-md px-4 py-2 text-lg transition-colors",
                          active
                            ? "border-s-2 border-s-primary bg-surface-2 font-semibold text-foreground"
                            : "font-medium text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                        )}
                      >
                        {component.title}
                      </Link>
                      {/* MM181: the four editors, right after Tools. */}
                      {component.key === "tools" ? (
                        <EditorsSheetGroup neutralPath={neutralPath} onNavigate={() => setIsOpen(false)} />
                      ) : null}
                    </React.Fragment>
                  );
                })}
                <AccountSheetLinks onNavigate={() => setIsOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>

          <ThemeToggle />
          <LanguageSelector />
          {/* Auth slot. Phase 2 reserved 88px here so filling it in Phase 4
              would cost no layout shift; AccountMenu holds that width in every
              state, including while the tier is still resolving. */}
          <div data-auth-slot className="flex min-w-[88px] justify-end">
            <AccountMenu />
          </div>
        </div>
      </div>
    </nav>
  );
};

export default TopNav;
