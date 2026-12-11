import { describe, expect, it } from 'vitest';
import { TargetTooSmallError, UpscaleTooLargeError, targetRefusal, upscaleRefusal } from './useConvertFile';

// MM185: the API's 422 `target_too_small` answer becomes an error that carries the smallest size,
// so the compressor can say "the smallest possible is about 11 MB" and offer "Use 11 MB".
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('targetRefusal', () => {
  it('a 422 target_too_small body becomes a TargetTooSmallError with the sizes', async () => {
    const err = await targetRefusal(json(422, { error: 'too small', reason: 'target_too_small', minimumBytes: 10_960_000, targetBytes: 5_000_000 }));
    expect(err).toBeInstanceOf(TargetTooSmallError);
    expect(err).toMatchObject({ reason: 'target_too_small', minimumBytes: 10_960_000, targetBytes: 5_000_000, status: 422, message: 'too small' });
  });

  it('anything else is not a refusal (other status, other reason, no size, not JSON)', async () => {
    expect(await targetRefusal(json(400, { reason: 'target_too_small', minimumBytes: 1 }))).toBeNull();
    expect(await targetRefusal(json(422, { reason: 'target_invalid', minimumBytes: 1 }))).toBeNull();
    expect(await targetRefusal(json(422, { reason: 'target_too_small' }))).toBeNull();
    expect(await targetRefusal(new Response('nope', { status: 422 }))).toBeNull();
  });

  it('leaves the body readable for the generic error path', async () => {
    const res = json(422, { reason: 'target_too_small', minimumBytes: 2 });
    await targetRefusal(res);
    expect(await res.json()).toMatchObject({ minimumBytes: 2 });
  });
});

// MM195: the API's 422 `upscale_too_large` answer carries the image's size, the limit and the
// largest size that fits, so the toast can say it in the visitor's language.
describe('upscaleRefusal', () => {
  const body = { error: 'At 4x ...', reason: 'upscale_too_large', width: 4000, height: 3000, scale: 4, maxPixels: 67108864, largestScale: 2 };

  it('a 422 upscale_too_large body becomes an UpscaleTooLargeError with the sizes', async () => {
    const err = await upscaleRefusal(json(422, body));
    expect(err).toBeInstanceOf(UpscaleTooLargeError);
    expect(err).toMatchObject({ reason: 'upscale_too_large', width: 4000, height: 3000, scale: 4, maxPixels: 67108864, largestScale: 2, status: 422, message: 'At 4x ...' });
  });

  it('none fits: largestScale 0', async () => {
    expect(await upscaleRefusal(json(422, { ...body, scale: 2, largestScale: 0 }))).toMatchObject({ largestScale: 0 });
  });

  it('anything else is not this refusal, and each reader leaves the other alone', async () => {
    expect(await upscaleRefusal(json(400, body))).toBeNull();
    expect(await upscaleRefusal(json(422, { reason: 'target_too_small', minimumBytes: 1 }))).toBeNull();
    expect(await targetRefusal(json(422, body))).toBeNull();
    expect(await upscaleRefusal(new Response('nope', { status: 422 }))).toBeNull();
  });
});
