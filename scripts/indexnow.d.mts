// Types for scripts/indexnow.mjs (imported by scripts/indexnow.test.ts).
export function parseArgs(argv: string[]): { old: string | null; new: string; dryRun: boolean; error: string | null };
export function run(opts?: {
  argv?: string[];
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  out?: (s: string) => void;
  err?: (s: string) => void;
}): Promise<number>;
