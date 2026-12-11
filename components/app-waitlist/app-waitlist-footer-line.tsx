'use client';

import { usePathname } from 'next/navigation';

import { useLocalization } from '@/i18n/useLocalization';
import { appWaitlistHidden } from '@/lib/waitlist/visibility';

import { AppWaitlistForm } from './app-waitlist-form';

/**
 * MM180: the footer's one line about the app, with the same "Notify me" form as the home note.
 * Hidden on /lab, the editors' pages and translator deployments (lib/waitlist/visibility.ts);
 * the chromeless surfaces have no footer at all.
 */
export function AppWaitlistFooterLine() {
  const { t } = useLocalization(['interface']);
  const pathname = usePathname();
  if (appWaitlistHidden(pathname)) return null;
  return (
    <AppWaitlistForm
      placement="footer"
      className="mt-4 max-w-md"
      lead={<p className="text-sm text-muted-foreground">{t('interface:appWaitlist.footerLine')}</p>}
    />
  );
}

export default AppWaitlistFooterLine;
