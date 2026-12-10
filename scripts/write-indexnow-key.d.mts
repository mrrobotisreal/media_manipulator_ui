// Types for scripts/write-indexnow-key.mjs (imported by scripts/indexnow.test.ts).
export function writeIndexNowKey(opts?: {
  env?: Record<string, string | undefined>;
  publicDir?: string;
  log?: (s: string) => void;
}): { written: boolean; message: string };
