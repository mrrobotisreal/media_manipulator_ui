// MM175: the comparison pages, `/alternatives/<slug>` (route:
// app/(localized)/[lang]/alternatives/[slug]/page.tsx, view: views/alternative.tsx).
//
// Mitch's explicit exception to the one-page-per-tool rule (2026-12-09): a few hand-written
// pages, each comparing one named service with the tool that replaces it. MM187 adds VEED,
// Kapwing, Clideo and FreeConvert to this list. Rules every entry follows:
//
// - `reviewed: false` until Mitch has read the page and signed it off in the ticket's
//   session log. While false the page is `noindex, follow`, carries no structured data, is
//   not in the sitemap and no indexable page links to it (the tool page's link appears only
//   once the flag is true). Indexing a page is this one flag plus `lastReviewed`.
// - English only: proxy.ts 308s `/<locale>/alternatives/...` to the English address.
// - Every outside fact cites a source in `sources`, read on the date given, and recorded with
//   the same address in the private docs repo (docs/growth/research/competitor-facts.md).
//   Nothing about another product is stated without one.
// - Our own limits and prices are live tokens (lib/alternatives/live.ts), filled from
//   GET /api/tiers at render time. Never a literal plan number or price.
// - No sentence is shared with another alternatives page or with a tool page
//   (content/alternatives.test.ts). Another product is named in plain text only: no logo, no
//   screenshot, and a line saying the two are not affiliated.
// - No ads, no embedded tool: one primary action that opens `toolSlug`'s page.

import type { Copy } from '@/lib/alternatives/live';

/** An outside source, as read on `read` (YYYY-MM-DD). */
export interface AlternativeSource {
  id: string;
  publisher: string;
  title: string;
  href: string;
  read: string;
}

/** A sentence or paragraph, optionally citing sources by id. */
export type Para = Copy | { text: Copy; cite: readonly string[] };

export interface AlternativeTimelineEvent {
  /** Display date, e.g. "1 Dec 2026, 09:00 CET". */
  when: string;
  /** Machine date for <time>, e.g. "2026-12-01T09:00+01:00" or "2021". */
  dateTime: string;
  text: Para;
}

export interface AlternativeTerm {
  term: string;
  body: Para;
}

export interface AlternativeComparisonRow {
  label: string;
  them: Para;
  us: Para;
}

export interface AlternativeStep {
  title: string;
  body: Para;
  /** The title is the link to the tool (at most one step). */
  linksToTool?: boolean;
}

export type AlternativeBlock =
  | { kind: 'timeline'; label: string; events: AlternativeTimelineEvent[] }
  | { kind: 'terms'; items: AlternativeTerm[] }
  | {
      kind: 'comparison';
      caption: string;
      columns: { them: string; us: string };
      rows: AlternativeComparisonRow[];
    }
  | { kind: 'steps'; steps: AlternativeStep[] };

export interface AlternativeSection {
  /** `data-section="alt-<id>"` and the heading's id. */
  id: string;
  heading: string;
  paragraphs?: Para[];
  block?: AlternativeBlock;
}

/** One line of the hero's status board: a service and where it stands. */
export interface AlternativeReadout {
  label: string;
  state: 'closed' | 'open';
  value: string;
  detail: Para;
}

export interface AlternativeFaq {
  question: string;
  answer: Para;
}

export interface AlternativePage {
  slug: string;
  /** The other product's name, in plain text. */
  competitor: string;
  /** False until Mitch has read the page (see the header comment). */
  reviewed: boolean;
  /** YYYY-MM-DD, set together with `reviewed: true`; the sitemap's lastModified. */
  lastReviewed?: string;
  /** YYYY-MM-DD the page was written. */
  written: string;
  /** The tool page the primary action opens (and that links back once reviewed). */
  toolSlug: string;
  metaTitle: string;
  metaDescription: string;
  kicker: string;
  h1: string;
  lede: Para;
  cta: { label: string; note: Copy };
  /** The heading of the closing band beside the second primary action. */
  closing: string;
  disclaimer: string;
  readout: AlternativeReadout[];
  sections: AlternativeSection[];
  faq: AlternativeFaq[];
  sources: AlternativeSource[];
  /** The link the English tool page shows once the page is reviewed. */
  toolLink: { label: string; description: string };
}

const READ = '2026-12-09';

// NOTE (growth spec 3.1 rule 6): "a GPU in a server we run ourselves" is true for this tool
// only while GPU burst is off for visitors (API `BURST_SCOPE`, default `operator`). If Mitch
// sets BURST_SCOPE=all (MM132), the two sentences that say so below must change.
const REMOVE_BG: AlternativePage = {
  slug: 'remove-bg',
  competitor: 'remove.bg',
  reviewed: false,
  written: READ,
  toolSlug: 'remove-background-from-image',
  metaTitle: 'remove.bg Alternative After the Shutdown | Media Manipulator',
  metaDescription:
    'remove.bg closed on 1 December 2026. Our background remover turns a JPG, PNG or WebP photo into a transparent PNG, with no account and no watermark.',
  kicker: 'remove.bg alternative',
  h1: 'A remove.bg alternative for transparent PNG cutouts',
  lede: {
    text: {
      live: 'remove.bg closed its website on 1 December 2026 and now sends visitors to Canva. If all you need is the background gone from a photo, our background remover does that job in the browser: upload a {tool.inputFormats} file and download a transparent PNG, with no account and no watermark.',
      fallback:
        'remove.bg closed its website on 1 December 2026 and now sends visitors to Canva. If all you need is the background gone from a photo, our background remover does that job in the browser: upload a photo and download a transparent PNG, with no account and no watermark.',
    },
    cite: ['faq', 'live'],
  },
  cta: {
    label: 'Open the background remover',
    note: {
      live: '{anonymous.opsPerDay} cutouts a day without signing in',
      fallback: 'A free daily allowance without signing in',
    },
  },
  closing: 'One photo in, a transparent PNG out.',
  disclaimer:
    'Media Manipulator is not affiliated with remove.bg, Kaleido or Canva; their names appear here only to say which service this page compares against.',
  readout: [
    {
      label: 'remove.bg',
      state: 'closed',
      value: 'Closed 1 Dec 2026',
      detail: { text: 'Its address forwards to Canva, checked on 9 December 2026.', cite: ['live'] },
    },
    {
      label: 'Background remover here',
      state: 'open',
      value: 'Open',
      detail: {
        live: 'Guests get {anonymous.opsPerDay} a day, files up to {anonymous.maxFileBytes}.',
        fallback: 'A daily allowance for guests, no account needed.',
      },
    },
  ],
  sections: [
    {
      id: 'what-happened',
      heading: 'What happened to remove.bg, and when',
      paragraphs: [
        {
          text: 'remove.bg was built by Kaleido, a Vienna start-up founded in 2018, and became part of Canva in 2021.',
          cite: ['tt', 'faq'],
        },
        {
          text: 'Its own FAQ announced that the standalone website would stop at 9:00 CET on 1 December 2026. Background removal moved into the Canva editor and the developer API moved to Leonardo.Ai, another Canva company. Enterprise API contracts kept running, while the self-service API stopped taking requests that same day.',
          cite: ['faq'],
        },
        {
          text: 'The closure also ended the Photoshop plugin and the other integrations, and it wiped out balances: pay-as-you-go credits that had not been spent expired on the closing date, and annual subscribers were promised a pro-rata refund for the unused part of their year.',
          cite: ['faq'],
        },
        {
          text: 'Trending Topics, a Vienna tech news site, reported on the day that the address was already forwarding to Canva. When we checked on 9 December 2026, it still did.',
          cite: ['tt', 'live'],
        },
      ],
      block: {
        kind: 'timeline',
        label: 'Timeline',
        events: [
          { when: '2018', dateTime: '2018', text: { text: 'Kaleido is founded in Vienna and goes on to build remove.bg.', cite: ['tt'] } },
          { when: '2021', dateTime: '2021', text: { text: 'Canva takes over Kaleido, and remove.bg with it.', cite: ['tt', 'faq'] } },
          {
            when: '1 Nov 2026',
            dateTime: '2026-11-01',
            text: { text: 'From this date, the final renewal of a monthly plan costs nothing.', cite: ['faq'] },
          },
          {
            when: '1 Dec 2026, 09:00 CET',
            dateTime: '2026-12-01T09:00+01:00',
            text: { text: 'Website and accounts go offline, the self-service API stops and unspent credits expire.', cite: ['faq'] },
          },
          {
            when: '9 Dec 2026',
            dateTime: '2026-12-09',
            text: { text: 'The remove.bg address still forwards visitors to Canva.', cite: ['live'] },
          },
        ],
      },
    },
    {
      id: 'checklist',
      heading: 'What to check before you choose a replacement',
      paragraphs: [
        'remove.bg did one job well and asked for nothing up front. A replacement can look identical on its home page and still differ in the details that decided whether remove.bg worked for you, so test these with a real photo.',
      ],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Size of the free result',
            body: {
              text: "remove.bg's free website download was a preview of at most 0.25 megapixels, roughly 625 × 400 pixels, and full resolution cost credits or a plan. Download one cutout from any candidate and look at its pixel dimensions before you rely on it.",
              cite: ['help-free', 'help-size'],
            },
          },
          {
            term: 'A mark on the image',
            body: 'Some services stamp their free files. Zoom into the corners of the first result you download, where a logo usually hides.',
          },
          {
            term: 'Whether you must sign up',
            body: 'An account is a fair trade for a service you use every day, but it should be your choice rather than a wall in front of the first image.',
          },
          {
            term: 'The format you get back',
            body: 'Transparency only survives in a format with an alpha channel, such as PNG. A JPG download shows a white or black backdrop where the background used to be.',
          },
          {
            term: 'Where the photo goes, and for how long',
            body: {
              text: 'remove.bg said it deleted uploads and results about an hour after upload at the latest. Expect an equally plain statement from whatever replaces it.',
              cite: ['help-safe'],
            },
          },
          {
            term: 'Batch work and automation',
            body: {
              text: 'If you used the desktop app or the API, a single-image web tool will not stand in for them. remove.bg itself sent those users to Canva for bulk removal and to Leonardo.Ai for the API.',
              cite: ['help-use', 'faq'],
            },
          },
        ],
      },
    },
    {
      id: 'compare',
      heading: 'remove.bg as it was, next to our background remover',
      paragraphs: [
        "The left column is remove.bg as its own Help Center described it before the closure, and every entry links to its source. The right column is our tool today: its limits are read from our plan settings whenever this page is rebuilt, so they match what the uploader enforces.",
      ],
      block: {
        kind: 'comparison',
        caption: 'remove.bg before 1 December 2026, and the Media Manipulator background remover',
        columns: { them: 'remove.bg, as it was', us: 'Media Manipulator' },
        rows: [
          {
            label: 'Files you can upload',
            them: { text: 'JPG, PNG or WebP, up to 22 MB', cite: ['help-formats'] },
            us: {
              live: '{tool.inputFormats}, up to {anonymous.maxFileBytes} as a guest or {free.maxFileBytes} with a free account',
              fallback: 'JPG, PNG or WebP, within the file-size cap of your plan',
            },
          },
          {
            label: 'What the free download is',
            them: { text: 'A preview of up to 0.25 megapixels, on the website, for personal use', cite: ['help-free', 'help-size'] },
            us: 'The full cutout, at the pixel size of the photo you uploaded',
          },
          {
            label: 'Full resolution',
            them: { text: 'Up to 50 megapixels, paid for with credits or a subscription', cite: ['help-size', 'help-free'] },
            us: 'No extra charge, since every job returns the full size',
          },
          {
            label: 'Use without paying',
            them: {
              text: 'Low-resolution images on the website, plus 50 free previews a month in the desktop app or the API',
              cite: ['help-free'],
            },
            us: {
              live: '{anonymous.opsPerDay} images a day as a guest, {free.opsPerDay} with a free account',
              fallback: 'A daily allowance as a guest, larger with a free account',
            },
          },
          {
            label: 'Fixing the edges by hand',
            them: { text: 'An editor to erase or restore areas and drop in a new background', cite: ['help-use'] },
            us: 'Coming soon: a brush to restore or erase edges on the cutout. Until then, rerun the job with another segmentation model',
          },
          {
            label: 'Many images at once',
            them: { text: 'A desktop app for Windows, Mac and Linux', cite: ['help-use'] },
            us: 'One photo per job',
          },
          {
            label: 'Developer API',
            them: { text: 'Self-service until 1 December 2026; enterprise contracts continue', cite: ['faq'] },
            us: 'None',
          },
          {
            label: 'How long files are kept',
            them: { text: 'Deleted about an hour after upload at the latest, API images right after processing', cite: ['help-safe'] },
            us: {
              live: '{anonymous.resultRetentionHours} for guests; signed in, you choose how long',
              fallback: 'A fixed window for guests; signed in, you choose how long',
            },
          },
          {
            label: 'Training on your images',
            them: { text: 'Only images you chose to contribute', cite: ['help-train'] },
            us: 'Your photos train nothing',
          },
          {
            label: 'Status today',
            them: { text: 'Closed; the address forwards to Canva', cite: ['faq', 'live'] },
            us: 'Running, on a GPU in a server we operate',
          },
        ],
      },
    },
    {
      id: 'steps',
      heading: 'Remove a background here in three steps',
      block: {
        kind: 'steps',
        steps: [
          {
            title: 'Open the background remover',
            linksToTool: true,
            body: {
              live: 'Drop in a {tool.inputFormats} photo of up to {anonymous.maxFileBytes}. Nobody asks you to sign in first.',
              fallback: 'Drop in a JPG, PNG or WebP photo. Nobody asks you to sign in first.',
            },
          },
          {
            title: 'Pick a model, then press Convert File',
            body: 'BiRefNet General comes preselected and suits products and most scenes. For a person, the portrait model tends to trace hair more closely.',
          },
          {
            title: 'Save the PNG',
            body: 'Everything except the subject is see-through, and the image keeps the width and height of your original.',
          },
        ],
      },
    },
    {
      id: 'limits',
      heading: 'What this tool does not do',
      paragraphs: ['It is a single-purpose tool, and its edges are better learned here than after an upload.'],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Formats other than PNG',
            body: 'The result is always a PNG, because JPG cannot hold transparency. For a white background, set the PNG on a white layer in any editor and export from there.',
          },
          {
            term: 'Batches',
            body: 'Each job takes a single photo, so a folder of product shots means one upload per image.',
          },
          {
            term: 'An API',
            body: 'There is no public developer API with keys, so a script that called remove.bg cannot simply switch its address to ours.',
          },
          {
            term: 'Touch-ups by hand (coming soon)',
            body: 'A brush to paint back a lost strand of hair or erase a leftover patch is under construction. Until it arrives, running the job again with a different model is the fix on offer.',
          },
          {
            term: 'New backgrounds, shadows or resizing',
            body: 'The job removes the background and nothing else. Colour fills, drop shadows and new canvas sizes happen afterwards, in an editor of your choosing.',
          },
        ],
      },
    },
  ],
  faq: [
    {
      question: 'Is remove.bg really gone?',
      answer: {
        text: "Its standalone website closed at 9:00 CET on 1 December 2026, as remove.bg's FAQ had announced, and on 9 December 2026 the address still forwarded to Canva's background remover. The same FAQ said that removal technology now lives inside the Canva editor.",
        cite: ['faq', 'live'],
      },
    },
    {
      question: 'Can I get my remove.bg credits or files back?',
      answer: {
        text: 'We cannot help with that, as we have no connection to remove.bg. Its FAQ said unspent pay-as-you-go credits expired on the closing date, accounts and invoices became unreachable at 9:00 CET that day, and annual subscribers would receive a pro-rata refund to the original payment method without having to ask.',
        cite: ['faq'],
      },
    },
    {
      question: 'How much does this background remover cost?',
      answer: {
        live: 'Nothing within the daily allowance: {anonymous.opsPerDay} cutouts a day without an account and {free.opsPerDay} with a free one. Premium, at {price.premium.monthly} a month, raises that to {premium.opsPerDay} a day.',
        fallback:
          'Nothing within the daily allowance, which grows when you create a free account. Our pricing page lists the current numbers for every plan.',
      },
    },
    {
      question: 'Do I need to create an account?',
      answer: 'You can upload as a guest. An account adds more cutouts per day and lets you decide how long finished files stay on our server.',
    },
    {
      question: 'Will the PNG carry a watermark?',
      answer: 'The image comes back exactly as the model cut it, with nothing stamped on it, whichever plan you are on.',
    },
    {
      question: 'Where is my photo processed?',
      answer: {
        live: 'On a graphics card in a server we run ourselves; the cutout does not involve any outside AI company. Without an account, the upload and its result are deleted after {anonymous.resultRetentionHours}.',
        fallback:
          'On a graphics card in a server we run ourselves; the cutout does not involve any outside AI company. Without an account, the upload and its result are deleted after a fixed window.',
      },
    },
    {
      question: 'Is there an API or a desktop app like remove.bg had?',
      answer: {
        text: "Neither exists here. For scripted or bulk work, remove.bg's own FAQ pointed former customers to the Leonardo.Ai API and to bulk background removal in Canva.",
        cite: ['faq'],
      },
    },
  ],
  sources: [
    {
      id: 'faq',
      publisher: 'remove.bg',
      title: 'remove.bg is moving to Canva (FAQ, archived copy of 30 November 2026)',
      href: 'https://web.archive.org/web/20261130182714/https://www.remove.bg/faq',
      read: READ,
    },
    {
      id: 'live',
      publisher: 'remove.bg',
      title: 'www.remove.bg, checked by us: a permanent redirect to Canva’s background remover',
      href: 'https://www.remove.bg/',
      read: READ,
    },
    {
      id: 'tt',
      publisher: 'Trending Topics',
      title: 'Remove.bg, One of Austria’s Most Successful Start-ups, Is Gone (1 December 2026)',
      href: 'https://www.trendingtopics.eu/remove-bg-shut-down-canva/',
      read: READ,
    },
    {
      id: 'help-formats',
      publisher: 'remove.bg Help Center',
      title: 'What image formats are supported? (archived copy of 10 June 2026)',
      href: 'https://web.archive.org/web/20260610212503/https://www.remove.bg/help/a/what-image-formats-are-supported',
      read: READ,
    },
    {
      id: 'help-size',
      publisher: 'remove.bg Help Center',
      title: 'What is the maximum image resolution / file size? (archived copy of 18 November 2026)',
      href: 'https://web.archive.org/web/20261118204317/https://www.remove.bg/help/a/what-is-the-maximum-image-resolution-file-size',
      read: READ,
    },
    {
      id: 'help-free',
      publisher: 'remove.bg Help Center',
      title: 'Is remove.bg free? (archived copy of 30 November 2026)',
      href: 'https://web.archive.org/web/20261130182703/https://www.remove.bg/help/a/is-remove-bg-free-',
      read: READ,
    },
    {
      id: 'help-use',
      publisher: 'remove.bg Help Center',
      title: 'How can I use remove.bg? (archived copy of 10 August 2026)',
      href: 'https://web.archive.org/web/20260810200748/https://www.remove.bg/help/a/how-can-i-use-remove-bg',
      read: READ,
    },
    {
      id: 'help-safe',
      publisher: 'remove.bg Help Center',
      title: 'Is remove.bg safe? (archived copy of 30 November 2026)',
      href: 'https://web.archive.org/web/20261130184051/https://www.remove.bg/help/a/are-my-images-safe',
      read: READ,
    },
    {
      id: 'help-train',
      publisher: 'remove.bg Help Center',
      title: 'Do you use my images to train the AI? (archived copy of 18 November 2026)',
      href: 'https://web.archive.org/web/20261118204317/https://www.remove.bg/help/a/do-you-use-my-images-to-train-the-ai',
      read: READ,
    },
  ],
  toolLink: {
    label: 'Coming from remove.bg?',
    description: 'What changed when it closed, and how this tool compares with it.',
  },
};

/** Every comparison page. One entry per address; no index page (ticket MM175 decision 2). */
export const ALTERNATIVE_PAGES: AlternativePage[] = [REMOVE_BG];

export const ALTERNATIVES_PREFIX = '/alternatives/';

export function alternativePath(slug: string): string {
  return `${ALTERNATIVES_PREFIX}${slug}`;
}

export function getAlternativePage(slug: string): AlternativePage | undefined {
  return ALTERNATIVE_PAGES.find((p) => p.slug === slug);
}

/** The reviewed pages: the only ones indexable, listed in the sitemap and linked from a tool page. */
export function reviewedAlternativePages(): AlternativePage[] {
  return ALTERNATIVE_PAGES.filter((p) => p.reviewed);
}

/** The reviewed comparison pages a tool page links to (English tool pages only). */
export function alternativesForTool(toolSlug: string): AlternativePage[] {
  return reviewedAlternativePages().filter((p) => p.toolSlug === toolSlug);
}

/** Sitemap rows for the reviewed pages: English only, dated by `lastReviewed`. */
export function alternativeSitemapPages(): Array<{ path: string; lastModified: string }> {
  return reviewedAlternativePages().map((p) => ({ path: alternativePath(p.slug), lastModified: p.lastReviewed ?? p.written }));
}

/** The text of a Para (its copy, without the citations). */
export function paraCopy(para: Para): Copy {
  return typeof para === 'object' && para !== null && 'cite' in para ? para.text : para;
}

/** The source ids a Para cites. */
export function paraCites(para: Para): readonly string[] {
  return typeof para === 'object' && para !== null && 'cite' in para ? para.cite : [];
}

/** Every Para of a page, in reading order (hero, sections, FAQ answers). */
export function pageParas(page: AlternativePage): Para[] {
  const out: Para[] = [page.lede, page.cta.note, ...page.readout.map((r) => r.detail)];
  for (const section of page.sections) {
    out.push(...(section.paragraphs ?? []));
    const block = section.block;
    if (!block) continue;
    if (block.kind === 'timeline') out.push(...block.events.map((e) => e.text));
    if (block.kind === 'terms') out.push(...block.items.map((i) => i.body));
    if (block.kind === 'comparison') out.push(...block.rows.flatMap((r) => [r.them, r.us]));
    if (block.kind === 'steps') out.push(...block.steps.map((s) => s.body));
  }
  out.push(...page.faq.map((f) => f.answer));
  return out;
}

/** Every plain-text label of a page that is not a Para: headings, terms, questions, cells. */
export function pageLabels(page: AlternativePage): string[] {
  const out = [page.h1, page.kicker, page.cta.label, page.closing, page.disclaimer, ...page.readout.flatMap((r) => [r.label, r.value])];
  for (const section of page.sections) {
    out.push(section.heading);
    const block = section.block;
    if (!block) continue;
    if (block.kind === 'timeline') out.push(block.label);
    if (block.kind === 'terms') out.push(...block.items.map((i) => i.term));
    if (block.kind === 'comparison') out.push(block.caption, block.columns.them, block.columns.us, ...block.rows.map((r) => r.label));
    if (block.kind === 'steps') out.push(...block.steps.map((s) => s.title));
  }
  out.push(...page.faq.map((f) => f.question));
  return out;
}
