/**
 * TEST FIXTURES, NOT REVIEWS. MM153: shapes for the unit tests and the local-only preview
 * route (`app/(localized)/[lang]/dev/reviews-marquee/page.dev.tsx`, a route under `next dev`
 * only; see `PAGE_EXTENSIONS` in next.config.ts).
 *
 * No production module may import this file: `reviews-fixtures-boundary.test.ts` fails the
 * suite if anything other than a `*.test.*` file or a `*.dev.tsx` preview does. The public
 * marquee shows only what GET /api/reviews/featured serves.
 */
import type { PublicReview } from '@/lib/reviews/featured';

type Seed = Omit<PublicReview, 'id' | 'created_at'> & { month: string };

const SEEDS: Seed[] = [
  { rating: 5, body: 'Compressed a 900 MB wedding film to something I could email, and it still looked like the original.', locale: 'en-us', tool: 'compress_video', display_name: 'Alex P.', role: 'Wedding videographer', tier: 'pro', month: '2026-11' },
  { rating: 5, body: 'Removed the background from forty product shots in one afternoon. Edges on hair came out clean.', locale: 'en-us', tool: 'ai_remove_background', display_name: 'Priya', role: null, tier: 'free', month: '2026-11' },
  { rating: 4, body: 'Endlich ein Tool, das Untertitel sauber übersetzt, ohne Wasserzeichen und ohne Abo-Falle.', locale: 'de-de', tool: 'caption_translator', display_name: 'Jonas K.', role: 'Dokumentarfilmer', tier: 'premium', month: '2026-10' },
  { rating: 5, body: 'I trim interview clips here every week. It is quick, there are no ads in the editor, and nothing gets watermarked.', locale: 'en-us', tool: 'trim_video', display_name: null, role: null, tier: 'free', month: '2026-11' },
  { rating: 5, body: 'أداة رائعة لتفريغ الفيديو إلى نص. وفّرت عليّ ساعات من الكتابة اليدوية كل أسبوع.', locale: 'ar-sa', tool: 'transcribe', display_name: 'سارة م.', role: 'صحفية', tier: 'premium', month: '2026-09' },
  { rating: 5, body: 'Darkroom handled a three-track podcast edit in the browser without stuttering once.', locale: 'en-us', tool: 'studio_export', display_name: 'Marcus T.', role: 'Podcast producer', tier: 'pro', month: '2026-10' },
  { rating: 4, body: 'The vocal isolator gave me a usable a cappella from an old demo recording. A few artefacts on the reverb tail, but far better than I expected from a free tool.', locale: 'en-us', tool: 'ai_isolate_vocals', display_name: 'Dee', role: 'Bedroom producer', tier: 'free', month: '2026-08' },
  { rating: 5, body: 'Stripped the GPS data from my photos before posting them. Simple, and it showed me exactly what was removed.', locale: 'en-us', tool: 'remove_exif_metadata', display_name: 'Hana S.', role: null, tier: 'free', month: '2026-11' },
  { rating: 5, body: 'Restored a scanned photo of my grandparents. The faces came back without looking painted.', locale: 'en-us', tool: 'image_restore', display_name: 'Tom R.', role: null, tier: 'premium', month: '2026-07' },
  { rating: 5, body: 'Я конвертирую здесь видео для клиентов каждый день. Быстро и без сюрпризов.', locale: 'ru-ru', tool: 'convert', display_name: 'Дмитрий', role: 'Монтажёр', tier: 'pro', month: '2026-11' },
  { rating: 5, body: 'Used it for the whole course: every lecture recording became a searchable transcript and a set of captions in under an hour, and the export kept my speaker names. I have tried four other services and this is the only one I kept.', locale: 'en-us', tool: 'transcribe', display_name: 'Elena V.', role: 'Lecturer', tier: 'pro', month: '2026-10' },
  { rating: 4, body: 'Good GIFs from screen recordings, small files. I wish the frame-rate slider remembered my last value.', locale: 'en-us', tool: null, display_name: 'Sam', role: 'Developer', tier: 'free', month: '2026-11' },
  { rating: 5, body: '録音の背景ノイズを消すのが本当に簡単でした。声がはっきり聞こえるようになりました。', locale: 'ja-jp', tool: 'ai_remove_background_noise', display_name: 'Yuki', role: null, tier: 'premium', month: '2026-09' },
  { rating: 5, body: 'Aperture is the first browser photo editor where the export matches the preview exactly.', locale: 'en-us', tool: 'photo_export', display_name: 'Nadia O.', role: 'Photographer', tier: 'premium', month: '2026-11' },
  { rating: 5, body: 'Turned a logo into an animated SVG for our site in Motion. The exported code was clean enough to ship.', locale: 'en-us', tool: 'vector_export', display_name: 'Chris L.', role: 'Front-end engineer', tier: 'pro', month: '2026-10' },
  { rating: 5, body: 'Made HLS renditions for a client portal without touching ffmpeg myself.', locale: 'en-us', tool: 'video_transcode', display_name: null, role: 'Streaming engineer', tier: 'pro', month: '2026-08' },
  { rating: 4, body: 'Scanned twenty receipts with my phone camera and got straight, readable PDFs back.', locale: 'en-us', tool: 'document_scan', display_name: 'Ravi', role: null, tier: 'free', month: '2026-11' },
  { rating: 5, body: 'Upscaled old game screenshots to 4K for a retrospective video; text stayed sharp.', locale: 'en-us', tool: 'ai_upscale', display_name: 'Ines G.', role: 'YouTuber', tier: 'premium', month: '2026-10' },
];

/** `count` fixture reviews (cycled past 18), ids `fixture-NN`. */
export function fixtureReviews(count: number): PublicReview[] {
  return Array.from({ length: count }, (_, i) => {
    const { month, ...seed } = SEEDS[i % SEEDS.length];
    return { ...seed, id: `fixture-${String(i + 1).padStart(2, '0')}`, created_at: `${month}-15T12:00:00Z` };
  });
}
