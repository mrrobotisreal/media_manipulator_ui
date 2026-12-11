import { join } from 'node:path';

/** `lib/photo/fixtures/shaping/<case>.json`: the expected `shaped` block per case (copied to the API). */
export const SHAPING_DIR = join(__dirname, '..', 'fixtures', 'shaping');
