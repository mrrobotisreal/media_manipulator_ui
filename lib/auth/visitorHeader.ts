import { canCapture } from '@/lib/analytics/consent-bridge';
import { getVisitorId } from '@/lib/analytics/identity';

/**
 * `X-MM-Visitor-ID`, ONLY with analytics consent (and never on a translator deployment, which
 * captures nothing). The visitor id is an analytics identifier, unlike the session id, which
 * the API needs for quota and job ownership; with it the API's server twins
 * (server_job_created/completed/failed, server_download_served, ...) join the visitor's client
 * events — without it they are dropped as unattributable. Never throws.
 */
export function visitorHeader(): Record<string, string> {
  try {
    if (process.env.NEXT_PUBLIC_DEPLOY_ROLE === 'translator') return {};
    return canCapture() ? { 'X-MM-Visitor-ID': getVisitorId() } : {};
  } catch {
    return {};
  }
}
