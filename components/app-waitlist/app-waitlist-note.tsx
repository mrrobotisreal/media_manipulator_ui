import { Smartphone } from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { getServerT } from '@/lib/i18n/server';
import { isTranslatorEnv } from '@/lib/translator/mode';

import { AppWaitlistForm } from './app-waitlist-form';

/**
 * MM180: the "the app is coming" note on the home page, under the converter and before the page
 * prose. The sentence is server-rendered, so "the Media Manipulator app for Android" is in the
 * crawlable HTML; "Notify me" and the form are the client island. Not on translator deployments.
 */
export function AppWaitlistNote({ locale }: { locale: string }) {
  if (isTranslatorEnv()) return null;
  const t = getServerT('interface', locale);
  const lead = (
    <div className="flex items-start gap-4">
      {/* The home page's step-marker treatment, holding a phone. */}
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-md border border-primary/40 bg-primary/10 text-primary"
      >
        <Smartphone className="size-5" />
      </span>
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">{t('interface:appWaitlist.noteTitle')}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t('interface:appWaitlist.noteBody')}</p>
      </div>
    </div>
  );
  return (
    <div className="mm-motion-always mx-auto max-w-[1600px] px-4 pb-6">
      <Panel level="1" as="section" data-section="home-app-waitlist">
        <AppWaitlistForm placement="home" lead={lead} />
      </Panel>
    </div>
  );
}

export default AppWaitlistNote;
