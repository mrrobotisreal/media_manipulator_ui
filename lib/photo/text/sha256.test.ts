// @vitest-environment node
import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import { sha256Bytes, sha256Hex } from './sha256';

const ref = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex');

describe('sha256 (shaped.key, font checks)', () => {
  it('matches node:crypto on strings, empty input and every padding boundary', () => {
    expect(sha256Hex('')).toBe(ref(''));
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('Ünïcödé · 文字 · نص')).toBe(ref('Ünïcödé · 文字 · نص'));
    for (const n of [1, 55, 56, 57, 63, 64, 65, 119, 120, 128, 1000]) {
      const b = randomBytes(n);
      expect(sha256Hex(new Uint8Array(b)), `${n} bytes`).toBe(ref(b));
    }
  });

  it('hashes bytes to 32 bytes', () => {
    expect(sha256Bytes(new Uint8Array([1, 2, 3])).length).toBe(32);
  });
});
