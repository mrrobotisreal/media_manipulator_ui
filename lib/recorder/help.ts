/**
 * The i18n key of the help shown when a recording cannot start (MM203 decision 9): what was
 * refused, by whom, and how to allow it in this browser and on this system.
 */
import type { BrowserFamily, OsFamily } from './browser';
import type { RecorderFailure, RecorderPermission } from './types';

export function refusalHelpKey(failure: RecorderFailure, permission: RecorderPermission, browser: BrowserFamily, os: OsFamily): string {
  switch (failure) {
    case 'denied':
      return permission === 'screen' ? 'recorder.help.denied.screen' : `recorder.help.denied.${permission}.${browser}`;
    case 'os_blocked':
      if (os === 'mac') return `recorder.help.osBlocked.mac.${permission}`;
      if (os === 'windows' && permission !== 'screen') return `recorder.help.osBlocked.windows.${permission}`;
      return 'recorder.help.osBlocked.other';
    case 'host_blocked':
      return 'recorder.help.hostBlocked';
    case 'not_found':
      return permission === 'screen' ? 'recorder.help.failed' : `recorder.help.notFound.${permission}`;
    case 'busy':
      return 'recorder.help.busy';
    case 'unsupported':
      return 'recorder.help.unsupported';
    default:
      return 'recorder.help.failed';
  }
}

/** The heading over the help: which source was refused. */
export function refusalTitleKey(permission: RecorderPermission): string {
  return `recorder.refused.${permission}`;
}
