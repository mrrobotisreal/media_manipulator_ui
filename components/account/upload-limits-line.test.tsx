/**
 * MM178: the upload-limits line under every upload box. Mocked limits only (deliberately not
 * the production numbers), so nothing here can pass because a plan value is written in code.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({
  auth: null as unknown,
  upgrade: { run: vi.fn(), visible: true, busy: false },
  placement: '' as string,
}));

vi.mock('@/lib/auth/AuthProvider', () => ({ useAuth: () => h.auth }));
vi.mock('@/lib/billing/useUpgradeAction', () => ({
  useUpgradeAction: (placement: string) => {
    h.placement = placement;
    return h.upgrade;
  },
}));
vi.mock('@/i18n/useLocalizedHref', () => ({ useLocalizedHref: () => (p: string) => `/de${p}` }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('@/i18n/useLocalization', async () => {
  const m = await import('@/lib/billing/test-utils');
  return { useLocalization: () => m.fakeLocalization() };
});

import { UploadLimitsLine } from './upload-limits-line';

const MB = 1024 ** 2;
const GUEST_LIMITS = {
  opsPerDay: 7,
  aiOpsPerDay: 2,
  exportsPerDay: 1,
  maxFileBytes: 150 * MB,
  maxVideoSeconds: 420,
  maxOutputHeight: 720,
  maxLadderHeight: 720,
  studioProjects: 1,
  priorityGpu: false,
  resultRetentionHours: 36,
  adsRemoved: false,
};
const FREE_LIMITS = { ...GUEST_LIMITS, opsPerDay: 30, aiOpsPerDay: 6, maxFileBytes: 3 * 1024 ** 3, maxVideoSeconds: 7200, resultRetentionHours: 4320 };

function authAs(tier: string, limits: unknown, loading = false) {
  h.auth = { tier, loading, limits, user: tier === 'anonymous' ? null : { uid: 'u' }, openAuth: vi.fn() };
}

const visible = (container: HTMLElement) => container.querySelector('[data-upload-limits] > p')!.textContent;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  h.upgrade = { run: vi.fn(), visible: true, busy: false };
});

describe('UploadLimitsLine', () => {
  it('guest on a video tool: size, length, daily jobs, deletion window, no account needed, and the free-account link', () => {
    authAs('anonymous', GUEST_LIMITS);
    const { container } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(visible(container)).toBe(
      [
        'interface:upgradeSurfaces.fileLimit|size=150 MB',
        'interface:authModal.plans.maxVideoLength|duration=7 min',
        'interface:planSummary.ops|value=7',
        'interface:uploadLimits.guestDeleted|period=36 hours',
        'interface:uploadLimits.noAccount',
        'interface:upgradeSurfaces.fileLimitMoreFree',
      ].join(' · '),
    );
    fireEvent.click(screen.getByRole('button', { name: 'interface:upgradeSurfaces.fileLimitMoreFree' }));
    expect(h.upgrade.run).toHaveBeenCalledTimes(1);
    // The existing tracking placement is kept.
    expect(h.placement).toBe('file_limit_hint');
  });

  it('signed in (free): the plan numbers and "kept for the time you chose", with the Premium link', () => {
    authAs('free', FREE_LIMITS);
    const { container } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(visible(container)).toBe(
      [
        'interface:upgradeSurfaces.fileLimit|size=3 GB',
        'interface:authModal.plans.maxVideoLength|duration=2 hr',
        'interface:planSummary.ops|value=30',
        'interface:uploadLimits.accountKept',
        'interface:upgradeSurfaces.fileLimitMorePremium',
      ].join(' · '),
    );
    expect(visible(container)).not.toContain('guestDeleted');
  });

  it('MM193: the retention fact links to "What happens to your file" in the page locale, nothing else does', () => {
    authAs('anonymous', GUEST_LIMITS);
    const { container, unmount } = render(<UploadLimitsLine length="video" metric="ops" />);
    const links = container.querySelectorAll('[data-upload-limits] > p a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/de/how-it-works#your-files');
    expect(links[0].textContent).toBe('interface:uploadLimits.guestDeleted|period=36 hours');
    expect(links[0].getAttribute('data-track')).toBe('tool.upload-limits:your-files');
    unmount();
    authAs('free', FREE_LIMITS);
    const signedIn = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(signedIn.container.querySelector('[data-upload-limits] > p a')?.textContent).toBe('interface:uploadLimits.accountKept');
    signedIn.unmount();
    authAs('anonymous', null, true);
    const pending = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(pending.container.querySelector('[data-upload-limits] > p a')?.textContent).toBe('interface:common.retentionPromiseShort');
    pending.unmount();
    // The metadata inspector states no retention, so it has no link.
    authAs('anonymous', GUEST_LIMITS);
    const inspector = render(<UploadLimitsLine length={null} metric={null} keepsFiles={false} />);
    expect(inspector.container.querySelector('[data-upload-limits] a')).toBeNull();
  });

  it('a paid plan sees its limits and no upsell', () => {
    authAs('premium', FREE_LIMITS);
    render(<UploadLimitsLine length="video" metric="ops" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a video tool shows a length; an image tool does not', () => {
    authAs('anonymous', GUEST_LIMITS);
    const { container: video } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(visible(video)).toContain('maxVideoLength');
    cleanup();
    const { container: image } = render(<UploadLimitsLine length={null} metric="ops" />);
    expect(visible(image)).not.toContain('maxVideoLength');
    expect(visible(image)).not.toContain('Length');
    expect(visible(image)).not.toContain('min');
  });

  it('an AI tool states the AI allowance', () => {
    authAs('anonymous', GUEST_LIMITS);
    const { container } = render(<UploadLimitsLine length={null} metric="ai_ops" />);
    expect(visible(container)).toContain('interface:planSummary.aiOps|value=2');
  });

  it.each([
    ['resolving', true, GUEST_LIMITS],
    ['failed (no limits)', false, null],
  ])('unknown limits (%s): the retention sentence only, no number, no link', (_label, loading, limits) => {
    authAs('anonymous', limits, loading as boolean);
    const { container } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(visible(container)).toBe('interface:common.retentionPromiseShort');
    expect(visible(container)).not.toMatch(/\d/);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('outside the auth provider (/embed) renders nothing', () => {
    h.auth = null;
    const { container } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect(container.innerHTML).toBe('');
  });

  it('reserves its height: the pending, guest and signed-in stand-ins share the visible line\'s grid cell', () => {
    authAs('anonymous', null, true);
    const { container } = render(<UploadLimitsLine length="video" metric="ops" />);
    const box = container.querySelector('[data-upload-limits]')!;
    expect(box.className).toContain('grid');
    expect(box.className).toContain('[&>*]:col-start-1');
    expect(box.className).toContain('[&>*]:row-start-1');
    const sizers = [...box.querySelectorAll('[data-sizer]')];
    expect(sizers).toHaveLength(3);
    for (const s of sizers) {
      expect(s.getAttribute('aria-hidden')).toBe('true');
      expect(s.className).toContain('invisible');
      // No text node: the stand-in is pseudo-element content, never page text.
      expect(s.textContent).toBe('');
    }
    const [pending, guest, account] = sizers.map((s) => s.getAttribute('data-sizer')!);
    expect(pending).toBe('interface:common.retentionPromiseShort');
    expect(guest).toContain('interface:uploadLimits.guestDeleted');
    expect(guest).toContain('interface:upgradeSurfaces.fileLimitMoreFree');
    expect(account).toContain('interface:uploadLimits.accountKept');
    expect(account).toContain('interface:upgradeSurfaces.fileLimitMorePremium');
    // The stand-ins are the same whatever state the line is in, so the box cannot change size.
    authAs('anonymous', GUEST_LIMITS);
    cleanup();
    const { container: ready } = render(<UploadLimitsLine length="video" metric="ops" />);
    expect([...ready.querySelectorAll('[data-sizer]')].map((s) => s.getAttribute('data-sizer'))).toEqual([pending, guest, account]);
  });
});

describe('no plan number is a literal in the component (MM178 acceptance 3)', () => {
  const source = readFileSync(join(__dirname, 'upload-limits-line.tsx'), 'utf8');
  it.each(['200 MB', '5 min', '24 hours', '24 hr', '24 h'])('"%s" does not appear', (needle) => {
    expect(source.toLowerCase()).not.toContain(needle.toLowerCase());
  });
  it('no number at all in the component (class names aside)', () => {
    const code = source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
      .replace(/className="[^"]*"/g, '');
    expect(code.match(/(?<![\w.])\d+(?![\w])/g) ?? []).toEqual([]);
  });
});
