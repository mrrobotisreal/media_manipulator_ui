/**
 * MM176: `?auth=signin` / `?auth=signup` on any page opens the sign-in window for a signed-out
 * visitor. The `/login` family of redirects in `proxy.ts` lands on `/account?auth=signin`, and
 * any page can link to it. `AuthProvider` reads the parameter once on mount, acts on the first
 * identity answer, and removes it from the address bar either way, so a reload or a shared
 * copy of the URL does not reopen the window.
 */
export const AUTH_PARAM = 'auth';

/** The analytics `source` of a window opened this way (`auth_prompt_shown`, `auth_modal_opened`). */
export const AUTH_LINK_SOURCE = 'url';

export type AuthLinkIntent = 'signin' | 'signup';

/** The intent the URL asks for, or null (missing or any other value, which is left alone). */
export function readAuthParam(search: string): AuthLinkIntent | null {
  const value = new URLSearchParams(search).get(AUTH_PARAM);
  return value === 'signin' || value === 'signup' ? value : null;
}

/** The address-bar URL without `auth`: same path, other parameters and hash kept. */
export function withoutAuthParam(loc: { pathname: string; search: string; hash: string }): string {
  const params = new URLSearchParams(loc.search);
  params.delete(AUTH_PARAM);
  const query = params.toString();
  return `${loc.pathname}${query ? `?${query}` : ''}${loc.hash}`;
}
