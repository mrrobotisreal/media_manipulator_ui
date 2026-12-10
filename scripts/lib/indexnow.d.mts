// Types for scripts/lib/indexnow.mjs (imported by scripts/indexnow.test.ts).
export const KEY_RE: RegExp;
export const SITE_HOST: string;
export const SITE_ORIGIN: string;
export const DEFAULT_NEW_SITEMAP: string;
export const ENDPOINT: string;
export const MAX_URLS_PER_POST: number;
export function readKey(env: Record<string, string | undefined>): { key: string | null; reason: 'unset' | 'invalid' | null };
export function isTranslatorDeploy(env: Record<string, string | undefined>): boolean;
export function parseSitemap(xml: string): Map<string, string | null>;
export function diffSitemaps(oldXml: string, newXml: string): { added: string[]; changed: string[]; removed: string[] };
export function partitionByHost(urls: string[]): { kept: string[]; dropped: string[] };
export function buildPayloads(key: string, urls: string[], size?: number): { host: string; key: string; urlList: string[] }[];
export function describeStatus(status: number, retryAfter?: string | null): { ok: boolean; message: string };
