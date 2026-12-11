import type { NextConfig } from "next";

// Origins allowed to frame the chromeless /embed/* routes (CreaTV's Darkroom).
// Override via EMBED_FRAME_ANCESTORS for staging/preview — accepts space- OR
// comma-separated origins (normalized to the space-delimited CSP syntax).
const EMBED_FRAME_ANCESTORS = (
  process.env.EMBED_FRAME_ANCESTORS ||
  "https://creatv.io https://www.creatv.io http://localhost:8080"
)
  .split(/[\s,]+/)
  .map((s) => s.trim())
  .filter(Boolean)
  .join(" ");

// MM52 translator deployments (design docs/design/TRANSLATOR_WORKBENCH.md §2.6,
// §2.7). Production never sets either variable. They are defined under `env`
// so `process.env.NEXT_PUBLIC_DEPLOY_ROLE` is inlined as a literal ('' when
// unset) in EVERY bundle: Next only inlines NEXT_PUBLIC_* vars that exist at
// build time, and an un-inlined reference would keep the guarded
// `lib/translator` require in the production client chunks. Both are read at
// BUILD time, so changing them on a Vercel branch needs a redeploy.
const DEPLOY_ROLE = process.env.NEXT_PUBLIC_DEPLOY_ROLE ?? '';
const TRANSLATOR_LOCALE = process.env.NEXT_PUBLIC_TRANSLATOR_LOCALE ?? '';
const IS_TRANSLATOR_DEPLOYMENT = DEPLOY_ROLE === 'translator';

// MM88: baseline security headers on every response.
//
//   nosniff                      no MIME sniffing of uploads/results served through Next.
//   strict-origin-when-cross-origin  full referrer same-origin, origin only cross-origin,
//                                nothing on an https -> http downgrade.
//   Permissions-Policy           camera + microphone for our own pages only (the voice
//                                recorder, Darkroom voiceover); geolocation for nobody.
//
// Not here, on purpose:
//   X-Frame-Options              never global: CreaTV frames /embed/*, and XFO cannot
//                                express "these origins". Framing is CSP's job (below).
//   Strict-Transport-Security    Vercel sends `max-age=63072000` on the production domain
//                                already (checked 2026-10-28); a second copy adds nothing.
export const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
];

// MM88: every route EXCEPT /embed/* may be framed only by our own origin (clickjacking).
// The negative lookahead keeps /embed and /embed/* out entirely, so the embed keeps its one
// CSP header (frame-ancestors for CreaTV) rather than relying on override order.
// `next.config.test.ts` checks the matching with Next's own path matcher.
export const NON_EMBED_SOURCE = '/:path((?!embed(?:/|$)).*)';

// MM172: the admin panel's heatmap preview frames a real page as `<path>?heatmap=1`
// (Pages → a page → Click heatmap). Only that request may be framed by the admin origin, and
// only on the non-embed HTML routes: the same source with a `has` on the query flag, and the
// plain rule `missing` it, so every path still gets exactly one frame-ancestors header.
// `next.config.test.ts` evaluates has/missing the way the router does.
// Under `next dev` only, any localhost port may frame it too (the admin's own dev server), the
// way the embed default admits a localhost CreaTV; a production build never lists localhost.
export const ADMIN_FRAME_ORIGIN = 'https://admin.media-manipulator.com';
const ADMIN_FRAME_ANCESTORS =
  process.env.NODE_ENV === 'development' ? `${ADMIN_FRAME_ORIGIN} http://localhost:*` : ADMIN_FRAME_ORIGIN;
const HEATMAP_QUERY = [{ type: 'query' as const, key: 'heatmap', value: '1' }];

// MM153: `page.dev.tsx` files are routes under `next dev` ONLY (the local previews that render
// test fixtures, e.g. the reviews marquee). `next build` runs with NODE_ENV=production and the
// default extensions, so those files are never compiled into a production build or deployed.
// `next.config.test.ts` pins this; the build check in the MM153 log greps `.next` for them.
export const DEV_ONLY_PAGE_EXTENSION = 'dev.tsx';
export const PAGE_EXTENSIONS =
  process.env.NODE_ENV === 'development' ? ['tsx', 'ts', 'jsx', 'js', DEV_ONLY_PAGE_EXTENSION] : ['tsx', 'ts', 'jsx', 'js'];

const nextConfig: NextConfig = {
  pageExtensions: PAGE_EXTENSIONS,
  env: {
    NEXT_PUBLIC_DEPLOY_ROLE: DEPLOY_ROLE,
    NEXT_PUBLIC_TRANSLATOR_LOCALE: TRANSLATOR_LOCALE,
  },
  async headers() {
    return [
      // Translator deployments must never be indexed. Vercel omits its own
      // preview X-Robots-Tag on branch-assigned custom domains (research §3),
      // so set it on every response. Absent from production builds.
      ...(IS_TRANSLATOR_DEPLOYMENT
        ? [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }]
        : []),
      { source: '/:path*', headers: SECURITY_HEADERS },
      {
        source: NON_EMBED_SOURCE,
        missing: HEATMAP_QUERY,
        headers: [{ key: 'Content-Security-Policy', value: "frame-ancestors 'self';" }],
      },
      {
        source: NON_EMBED_SOURCE,
        has: HEATMAP_QUERY,
        headers: [{ key: 'Content-Security-Policy', value: `frame-ancestors 'self' ${ADMIN_FRAME_ANCESTORS};` }],
      },
      {
        // Let CreaTV frame the embedded Content Studio editor. Scoped to
        // /embed/* only — the rest of the site keeps its default framing
        // policy (and no global X-Frame-Options is set, so nothing blocks it).
        source: "/embed/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${EMBED_FRAME_ANCESTORS};`,
          },
        ],
      },
      {
        // MM121: the JASSUB caption renderer (staged by scripts/gen-jassub-assets.mjs) lives in a
        // per-version folder, so its JS and ~2 MB WASM are immutable. Darkroom-only; nothing else
        // references it. No CSP change is needed: no route restricts script-src or worker-src
        // (next.config.test.ts guards that the Darkroom routes keep 'wasm-unsafe-eval' if one ever does).
        source: '/jassub/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // MM221: Aperture text fonts and the staged harfbuzzjs shaper. Fonts are content-addressed
        // (<sha256-16>.ttf, scripts/gen-photo-fonts.mjs) and the shaper sits in a per-version folder
        // (scripts/gen-photo-text-assets.mjs), so both are immutable.
        source: '/fonts/photo/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/harfbuzzjs/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        // The self-destroying cleanup worker (public/sw.js) must never be
        // served from a cache, so the browser's update check always re-fetches
        // it and replaces the stale Vite/Workbox worker left in returning
        // visitors' browsers. See public/sw.js for the full story.
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          // Allow the worker to claim the root scope (it registered at '/').
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
    ];
  },
};

export default nextConfig;
