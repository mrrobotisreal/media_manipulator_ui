import { describe, expect, it } from 'vitest';
import { TargetTooSmallError, targetRefusal } from './useConvertFile';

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
