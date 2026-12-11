// Types for scripts/audit-seo.mjs (imported by scripts/audit-seo.test.ts).
export type CheckResult = { failures: string[]; warnings: string[] };
export type AuditResult = {
  scanned: number;
  indexable: number;
  indexableByLocale: Record<string, number>;
  notes: string[];
  blind: string | null;
  checks: Record<string, CheckResult>;
};
export const TITLE_MIN: number;
export const TITLE_MAX: number;
export const DESC_MIN: number;
export const DESC_MAX: number;
export const LENGTH_ENFORCED_LOCALES: string[];
export const SHINGLE: number;
export const BOILERPLATE_DF: number;
export const MIN_SPECIFIC_WORDS: number;
export const MAX_SIBLING_OVERLAP: number;
export const CHECKS: Array<[string, string]>;
export function decode(s: string): string;
export function textOf(html: string): string;
export function tokens(text: string): string[];
export function normalized(text: string): string;
export function sequences(toks: string[], n?: number): string[];
export function specificWordCount(toks: string[], isBoilerplate: (seq: string) => boolean, n?: number): number;
export function breadcrumbTrail(html: string): string[] | null;
export function routeOf(rel: string, prefixes: Set<string>): { locale: string | null; route: string; path: string };
export function runAudit(opts?: {
  root?: string;
  appDir?: string;
  locales?: Array<{ code: string; prefix: string; translated: boolean; reviewed: boolean }>;
}): Promise<AuditResult>;
export function formatReport(result: AuditResult, opts?: { all?: boolean }): { text: string; failures: number };
export function main(argv?: string[]): Promise<number>;
