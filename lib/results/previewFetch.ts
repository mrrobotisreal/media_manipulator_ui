import { authedFetch } from '@/lib/auth/authedFetch';
import { getBaseURL } from '@/lib/utils';

/**
 * The bytes of a result for VIEWING, from the owner's inline route `GET /result/:jobId`.
 *
 * NOT `/download/:jobId` and NOT `useDownloadFile`: a preview is not a download. The download
 * hook emits download_started / download_completed, and the API's /download handler emits
 * server_download_served, so fetching a preview through either counted every image, caption
 * or PDF the visitor merely LOOKED AT as a download (and a real click then counted again).
 * The inline route serves the same file to the same owner (identity headers: session id or
 * Bearer, checked exactly like /download) and emits nothing. Throws with `status` on a non-2xx
 * so callers can tell "gone" (404/410, retention passed) from a flaky network.
 */
export async function fetchResultPreview(jobId: string): Promise<Blob> {
  const res = await authedFetch(`${getBaseURL()}/result/${encodeURIComponent(jobId)}`);
  if (!res.ok) throw Object.assign(new Error(`Result fetch failed: ${res.statusText}`), { status: res.status });
  return res.blob();
}
