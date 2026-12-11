/**
 * Which browser and operating system the refusal help should talk about (MM203 decision 9).
 * Read from the user agent only to pick a help paragraph; never sent anywhere.
 */
export type BrowserFamily = 'chromium' | 'firefox' | 'safari' | 'other';
export type OsFamily = 'mac' | 'windows' | 'other';

export function browserFamily(ua: string): BrowserFamily {
  if (/Firefox\/|FxiOS\//.test(ua)) return 'firefox';
  if (/Edg\/|OPR\/|Chrome\/|Chromium\/|CriOS\//.test(ua)) return 'chromium';
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return 'safari';
  return 'other';
}

export function osFamily(ua: string): OsFamily {
  if (/iPhone|iPad|iPod|Android/.test(ua)) return 'other';
  if (/Mac OS X|Macintosh/.test(ua)) return 'mac';
  if (/Windows/.test(ua)) return 'windows';
  return 'other';
}
