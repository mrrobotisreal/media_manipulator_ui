import { beforeEach, describe, expect, it } from 'vitest';

import { ReviewApiError, type ReviewsMe } from './api';
import {
  buildReviewPut,
  charsBucket,
  clearDraft,
  composerErrorKey,
  currentPromptNumber,
  deepLinkState,
  defaultDisplayMode,
  displayNameOptions,
  isPrivateDraft,
  isPromptEligible,
  nextPromptNumber,
  readDraft,
  reviewTextLength,
  reviewTierProp,
  statusKey,
  stripAllowed,
  submittedProps,
  supportHref,
  validateDraft,
  writeDraft,
  type ReviewDraft,
} from './rules';

const me = (over: Partial<ReviewsMe> = {}): ReviewsMe => ({
  review: null,
  prompt: { eligible: true, reason: 'ok', next_eligible_at: null },
  qualification: { completed_jobs: 4, distinct_days: 2, account_age_hours: 72 },
  ...over,
});

const draft = (over: Partial<ReviewDraft> = {}): ReviewDraft => ({
  rating: 5,
  text: '',
  toolAttached: true,
  displayMode: 'name_initial',
  role: '',
  consent: true,
  ...over,
});

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('strip visibility (design §3.2)', () => {
  it('asks on a tool page, the home page and a localized path', () => {
    expect(stripAllowed({ pathname: '/tools/compress-video', resultSurface: 'tool_page' })).toBe(true);
    expect(stripAllowed({ pathname: '/', resultSurface: 'home' })).toBe(true);
    expect(stripAllowed({ pathname: '/de/tools/compress-video' })).toBe(true);
  });

  it('never on read-only results, history or shared surfaces', () => {
    expect(stripAllowed({ pathname: '/r/abc', readOnly: true })).toBe(false);
    expect(stripAllowed({ pathname: '/', resultSurface: 'history' })).toBe(false);
    expect(stripAllowed({ pathname: '/account', resultSurface: 'shared' })).toBe(false);
  });

  it('never on embed, /dr or /lab, with or without a locale prefix', () => {
    expect(stripAllowed({ pathname: '/embed/content-studio' })).toBe(false);
    expect(stripAllowed({ pathname: '/dr' })).toBe(false);
    expect(stripAllowed({ pathname: '/dr/chat' })).toBe(false);
    expect(stripAllowed({ pathname: '/lab' })).toBe(false);
    expect(stripAllowed({ pathname: '/ru/lab/console' })).toBe(false);
    // A page that merely starts with the letters is still asked.
    expect(stripAllowed({ pathname: '/drafts' })).toBe(true);
  });

  it('never on a translator deployment', () => {
    expect(stripAllowed({ pathname: '/tools/x', translator: true })).toBe(false);
  });

  it('only an eligible server answer with no review asks; a 404 (null) never does', () => {
    expect(isPromptEligible(me())).toBe(true);
    expect(isPromptEligible(null)).toBe(false);
    expect(isPromptEligible(undefined)).toBe(false);
    expect(isPromptEligible(me({ prompt: { eligible: false, reason: 'cooldown', next_eligible_at: null } }))).toBe(false);
  });
});

describe('composer validation and private feedback (design §4.2)', () => {
  it('star-only (empty text) is valid', () => {
    expect(validateDraft({ rating: 4, text: '', role: '' })).toBeNull();
    expect(validateDraft({ rating: 4, text: '   \n ', role: '' })).toBeNull();
  });

  it('text is 20-500 characters after whitespace is collapsed', () => {
    expect(validateDraft({ rating: 5, text: 'too short here', role: '' })).toBe('tooShort');
    expect(validateDraft({ rating: 5, text: 'a'.repeat(20), role: '' })).toBeNull();
    expect(validateDraft({ rating: 5, text: 'a'.repeat(500), role: '' })).toBeNull();
    expect(validateDraft({ rating: 5, text: 'a'.repeat(501), role: '' })).toBe('tooLong');
    // 19 letters padded with spaces is still 19.
    expect(validateDraft({ rating: 5, text: `  ${'a'.repeat(19)}     `, role: '' })).toBe('tooShort');
  });

  it('counts code points, not UTF-16 units (emoji, CJK)', () => {
    expect(reviewTextLength('😀'.repeat(20))).toBe(20);
    expect(validateDraft({ rating: 5, text: '好'.repeat(20), role: '' })).toBeNull();
  });

  it('the role is at most 40 characters and a rating is required', () => {
    expect(validateDraft({ rating: 5, text: '', role: 'r'.repeat(41) })).toBe('roleTooLong');
    expect(validateDraft({ rating: null, text: '', role: '' })).toBe('noRating');
  });

  it('unchecked consent or empty text saves as private feedback', () => {
    expect(isPrivateDraft({ text: 'a'.repeat(30), consent: true })).toBe(false);
    expect(isPrivateDraft({ text: 'a'.repeat(30), consent: false })).toBe(true);
    expect(isPrivateDraft({ text: '', consent: true })).toBe(true);
  });

  it('the PUT body leaves out empty optionals and the detached tool', () => {
    const ctx = { surface: 'result' as const, locale: 'pt-BR', tool: 'compress-video', jobId: 'job_1' };
    expect(buildReviewPut(draft(), ctx)).toEqual({
      rating: 5,
      display_mode: 'name_initial',
      consent_public: true,
      locale: 'pt-br',
      source: 'result',
      tool: 'compress-video',
      job_id: 'job_1',
    });
    const full = buildReviewPut(draft({ text: '  Fast   and clean output, thanks  ', role: ' Editor ', toolAttached: false }), ctx);
    expect(full.body).toBe('Fast and clean output, thanks');
    expect(full.role).toBe('Editor');
    expect(full.tool).toBeUndefined();
  });

  it('display options render like the API (Mitch W. / Mitch / Anonymous only)', () => {
    expect(displayNameOptions('Mitch  Wintrow')).toEqual({ name_initial: 'Mitch W.', first_name: 'Mitch' });
    expect(displayNameOptions('Cher')).toEqual({ first_name: 'Cher' });
    expect(displayNameOptions('')).toEqual({});
    expect(displayNameOptions(null)).toEqual({});
    expect(defaultDisplayMode('Ana de Souza')).toBe('name_initial');
    expect(defaultDisplayMode('Cher')).toBe('first_name');
    expect(defaultDisplayMode(null)).toBe('anonymous');
  });
});

describe('draft persistence', () => {
  it('round-trips through sessionStorage until cleared', () => {
    expect(readDraft()).toBeNull();
    writeDraft(draft({ text: 'Half-written review text' }));
    expect(readDraft()).toMatchObject({ rating: 5, text: 'Half-written review text', consent: true });
    clearDraft();
    expect(readDraft()).toBeNull();
  });

  it('ignores a corrupt stored draft', () => {
    window.sessionStorage.setItem('mm.reviewDraft', '{not json');
    expect(readDraft()).toBeNull();
  });
});

describe('event payloads (design §7): no text, no names', () => {
  it('review_submitted carries buckets and choices only', () => {
    const secret = 'My private words about Mitch Wintrow and my wedding';
    const put = buildReviewPut(draft({ text: secret, role: 'Wedding videographer', rating: 2 }), {
      surface: 'studio_export',
      locale: 'en-US',
      tool: 'content-studio',
    });
    const props = submittedProps(put, true);
    expect(props).toEqual({
      surface: 'studio_export',
      rating: 2,
      has_text: true,
      consent_public: true,
      display_mode: 'name_initial',
      chars_bucket: '1-99',
      has_tool: true,
      is_edit: true,
    });
    const wire = JSON.stringify(props);
    expect(wire).not.toContain('private');
    expect(wire).not.toContain('Mitch');
    expect(wire).not.toContain('Wedding');
  });

  it('chars_bucket edges', () => {
    expect(charsBucket(0)).toBe('0');
    expect(charsBucket(1)).toBe('1-99');
    expect(charsBucket(99)).toBe('1-99');
    expect(charsBucket(100)).toBe('100-249');
    expect(charsBucket(249)).toBe('100-249');
    expect(charsBucket(250)).toBe('250+');
  });

  it('tier and prompt_number stay in the catalog vocabulary', () => {
    expect(reviewTierProp('anonymous')).toBe('free');
    expect(reviewTierProp('premium')).toBe('premium');
    expect(reviewTierProp('operator')).toBe('pro');
    expect(nextPromptNumber('u1')).toBe(1);
    expect(nextPromptNumber('u1')).toBe(2);
    expect(nextPromptNumber('u1')).toBe(3);
    expect(nextPromptNumber('u1')).toBe(3);
    expect(currentPromptNumber('u1')).toBe(3);
    expect(currentPromptNumber('someone-else')).toBe(1);
  });
});

describe('deep link gating (design §4.4.2)', () => {
  const base = { authLoading: false, signedIn: true, verified: true, me: me(), meLoading: false, meError: false };

  it('signed out asks for sign-in; unverified asks to verify', () => {
    expect(deepLinkState({ ...base, signedIn: false })).toBe('signin');
    expect(deepLinkState({ ...base, verified: false })).toBe('verify');
    expect(deepLinkState({ ...base, authLoading: true })).toBe('loading');
    expect(deepLinkState({ ...base, meLoading: true, me: undefined })).toBe('loading');
  });

  it('needs one completed job, but bypasses every other threshold', () => {
    const none = me({ qualification: { completed_jobs: 0, distinct_days: 0, account_age_hours: 1 } });
    expect(deepLinkState({ ...base, me: none })).toBe('needsJob');
    const one = me({
      prompt: { eligible: false, reason: 'not_qualified', next_eligible_at: null },
      qualification: { completed_jobs: 1, distinct_days: 1, account_age_hours: 1 },
    });
    expect(deepLinkState({ ...base, me: one })).toBe('compose');
  });

  it('routes off (404 -> null) or a failed read hide the surface', () => {
    expect(deepLinkState({ ...base, me: null })).toBe('hidden');
    expect(deepLinkState({ ...base, me: undefined, meError: true })).toBe('hidden');
  });
});

describe('errors, status and links', () => {
  it('maps API refusals to actionable messages', () => {
    expect(composerErrorKey(new ReviewApiError(0, 'network'))).toBe('network');
    expect(composerErrorKey(new ReviewApiError(403, 'review_requires_usage'))).toBe('usage');
    expect(composerErrorKey(new ReviewApiError(403, 'review_requires_verified_email'))).toBe('verify');
    expect(composerErrorKey(new ReviewApiError(429, 'http_429'))).toBe('rateLimited');
    expect(composerErrorKey(new ReviewApiError(401, 'sign_in_required'))).toBe('signIn');
    expect(composerErrorKey(new ReviewApiError(422, 'invalid_review', 'body'))).toBe('tooShort');
    expect(composerErrorKey(new Error('boom'))).toBe('failed');
  });

  it('status lines (design §4.3)', () => {
    expect(statusKey({ status: 'approved', featured: true })).toBe('featured');
    expect(statusKey({ status: 'approved', featured: false })).toBe('approved');
    expect(statusKey({ status: 'private', featured: false })).toBe('private');
  });

  it('the help link is the bug subject plus the tool slug', () => {
    expect(supportHref('compress-video')).toBe('/contact?subject=bug&tool=compress-video');
    expect(supportHref(null)).toBe('/contact?subject=bug');
  });
});
