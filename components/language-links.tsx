import { Languages } from 'lucide-react';

import { localizeHref, reviewedLocales } from '@/i18n/locales';
import { getServerT } from '@/lib/i18n/server';
import { isTranslatorEnv } from '@/lib/translator/mode';

/**
 * MM174 (growth spec §4.2, finding F5.1): plain links between languages.
 *
 * The language selector switches with buttons, so before this nothing in the
 * HTML linked one language's pages to another's. This list gives a crawler an
 * ordinary `<a href>` to each indexable locale's home page (`/`, `/uk`, `/ru`,
 * `/de` today); from there the in-language navigation reaches every
 * translated page. Each language is named in itself (`LocaleDef.label`), so no
 * string is translated here; the list's accessible name reuses the existing
 * `languageSelector.label`. The current locale is text, not a link.
 *
 * A SERVER COMPONENT: the root layout renders it and hands it to the client
 * footer as a prop (`Providers` → `Footer`), so its markup is in the
 * prerendered HTML and adds nothing to the client bundle. Never import it from
 * a `'use client'` module (that would pull `lib/i18n/server`'s locale shards
 * into a client chunk).
 *
 * A translator deployment renders nothing (its pages are noindex, and its
 * unprefixed addresses open the deployment's own locale).
 */
export function LanguageLinks({ locale }: { locale: string }) {
  if (isTranslatorEnv()) return null;
  const label = getServerT('interface', locale)('languageSelector.label');
  return (
    <nav aria-label={label} data-section="footer-languages" className="mt-4 flex items-start gap-2 text-sm">
      <Languages aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {reviewedLocales.map((def) =>
          def.code === locale ? (
            <li key={def.code}>
              <span lang={def.code} aria-current="true" className="font-medium text-foreground">
                {def.label}
              </span>
            </li>
          ) : (
            <li key={def.code}>
              <a
                href={localizeHref('/', def.code)}
                hrefLang={def.code}
                lang={def.code}
                // MM170 vocabulary, beside the selector's `nav.locale`: `ui_interaction
                // {name: 'footer.locale', action: 'switch', value: <locale code>}`.
                data-track="footer.locale"
                data-track-action="switch"
                data-track-value={def.code.toLowerCase()}
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                {def.label}
              </a>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}

export default LanguageLinks;
