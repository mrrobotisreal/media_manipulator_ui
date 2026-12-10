/**
 * MM220: Aperture opens Photoshop files (PSD, PSB) as one flattened picture.
 * Acceptance 2: the pickers accept .psd,.psb (only while the server reads PSD), a
 * guest choosing a PSD is asked to sign in, a signed-in open shows the notice, and
 * the refusal message renders for photo_psd_no_composite. Plus the analytics props
 * and the capabilities / create parsing the editor relies on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import enPanels from '@/i18n/locales/en-us/interface/panels.json';
import { PhotoApiError, createPhotoProject, getPhotoCapabilities, resetCapabilitiesCache, type FetchLike } from '@/lib/photo/projectsApi';
import { newPhotoDoc } from '@/lib/photo/photoTypes';
import { isLikelyServerOnlyFormat } from '@/lib/photo/projects';
import { isPhotoshopFile, parsePsdInfo, photoAccept, psdInfoOfError, psdOpenedProps, psdOutcomeOf, undecodedOpen } from '@/lib/photo/psd';
import { BatchApply } from './batch-apply';
import { PsdNotice } from './dialogs';
import { OpenScreen } from './open-screen';
import { Wrap } from './test-utils';

vi.mock('next/navigation', () => ({ usePathname: () => '/photo/new', useRouter: () => ({ push: vi.fn() }) }));

const NOTE = 'Photoshop files (PSD, PSB) open as one flattened picture. Layers, text and effects are merged as Photoshop last saved them.';
const REFUSAL = 'This Photoshop file was saved without a flattened preview. Open it in Photoshop, turn on Maximize Compatibility, save, and try again.';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const psdFile = (name = 'Poster.psd', type = 'image/vnd.adobe.photoshop') => new File(['8BPS'], name, { type });

const openScreen = (over: Partial<React.ComponentProps<typeof OpenScreen>> = {}) =>
  render(
    <Wrap>
      <OpenScreen onFile={() => undefined} localName={null} onContinueLocal={() => undefined} recent={[]} onOpenRecent={() => undefined} error={null} {...over} />
    </Wrap>,
  );

beforeEach(() => resetCapabilitiesCache());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('MM220 English copy (decision 5 and 3)', () => {
  it('ships the open-screen line / notice and the no-composite refusal word for word', () => {
    expect(enPanels.photo.open.psdNote).toBe(NOTE);
    expect(enPanels.photo.open.psdNoComposite).toBe(REFUSAL);
  });
});

describe('the pickers accept .psd,.psb', () => {
  it('the open screen offers Photoshop files and shows its line when the server reads PSD', () => {
    openScreen({ psd: true });
    const accept = screen.getByTestId('photo-file-input').getAttribute('accept') ?? '';
    expect(accept.split(',')).toEqual(expect.arrayContaining(['image/*', '.heic', '.heif', '.tif', '.tiff', '.psd', '.psb']));
    expect(screen.getByTestId('photo-psd-line').textContent).toBe(NOTE);
  });

  it('without a PSD reader on the server: no .psd in the picker and no line', () => {
    openScreen({ psd: false });
    expect(screen.getByTestId('photo-file-input').getAttribute('accept')).toBe('image/*,.heic,.heif,.tif,.tiff');
    expect(screen.queryByTestId('photo-psd-line')).toBeNull();
  });

  it('batch accepts Photoshop files too (each becomes a flattened photo)', () => {
    render(
      <Wrap>
        <BatchApply doc={newPhotoDoc(10, 10)} options={{ format: 'jpg', quality: 90, metadataMode: 'strip' }} photoBatch={3} signedIn renderReady psd />
      </Wrap>,
    );
    expect(screen.getByTestId('batch-input').getAttribute('accept')).toBe(photoAccept(true));
    expect(photoAccept(true)).toMatch(/\.psd,\.psb$/);
  });
});

describe('opening a Photoshop file', () => {
  it('is a server-only format, like HEIC', () => {
    expect(isPhotoshopFile(psdFile())).toBe(true);
    expect(isPhotoshopFile(psdFile('Big.PSB', ''))).toBe(true);
    expect(isPhotoshopFile({ name: 'x.jpg', type: 'image/jpeg' })).toBe(false);
    expect(isLikelyServerOnlyFormat(psdFile('a.psd', ''))).toBe(true);
    expect(isLikelyServerOnlyFormat({ name: 'x', type: 'image/vnd.adobe.photoshop' })).toBe(true);
  });

  it('a guest choosing a PSD sees the sign-in message (rendered on the open screen)', () => {
    const file = psdFile();
    const next = undecodedOpen(file, { signedIn: false, serverOnly: isLikelyServerOnlyFormat(file), psdReadable: true });
    expect(next).toBe('sign_in');
    openScreen({ psd: true, error: enPanels.photo.open.signInFormat });
    expect(screen.getByRole('alert').textContent).toBe('Sign in to edit this format.');
  });

  it('a signed-in visitor uploads it; a server without a PSD reader makes it unreadable for everyone', () => {
    expect(undecodedOpen(psdFile(), { signedIn: true, serverOnly: true, psdReadable: true })).toBe('upload');
    expect(undecodedOpen(psdFile(), { signedIn: true, serverOnly: true, psdReadable: null })).toBe('upload');
    expect(undecodedOpen(psdFile(), { signedIn: true, serverOnly: true, psdReadable: false })).toBe('unreadable');
    expect(undecodedOpen(psdFile(), { signedIn: false, serverOnly: true, psdReadable: false })).toBe('unreadable');
    // HEIC is unchanged.
    expect(undecodedOpen({ name: 'a.heic', type: 'image/heic' }, { signedIn: false, serverOnly: true, psdReadable: false })).toBe('sign_in');
  });

  it('a signed-in open shows the notice, and Close dismisses it', () => {
    const onDismiss = vi.fn();
    render(
      <Wrap>
        <PsdNotice onDismiss={onDismiss} />
      </Wrap>,
    );
    const notice = screen.getByTestId('psd-notice');
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain(NOTE);
    fireEvent.click(screen.getByTestId('psd-notice-dismiss'));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it('the refusal message renders for photo_psd_no_composite', () => {
    const err = new PhotoApiError(422, 'photo_psd_no_composite', { error: 'photo_psd_no_composite', psd: { bits: 8, colorMode: 'rgb', large: false } });
    expect(psdOutcomeOf(err)).toBe('no_composite');
    openScreen({ psd: true, error: psdOutcomeOf(err) === 'no_composite' ? enPanels.photo.open.psdNoComposite : enPanels.photo.open.decodeFailed });
    expect(screen.getByRole('alert').textContent).toBe(REFUSAL);
  });
});

describe('photo_psd_opened props', () => {
  it('maps every outcome', () => {
    expect(psdOutcomeOf(new PhotoApiError(413, 'photo_too_many_pixels'))).toBe('too_large');
    expect(psdOutcomeOf(new PhotoApiError(413, 'photo_file_too_large'))).toBe('too_large');
    expect(psdOutcomeOf(new PhotoApiError(415, 'photo_unsupported_source'))).toBe('decode_failed');
    expect(psdOutcomeOf(new PhotoApiError(502, 'photo_ingest_failed'))).toBe('decode_failed');
    expect(psdOutcomeOf(new Error('proxy decode'))).toBe('decode_failed');
  });

  it('sends bits and color_mode only when the server answered them', () => {
    expect(psdOpenedProps('ok', { bits: 16, colorMode: 'cmyk', large: true })).toEqual({ mode: 'flattened', outcome: 'ok', bits: '16', color_mode: 'cmyk' });
    expect(psdOpenedProps('ok', { bits: 12, colorMode: 'weird' })).toEqual({ mode: 'flattened', outcome: 'ok' });
    expect(psdOpenedProps('decode_failed')).toEqual({ mode: 'flattened', outcome: 'decode_failed' });
    const err = new PhotoApiError(422, 'photo_psd_no_composite', { psd: { bits: 8, colorMode: 'rgb' } });
    expect(psdOpenedProps(psdOutcomeOf(err), psdInfoOfError(err))).toEqual({ mode: 'flattened', outcome: 'no_composite', bits: '8', color_mode: 'rgb' });
    expect(parsePsdInfo(null)).toBeUndefined();
  });
});

describe('API parsing', () => {
  it('reads capabilities.psd (false when absent or on failure)', async () => {
    const f = vi.fn<FetchLike>().mockResolvedValueOnce(json(200, { enabled: true, render: true, formats: ['jpg'], psd: true, tier: 'free' }));
    expect((await getPhotoCapabilities(f, 0)).psd).toBe(true);
    resetCapabilitiesCache();
    f.mockResolvedValueOnce(json(200, { enabled: true }));
    expect((await getPhotoCapabilities(f, 0)).psd).toBe(false);
    resetCapabilitiesCache();
    f.mockRejectedValueOnce(new Error('offline'));
    expect((await getPhotoCapabilities(f, 0)).psd).toBe(false);
  });

  it('keeps the psd header facts of a created project', async () => {
    const project = { id: 'p1', name: 'Poster', revision: 1, width: 64, height: 48, thumbUrl: '/t', updatedAt: '' };
    const f = vi.fn<FetchLike>().mockResolvedValueOnce(json(201, { project, doc: newPhotoDoc(64, 48), psd: { bits: 8, colorMode: 'rgb', large: false } }));
    const got = await createPhotoProject({ file: psdFile(), fileName: 'Poster.psd' }, { fetchImpl: f });
    expect(got.psd).toEqual({ bits: 8, colorMode: 'rgb', large: false });
    f.mockResolvedValueOnce(json(422, { error: 'photo_psd_no_composite', psd: { bits: 8, colorMode: 'rgb' } }));
    await expect(createPhotoProject({ file: psdFile(), fileName: 'Flat.psd' }, { fetchImpl: f })).rejects.toMatchObject({ status: 422, code: 'photo_psd_no_composite' });
  });
});
