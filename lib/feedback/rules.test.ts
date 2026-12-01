import { describe, expect, it } from 'vitest';

import { TOOL_PAGE_MAP } from '@/content/toolPages';

import { downReasons, FAILED_REASONS, feedbackToolSlug, reasonsFor, toolFamily } from './reasons';
import {
  EMPTY_GENERAL_DRAFT,
  GENERAL_DRAFT_KEY,
  detailPut,
  detailedProps,
  emailOk,
  feedbackAllowed,
  generalSentProps,
  givenProps,
  pagePathOf,
  readGeneralDraft,
  validateGeneral,
  validateNote,
  votePut,
  writeGeneralDraft,
} from './rules';

describe('feedbackAllowed (design §3.1 "When it hides")', () => {
  it('shows on a fresh tool result', () => {
    expect(feedbackAllowed({ pathname: '/tools/compress-video' })).toBe(true);
    expect(feedbackAllowed({ pathname: '/de/tools/compress-video', resultSurface: 'tool_page' })).toBe(true);
    expect(feedbackAllowed({ pathname: '/', resultSurface: 'home' })).toBe(true);
  });

  it.each([
    ['read-only', { pathname: '/r/abc', readOnly: true }],
    ['history', { pathname: '/account', resultSurface: 'history' as const }],
    ['shared', { pathname: '/r/abc', resultSurface: 'shared' as const }],
    ['embed', { pathname: '/embed/content-studio' }],
    ['/dr', { pathname: '/dr/docs' }],
    ['/lab', { pathname: '/lab' }],
    ['localized /lab', { pathname: '/ja/lab/console' }],
    ['translator', { pathname: '/tools/compress-video', translator: true }],
  ])('hides on %s', (_, placement) => {
    expect(feedbackAllowed(placement)).toBe(false);
  });
});

describe('reason sets per family (design §3.4)', () => {
  const common = ['quality', 'not_expected', 'too_slow', 'wrong_settings'];

  it('maps API ids and page slugs to the same family', () => {
    expect(toolFamily('ai_remove_background')).toBe('ai_image');
    expect(toolFamily('remove-background-from-image')).toBe('ai_image');
    expect(toolFamily('ai_ai_upscale')).toBe('ai_image');
    expect(toolFamily('image_restore')).toBe('ai_image');
    expect(toolFamily('ai_clean_voice')).toBe('audio_ai');
    expect(toolFamily('isolate-vocals-from-song')).toBe('audio_ai');
    expect(toolFamily('transcribe')).toBe('transcription');
    expect(toolFamily('caption_translator')).toBe('transcription');
    expect(toolFamily('video_summary')).toBe('transcription');
    expect(toolFamily('compress-video')).toBe('standard');
    expect(toolFamily('convert')).toBe('standard');
    expect(toolFamily(null)).toBe('standard');
  });

  it('editor export surfaces are editor_export whatever the tool', () => {
    expect(toolFamily(null, 'studio_export')).toBe('editor_export');
    expect(toolFamily('anything', 'photo_export')).toBe('editor_export');
    expect(toolFamily('aperture')).toBe('editor_export');
    expect(toolFamily('studio_export')).toBe('editor_export');
  });

  it('adds the family extra before Other', () => {
    expect(downReasons('standard')).toEqual([...common, 'other']);
    expect(downReasons('ai_image')).toEqual([...common, 'artifacts', 'other']);
    expect(downReasons('audio_ai')).toEqual([...common, 'audio_artifacts', 'other']);
    expect(downReasons('transcription')).toEqual([...common, 'inaccurate_text', 'other']);
    expect(downReasons('editor_export')).toEqual([...common, 'export_mismatch', 'other']);
  });

  it('failed has its own set; up has none', () => {
    expect(reasonsFor('failed', 'ai_image')).toEqual(['failed_on_file', 'too_long', 'unhelpful_error', 'other']);
    expect(reasonsFor('up', 'ai_image')).toEqual([]);
    expect([...FAILED_REASONS]).toEqual(reasonsFor('failed', 'standard'));
  });

  it('every family slug is a real /tools page (or an editor id)', () => {
    for (const tool of ['remove-background-from-image', 'clean-voice-audio', 'transcribe-video', 'srt-generator', 'caption-translator', 'content-studio', 'motion']) {
      expect(TOOL_PAGE_MAP[tool], tool).toBeDefined();
    }
    expect(feedbackToolSlug('ai_remove_background')).toBe('remove-background-from-image');
    expect(feedbackToolSlug('compress_video')).toBe('compress-video');
  });
});

describe('validation', () => {
  it('a note is optional and capped at 1000 characters', () => {
    expect(validateNote({ text: '', email: '' }, false)).toBeNull();
    expect(validateNote({ text: 'x'.repeat(1000), email: '' }, false)).toBeNull();
    expect(validateNote({ text: 'x'.repeat(1001), email: '' }, false)).toBe('tooLong');
  });

  it('the email is checked only for guests', () => {
    expect(validateNote({ text: '', email: 'nope' }, true)).toBe('email');
    expect(validateNote({ text: '', email: 'nope' }, false)).toBeNull();
    expect(emailOk('')).toBe(true);
    expect(emailOk('a@b.co')).toBe(true);
    expect(emailOk('a b@c.co')).toBe(false);
  });

  it('the general box needs 10 to 1000 characters after whitespace is collapsed', () => {
    expect(validateGeneral({ text: '   short   ', email: '' }, false)).toBe('tooShort');
    expect(validateGeneral({ text: 'a  b  c  d  e', email: '' }, false)).toBe('tooShort');
    expect(validateGeneral({ text: 'Ten chars!', email: '' }, false)).toBeNull();
    expect(validateGeneral({ text: 'y'.repeat(1001), email: '' }, false)).toBe('tooLong');
    expect(validateGeneral({ text: 'Long enough text', email: 'bad' }, true)).toBe('email');
  });
});

describe('request bodies', () => {
  it('a vote is a bare partial upsert', () => {
    expect(votePut('up', 'result', 'en-US')).toEqual({ verdict: 'up', surface: 'result', locale: 'en-US' });
  });

  it('details send reasons on down/failed, the email for guests only', () => {
    const d = { verdict: 'down' as const, reasons: ['quality'], text: '  blurry   edges ', email: ' me@x.io ' };
    expect(detailPut(d, { surface: 'result', locale: 'en-US', guest: true })).toEqual({
      verdict: 'down', surface: 'result', locale: 'en-US', body: 'blurry edges', reasons: ['quality'], reply_email: 'me@x.io',
    });
    expect(detailPut(d, { surface: 'result', locale: 'en-US', guest: false })).not.toHaveProperty('reply_email');
    expect(detailPut({ ...d, verdict: 'up' }, { surface: 'result', locale: 'en-US', guest: false })).not.toHaveProperty('reasons');
  });

  it('the page path drops query and hash', () => {
    expect(pagePathOf('/tools/compress-video?x=1#y')).toBe('/tools/compress-video');
    expect(pagePathOf('')).toBe('/');
    expect(pagePathOf('/' + 'a'.repeat(300)).length).toBe(200);
  });
});

describe('analytics payloads carry no text (design §6)', () => {
  const secret = 'my private note about passport.jpg me@x.io';

  it('result_feedback_given: changed only on a switch', () => {
    expect(givenProps('result', 'down', 'ai_image', null)).toEqual({ surface: 'result', verdict: 'down', tool_family: 'ai_image', changed: false });
    expect(givenProps('result', 'down', 'standard', 'up').changed).toBe(true);
    expect(givenProps('result', 'down', 'standard', 'down').changed).toBe(false);
  });

  it('result_feedback_detailed and general_feedback_sent: counts and buckets only', () => {
    const detailed = detailedProps('result', 'down', 2, secret);
    expect(detailed).toEqual({ surface: 'result', verdict: 'down', reasons_count: 2, has_text: true, chars_bucket: '1-99' });
    const sent = generalSentProps('footer', 'idea', secret);
    expect(sent).toEqual({ entry: 'footer', general_kind: 'idea', chars_bucket: '1-99' });
    for (const props of [detailed, sent]) {
      const wire = JSON.stringify(props);
      expect(wire).not.toContain('private');
      expect(wire).not.toContain('@');
      expect(wire).not.toContain('quality');
    }
    expect(detailedProps('failed', 'failed', 0, '').chars_bucket).toBe('0');
  });
});

describe('the general draft (sessionStorage)', () => {
  it('round-trips and clears when empty', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    expect(readGeneralDraft(storage)).toEqual(EMPTY_GENERAL_DRAFT);
    writeGeneralDraft(storage, { kind: 'problem', text: 'The export stalls', email: '' });
    expect(readGeneralDraft(storage)).toEqual({ kind: 'problem', text: 'The export stalls', email: '' });
    writeGeneralDraft(storage, null);
    expect(store.has(GENERAL_DRAFT_KEY)).toBe(false);
  });

  it('survives junk and blocked storage', () => {
    expect(readGeneralDraft({ getItem: () => '{bad json' })).toEqual(EMPTY_GENERAL_DRAFT);
    expect(readGeneralDraft({ getItem: () => JSON.stringify({ kind: 'evil', text: 3 }) })).toEqual(EMPTY_GENERAL_DRAFT);
    expect(() => writeGeneralDraft({ setItem: () => { throw new Error('quota'); }, removeItem: () => undefined }, { kind: 'idea', text: 'x', email: '' })).not.toThrow();
    expect(readGeneralDraft({ getItem: () => { throw new Error('blocked'); } })).toEqual(EMPTY_GENERAL_DRAFT);
  });
});
