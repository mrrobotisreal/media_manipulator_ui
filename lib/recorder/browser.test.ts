import { describe, expect, it } from 'vitest';

import { browserFamily, osFamily } from './browser';
import { refusalHelpKey } from './help';

const CHROME_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const EDGE_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0';
const FIREFOX_WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0';
const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

describe('recorder browser and system detection (refusal help only)', () => {
  it('names the browser family', () => {
    expect(browserFamily(CHROME_MAC)).toBe('chromium');
    expect(browserFamily(EDGE_WIN)).toBe('chromium');
    expect(browserFamily(FIREFOX_WIN)).toBe('firefox');
    expect(browserFamily(SAFARI_MAC)).toBe('safari');
    expect(browserFamily('curl/8')).toBe('other');
  });

  it('names the system (phones are "other")', () => {
    expect(osFamily(CHROME_MAC)).toBe('mac');
    expect(osFamily(FIREFOX_WIN)).toBe('windows');
    expect(osFamily(CHROME_ANDROID)).toBe('other');
  });

  it('picks the help for each refusal', () => {
    expect(refusalHelpKey('denied', 'screen', 'firefox', 'windows')).toBe('recorder.help.denied.screen');
    expect(refusalHelpKey('denied', 'camera', 'safari', 'mac')).toBe('recorder.help.denied.camera.safari');
    expect(refusalHelpKey('denied', 'microphone', 'chromium', 'windows')).toBe('recorder.help.denied.microphone.chromium');
    expect(refusalHelpKey('os_blocked', 'screen', 'chromium', 'mac')).toBe('recorder.help.osBlocked.mac.screen');
    expect(refusalHelpKey('os_blocked', 'camera', 'chromium', 'windows')).toBe('recorder.help.osBlocked.windows.camera');
    expect(refusalHelpKey('os_blocked', 'screen', 'chromium', 'windows')).toBe('recorder.help.osBlocked.other');
    expect(refusalHelpKey('host_blocked', 'microphone', 'chromium', 'mac')).toBe('recorder.help.hostBlocked');
    expect(refusalHelpKey('not_found', 'camera', 'chromium', 'mac')).toBe('recorder.help.notFound.camera');
    expect(refusalHelpKey('busy', 'camera', 'chromium', 'mac')).toBe('recorder.help.busy');
    expect(refusalHelpKey('unsupported', 'screen', 'other', 'other')).toBe('recorder.help.unsupported');
    expect(refusalHelpKey('failed', 'screen', 'other', 'other')).toBe('recorder.help.failed');
  });
});
