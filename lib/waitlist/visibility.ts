// MM180 decision 5: the app waitlist is not shown in embeds, the /dr portal, /lab, translator
// deployments or the editors. The chromeless surfaces (/embed, /dr, /motion, /photo) render no
// footer at all; they are listed here too so the rule reads in one place.

import { stripLocalePrefix } from '@/i18n/locales';
import { EDITORS } from '@/lib/editors';
import { isTranslatorEnv } from '@/lib/translator/mode';

const HIDDEN_PREFIXES = ['/embed', '/dr', '/lab', '/motion', '/photo', ...EDITORS.map((e) => e.href)];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** True where the waitlist note and its footer line must not render. */
export function appWaitlistHidden(pathname: string | null | undefined): boolean {
  if (isTranslatorEnv()) return true;
  const path = stripLocalePrefix(pathname || '/');
  return HIDDEN_PREFIXES.some((prefix) => under(path, prefix));
}
