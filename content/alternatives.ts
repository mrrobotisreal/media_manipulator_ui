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

/** MM187: one tool the page talks about, linked by its slug (ticket decision 7: link, never embed). */
export interface AlternativeToolLink {
  toolSlug: string;
  /** The link text: the tool's name as a reader would say it. */
  label: string;
  /** Which job of the other product this tool takes over. */
  body: Para;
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
  | { kind: 'steps'; steps: AlternativeStep[] }
  | { kind: 'tools'; items: AlternativeToolLink[] };

export interface AlternativeSection {
  /** `data-section="alt-<id>"` and the heading's id. */
  id: string;
  heading: string;
  paragraphs?: Para[];
  block?: AlternativeBlock;
}

/**
 * One line of the hero's status board: a service and where it stands. `closed` switches its lamp
 * off (a service that shut down), `limited` lights it amber (open, with a restriction the page is
 * about), `open` is ours.
 */
export interface AlternativeReadout {
  label: string;
  state: 'closed' | 'limited' | 'open';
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
  reviewed: true,
  lastReviewed: '2026-12-10',
  written: READ,
  toolSlug: 'remove-background-from-image',
  metaTitle: 'remove.bg Alternative After the Shutdown | Media Manipulator',
  metaDescription:
    'remove.bg closed on 1 December 2026. Our background remover turns a photo into a transparent PNG or WebP, or a JPG on white, with no account or watermark.',
  kicker: 'remove.bg alternative',
  h1: 'A remove.bg alternative for transparent cutouts',
  lede: {
    text: {
      live: 'remove.bg closed its website on 1 December 2026 and now sends visitors to Canva. If all you need is the background gone from a photo, our background remover does that job in the browser: upload a {tool.inputFormats} file and download a transparent PNG or WebP, or a JPG on white or black, with no account and no watermark.',
      fallback:
        'remove.bg closed its website on 1 December 2026 and now sends visitors to Canva. If all you need is the background gone from a photo, our background remover does that job in the browser: upload a photo and download a transparent PNG or WebP, or a JPG on white or black, with no account and no watermark.',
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
  closing: 'One photo in, a clean cutout out.',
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
            body: 'Transparency only survives in a format with an alpha channel, such as PNG or WebP. A JPG has none, so a good tool lets you choose the colour that fills the gap instead of picking one for you. Ours offers all three: PNG, WebP, and JPG on white or black.',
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
            title: 'Pick a format and save',
            body: 'PNG and WebP keep everything except the subject see-through; JPG puts the subject on the white or black you choose. The image keeps the width and height of your original.',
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
            term: 'Formats beyond PNG, WebP and JPG',
            body: 'Those three are the choice: PNG or WebP with the background transparent, or JPG with it filled in white or black. AVIF, GIF or a PSD with layers is a second step in another converter or editor.',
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
            body: 'Beyond a white or black fill for JPG, the job removes the background and nothing else. Other colours, drop shadows and new canvas sizes happen afterwards, in an editor of your choosing.',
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
      question: 'Will the cutout carry a watermark?',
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

// MM187: VEED, compared with Darkroom plus the single-step video tools. Facts read on
// 2026-12-09 (docs/growth/research/competitor-facts.md, "VEED"). VEED's yearly price moved
// between visits that day (a price test, apparently), so only its monthly prices are stated.
// VEED's own pages disagree about the free-plan watermark (the editor's chart and help centre
// say yes, the VEED AI launch pages say no for VEED AI); the page reports both, sourced.
const VEED: AlternativePage = {
  slug: 'veed',
  competitor: 'VEED',
  reviewed: true,
  lastReviewed: '2026-12-10',
  written: READ,
  toolSlug: 'content-studio',
  metaTitle: 'VEED Alternative With No Watermark | Media Manipulator',
  metaDescription:
    "VEED's free plan exports 720p with its logo on the video. Darkroom, our browser timeline editor, needs no account and marks nothing. Where each one wins.",
  kicker: 'VEED alternative',
  h1: 'A VEED alternative for editing without the watermark',
  lede: {
    text: "VEED's free plan exports at 720p, stops at ten minutes and, by its own pricing chart and help centre, puts the VEED logo on the video. Darkroom, our multi-track editor, runs in the browser with no account, and nothing is printed on the picture of any export it renders.",
    cite: ['pricing', 'help-export'],
  },
  cta: {
    label: 'Open Darkroom',
    note: {
      live: '{anonymous.exportsPerDay} exports a day as a guest, no sign-in',
      fallback: 'A daily export allowance for guests, no sign-in',
    },
  },
  closing: 'Cut it, mix it, export it, keep the corners clean.',
  disclaimer:
    'Media Manipulator is not affiliated with VEED; the name appears here only so a reader knows which product this page measures against.',
  readout: [
    {
      label: 'VEED, free plan',
      state: 'limited',
      value: '720p, watermarked',
      detail: { text: 'Its help centre says free exports carry a VEED.IO mark that moves around the frame.', cite: ['help-watermark', 'help-export'] },
    },
    {
      label: 'Darkroom, as a guest',
      state: 'open',
      value: 'No watermark',
      detail: {
        live: 'Up to {anonymous.maxOutputHeight} lines, {anonymous.exportsPerDay} exports a day, no account.',
        fallback: 'A daily export allowance, no account and no mark on the video.',
      },
    },
  ],
  sections: [
    {
      id: 'veed-free',
      heading: "What VEED's free plan gives you, in its own words",
      paragraphs: [
        {
          text: 'VEED sells three plans above Free: Creator at $25 and Pro at $45 a month per user when billed monthly, and Enterprise at a custom price. Seats multiply the bill, because every editor in a workspace is charged. The yearly rate is lower, but on the day we looked it changed from one visit to the next, so this page quotes only the monthly one.',
          cite: ['pricing'],
        },
        {
          text: 'The free plan is generous about some things and strict about others. Its upload limit is 1 GB and its storage 2 GB; exports stop at ten minutes and at 720p; automatic subtitles run to ten minutes a month; stock media is limited and the template library is closed.',
          cite: ['pricing', 'help-export'],
        },
        {
          text: "The watermark is the part people ask about. VEED's help centre says every project exported while logged out or on a free account carries a VEED.IO mark that cannot be moved or edited, and that upgrading later does not clean an old file: the project has to be exported again.",
          cite: ['help-watermark', 'help-export'],
        },
        {
          text: "On 19 November 2026 VEED launched VEED AI, an editing agent you steer with written prompts, and its launch pages say videos exported from VEED AI on the free plan carry no watermark. The pricing chart, read on the same day, still lists watermark-free exports as a paid feature. VEED's own pages do not reconcile the two, so make one test export before you count on either.",
          cite: ['ai-launch', 'ai-guide', 'pricing'],
        },
      ],
    },
    {
      id: 'compare',
      heading: 'VEED free next to Darkroom without an account',
      paragraphs: [
        "VEED's column is its own pricing chart and help centre on the day this page was written; each line links to where it came from. Our column is read from the plan settings the export server enforces, at the time the page was built, so the two never disagree.",
      ],
      block: {
        kind: 'comparison',
        caption: "VEED's free plan and Darkroom used as a guest",
        columns: { them: 'VEED, free plan', us: 'Darkroom, no account' },
        rows: [
          {
            label: 'Account',
            them: { text: 'Exports are possible logged out, with the watermark; the free plan itself is an account', cite: ['help-watermark'] },
            us: 'Not needed; a guest gets one project tied to the browser session',
          },
          {
            label: 'Mark on the video',
            them: { text: 'A VEED.IO watermark, per the pricing chart and help centre; none on VEED AI exports, per its launch pages', cite: ['pricing', 'help-watermark', 'ai-launch'] },
            us: 'None on any plan',
          },
          {
            label: 'Highest export resolution',
            them: { text: '720p', cite: ['pricing', 'help-export'] },
            us: {
              live: '{anonymous.maxOutputHeight} lines; {free.maxOutputHeight} with a free account',
              fallback: 'Full HD as a guest, higher with a free account',
            },
          },
          {
            label: 'Length of one export',
            them: { text: '10 minutes', cite: ['pricing'] },
            us: 'No per-plan limit on the length of a Darkroom export',
          },
          {
            label: 'How many exports',
            them: { text: 'No daily cap listed on the pricing chart', cite: ['pricing'] },
            us: {
              live: '{anonymous.exportsPerDay} a day as a guest, {free.exportsPerDay} with a free account',
              fallback: 'A daily allowance, larger with a free account',
            },
          },
          {
            label: 'Storage, and for how long',
            them: { text: '2 GB in all, with uploads of up to 1 GB each', cite: ['pricing'] },
            us: {
              live: 'Media stays for {anonymous.resultRetentionHours} as a guest; signed in, you choose how long',
              fallback: 'Media stays for a set window as a guest; signed in, you choose how long',
            },
          },
          {
            label: 'Automatic subtitles',
            them: { text: '10 minutes a month; the subtitle download is a paid feature', cite: ['pricing'] },
            us: {
              live: 'Whisper captions count as AI jobs, {anonymous.aiOpsPerDay} a day as a guest, and export burned in or as SRT or VTT',
              fallback: 'Whisper captions draw on the daily AI allowance and export burned in or as SRT or VTT',
            },
          },
          {
            label: 'Price of the first paid step',
            them: { text: 'Creator, $25 a month per user, billed monthly', cite: ['pricing'] },
            us: {
              live: 'Premium, {price.premium.monthly} a month for one account',
              fallback: 'Premium, one monthly price for one account (see Pricing)',
            },
          },
        ],
      },
    },
    {
      id: 'where-veed-wins',
      heading: 'Where VEED is better',
      paragraphs: [
        'A comparison that only lists our strengths is an advert. These are the jobs where VEED does more, and if one of them is your job, VEED is the better tool for it.',
      ],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Templates and stock',
            body: {
              text: 'Paid VEED plans open a template library and a full stock audio and video catalogue, and Pro adds custom templates. Darkroom has neither: you bring every clip, picture and sound yourself.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Recording in the browser',
            body: {
              text: 'Every VEED plan, the free one included, has a screen and camera recorder. Darkroom only records voiceover from a microphone.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Editing by prompt or by script',
            body: {
              text: 'VEED AI edits from a written prompt, and VEED lets you cut a video by editing its transcript. Darkroom is a timeline you work by hand; there is no prompt editor and no text-based cutting.',
              cite: ['ai-guide', 'pricing'],
            },
          },
          {
            term: 'Teams and brand kits',
            body: {
              text: 'VEED plans seat up to three editors, Enterprise adds reviewers, and paid plans keep brand kits. Darkroom projects belong to one account and cannot be shared for editing.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Generative media and a developer API',
            body: {
              text: 'VEED generates avatars, voices, dubbing and images on credits, and sells a pay-as-you-go API with keys for lip sync, background removal and subtitles. We offer no public API, and Darkroom does not generate footage.',
              cite: ['pricing', 'api'],
            },
          },
          {
            term: 'Phone apps',
            body: {
              text: 'VEED has Android and iOS apps beside its web editor, although its chart lists the iOS app for paid plans only. Darkroom is a browser editor made for a laptop-sized screen.',
              cite: ['help-export', 'pricing'],
            },
          },
        ],
      },
    },
    {
      id: 'where-darkroom-fits',
      heading: 'Where Darkroom is the better fit',
      paragraphs: [
        'Darkroom suits a person who has the footage already and wants a real timeline without paying to remove a logo. It has stacked tracks, razor, ripple, slip and slide edits, keyframes, a mixer with EQ and compression, LUTs and chroma key, and its exports are rendered on our GPU server, so a thin laptop finishes a long edit.',
        {
          live: 'A free account raises the ceiling to {free.exportsPerDay} exports a day at {free.maxOutputHeight} lines and keeps {free.studioProjects} saved projects. Premium, at {price.premium.monthly} a month, renders up to {premium.maxOutputHeight} lines; it is priced per account, not per seat.',
          fallback:
            'A free account raises the daily exports, the output height and the number of saved projects; Premium renders at the highest resolution we offer and is priced per account, not per seat. The pricing page lists the current numbers.',
        },
      ],
    },
    {
      id: 'tools',
      heading: 'Single jobs that do not need an editor',
      paragraphs: [
        'Plenty of people open VEED for one small task. Each of these is a single upload here, with no project to set up:',
      ],
      block: {
        kind: 'tools',
        items: [
          {
            toolSlug: 'transcribe-video',
            label: 'Transcribe a video',
            body: 'Spoken words out as SRT, VTT, plain text or timed JSON, from Whisper on our server.',
          },
          {
            toolSlug: 'compress-video',
            label: 'Compress a video',
            body: 'A smaller MP4 or WebM for email or a chat app, with the quality chosen by you.',
          },
          {
            toolSlug: 'video-trimmer',
            label: 'Trim a video',
            body: 'Keep the part you want; when the cut allows it, the stream is copied rather than re-encoded.',
          },
          {
            toolSlug: 'convert-video-to-animated-gif',
            label: 'Make a GIF from a clip',
            body: 'A short looping GIF from an MP4, WebM, MOV or MKV clip.',
          },
        ],
      },
    },
    {
      id: 'steps',
      heading: 'From a VEED habit to a Darkroom export',
      block: {
        kind: 'steps',
        steps: [
          {
            title: 'Open Darkroom and pick a canvas',
            linksToTool: true,
            body: 'Choose 16:9, 9:16, square, 4:5 or a custom size, and a frame rate of 24, 30 or 60.',
          },
          {
            title: 'Drop in your media and cut',
            body: 'Drag clips, images and audio into the bin, then onto the tracks. Split, trim and arrange them; add titles, captions and a voiceover.',
          },
          {
            title: 'Export, then check the corners',
            body: 'Pick MP4, MP3 or WAV and an output height your plan allows. The file lands in the exports panel with nothing stamped on it.',
          },
        ],
      },
    },
  ],
  faq: [
    {
      question: 'Does VEED put a watermark on free videos?',
      answer: {
        text: "By its help centre and pricing chart, yes: projects exported while logged out or on a free account carry a VEED.IO watermark, and only a paid plan exports without it. VEED's launch pages for VEED AI, its prompt editor, say free-plan exports from VEED AI carry none. VEED's site leaves the two side by side, so a test export is the surest check.",
        cite: ['help-watermark', 'pricing', 'ai-launch'],
      },
    },
    {
      question: 'Is Darkroom really free without an account?',
      answer: {
        live: 'Yes, within a daily allowance: a guest keeps one project and can render {anonymous.exportsPerDay} exports a day at up to {anonymous.maxOutputHeight} lines. Exports have their own counter, separate from the single-step tools.',
        fallback:
          'Yes, within a daily allowance: a guest keeps one project and renders a set number of exports each day. Exports have their own counter, separate from the single-step tools.',
      },
    },
    {
      question: 'Can I export 4K?',
      answer: {
        live: 'On Premium, which renders up to {premium.maxOutputHeight} lines. A guest stops at {anonymous.maxOutputHeight} and a free account at {free.maxOutputHeight}; a height your plan cannot render is refused with a message, never quietly scaled down.',
        fallback:
          'On Premium. Guests and free accounts have lower ceilings, and a height your plan cannot render is refused with a message, never quietly scaled down.',
      },
    },
    {
      question: 'Can I bring a VEED project into Darkroom?',
      answer:
        'No; there is no import for another editor’s project file. Export the finished or partial video from VEED, then place that file on a Darkroom track and carry on from there.',
    },
    {
      question: 'Which formats does Darkroom export?',
      answer:
        'As a guest, MP4 with H.264 video and AAC audio, or MP3 and WAV for audio-only projects. Higher plans add HEVC, then MOV, MKV and WebM with more codecs; the pricing page lists which plan exports what.',
    },
    {
      question: 'Where is my footage processed?',
      answer: {
        live: 'The preview is drawn by your own browser; the export is rendered by ffmpeg on a GPU server we run. A guest’s project and its files are deleted after {anonymous.resultRetentionHours}.',
        fallback: 'The preview is drawn by your own browser; the export is rendered by ffmpeg on a GPU server we run. A guest’s project and its files are deleted after a fixed window.',
      },
    },
  ],
  sources: [
    { id: 'pricing', publisher: 'VEED', title: 'Pricing (plan cards and the full comparison chart, monthly billing)', href: 'https://www.veed.io/pricing', read: READ },
    {
      id: 'help-watermark',
      publisher: 'VEED Help Center',
      title: 'Will the videos I created have a VEED watermark on them? (updated 19 August 2026)',
      href: 'https://support.veed.io/en/articles/7056370-will-the-videos-i-created-have-a-veed-watermark-on-them',
      read: READ,
    },
    {
      id: 'help-export',
      publisher: 'VEED Help Center',
      title: 'How to Export your project (updated 21 August 2026)',
      href: 'https://support.veed.io/en/articles/10531327-how-to-export-your-project',
      read: READ,
    },
    {
      id: 'ai-launch',
      publisher: 'VEED Newsroom',
      title: 'VEED Launches VEED AI, an AI Video Editing Agent',
      href: 'https://www.veed.io/newsroom/veed-ai-video-editing-agent',
      read: READ,
    },
    {
      id: 'ai-guide',
      publisher: 'VEED',
      title: 'VEED AI: what it is and how to make videos with it',
      href: 'https://www.veed.io/learn/how-to-edit-a-video-with-veed-ai',
      read: READ,
    },
    { id: 'api', publisher: 'VEED', title: 'Video APIs (keys, usage-based pricing)', href: 'https://www.veed.io/api', read: READ },
  ],
  toolLink: {
    label: 'Coming from VEED?',
    description: "How Darkroom compares with VEED's free plan, and where VEED still does more.",
  },
};

// MM187: Kapwing, compared with Darkroom plus single-step tools. Facts read on 2026-12-09
// (competitor-facts.md, "Kapwing"). Kapwing's own pages disagree on its free limits (the pricing
// chart says 720p and four minutes; older tool pages say 1080p, one minute, 250 MB); the page
// uses the pricing chart and says the others exist. Kapwing is strongest where we are weakest
// (teams, stock, templates, an AI-agent connector), so that section leads the comparison.
const KAPWING: AlternativePage = {
  slug: 'kapwing',
  competitor: 'Kapwing',
  reviewed: true,
  lastReviewed: '2026-12-10',
  written: READ,
  toolSlug: 'content-studio',
  metaTitle: 'Kapwing Alternative: No 4-Minute Cap or Watermark',
  metaDescription:
    "Kapwing's free plan stops at four minutes, 720p and a watermark. Darkroom, our browser editor, needs no account and marks nothing. Where Kapwing wins.",
  kicker: 'Kapwing alternative',
  h1: 'A Kapwing alternative when four free minutes are not enough',
  lede: {
    text: 'On its free plan, Kapwing exports up to four minutes at a time, thirty minutes a month, at 720p and with its watermark. Darkroom, our timeline editor, has no monthly minute budget and no mark on the picture, and you can open it without an account. Kapwing is still the stronger choice for a team, and this page says where.',
    cite: ['pricing'],
  },
  cta: {
    label: 'Try Darkroom free',
    note: {
      live: 'Guests export {anonymous.exportsPerDay} times a day, clean',
      fallback: 'Guests get a daily export allowance, clean',
    },
  },
  closing: 'A long edit, a clean file, no minute meter.',
  disclaimer:
    'Media Manipulator is not affiliated with Kapwing, and this page names Kapwing only to say which product it is being compared with.',
  readout: [
    {
      label: 'Kapwing Free',
      state: 'limited',
      value: '4 min · 720p · watermark',
      detail: { text: 'Thirty minutes of export a month, and files are stored for three days.', cite: ['pricing'] },
    },
    {
      label: 'Darkroom for guests',
      state: 'open',
      value: 'Clean exports',
      detail: {
        live: '{anonymous.exportsPerDay} a day at up to {anonymous.maxOutputHeight} lines, kept for {anonymous.resultRetentionHours}.',
        fallback: 'A daily export allowance with no minute budget and no mark on the video.',
      },
    },
  ],
  sections: [
    {
      id: 'where-kapwing-wins',
      heading: 'Where Kapwing is better',
      paragraphs: [
        'We start with the other side, because for many readers it settles the question. Kapwing is built around a shared workspace, and Darkroom is a single-user editor. If several people touch every video, read this list first.',
      ],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Working as a team',
            body: {
              text: 'Every Kapwing plan, the free one included, lets you invite team members, comment, share a project link and edit together in real time. A Darkroom project belongs to one account and cannot be opened by a colleague.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Stock, templates and recording',
            body: {
              text: 'Kapwing ships free stock templates, a starter set of stock clips, photos, music and GIFs (unlimited on paid plans), and a screen, camera and audio recorder. Darkroom offers none of these; you bring every asset.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Editing through an AI assistant',
            body: {
              text: 'Since 12 October 2026 any Kapwing user can connect Claude or ChatGPT to their workspace through the Kapwing MCP and ask it to upload, subtitle, dub or export. Darkroom has no public connector of that kind.',
              cite: ['mcp', 'mcp-notes'],
            },
          },
          {
            term: 'Importing from a link',
            body: {
              text: 'Kapwing can pull a video in from a pasted link. Darkroom needs the file on your machine first.',
              cite: ['pricing'],
            },
          },
          {
            term: 'Dubbing, lip sync and voice clones',
            body: {
              text: 'Paid Kapwing plans dub videos on credits, and Business adds lip sync and custom voice clones. We have no dubbing or lip sync in the editor.',
              cite: ['pricing'],
            },
          },
        ],
      },
    },
    {
      id: 'free-plan',
      heading: 'The free plan, side by side',
      paragraphs: [
        {
          text: "Kapwing's own pages do not agree about the free plan. Its editor page says free exports reach 1080p, and its converter page mentions one-minute exports and a 250 MB upload limit. The pricing chart, which we take as the current word, says 720p, four minutes per export and 2 GB per upload.",
          cite: ['editor', 'convert', 'pricing'],
        },
      ],
      block: {
        kind: 'comparison',
        caption: "Kapwing's free plan and Darkroom without an account",
        columns: { them: 'Kapwing, Free', us: 'Darkroom, guest' },
        rows: [
          {
            label: 'Starting',
            them: { text: 'No account needed to get started, by its AI editor page', cite: ['ai'] },
            us: 'No account; one project kept with the browser session',
          },
          {
            label: 'Watermark',
            them: { text: 'On every free export', cite: ['pricing', 'editor'] },
            us: 'Never',
          },
          {
            label: 'Longest export',
            them: { text: 'Four minutes per video', cite: ['pricing'] },
            us: 'As long as the timeline; the plan sets no length',
          },
          {
            label: 'Export budget',
            them: { text: 'Thirty minutes of video a month', cite: ['pricing'] },
            us: {
              live: '{anonymous.exportsPerDay} exports a day, counted separately from the other tools',
              fallback: 'A number of exports a day, counted separately from the other tools',
            },
          },
          {
            label: 'Resolution',
            them: { text: '720p', cite: ['pricing'] },
            us: {
              live: 'Up to {anonymous.maxOutputHeight} lines, or {free.maxOutputHeight} with a free account',
              fallback: 'Full HD, or more with a free account',
            },
          },
          {
            label: 'How long files stay',
            them: { text: 'Three days of storage, five gigabytes in all', cite: ['pricing'] },
            us: {
              live: '{anonymous.resultRetentionHours} for a guest; an account chooses its own window',
              fallback: 'A fixed window for a guest; an account chooses its own',
            },
          },
          {
            label: 'Captions out as a file',
            them: { text: 'SRT and VTT downloads are for paid plans', cite: ['pricing'] },
            us: 'SRT or VTT beside the video, or burned in, on every plan',
          },
          {
            label: 'Monthly price of the first paid plan',
            them: { text: 'Pro: $24 billed monthly, or $16 a month on the annual plan', cite: ['pricing'] },
            us: {
              live: 'Premium: {price.premium.monthly}, or {price.premium.yearly} for a year',
              fallback: 'Premium, monthly or yearly; the pricing page has the current price',
            },
          },
        ],
      },
    },
    {
      id: 'long-videos',
      heading: 'Why the minute meter matters',
      paragraphs: [
        {
          text: 'A four-minute export cap shapes what you can make. A podcast episode, a lecture, a gaming session or a wedding film runs well past it, and on the free plan thirty minutes is the whole month. Kapwing lifts those limits on Pro, where exports run to two hours.',
          cite: ['pricing'],
        },
        'Darkroom counts exports, not minutes. A twenty-minute edit costs one export, the same as a ten-second clip, and the render runs on our GPU server, so the length of the timeline decides how long you wait, not whether you are allowed. Footage you cannot upload is the real limit: every source goes to our server for proxies and rendering.',
        {
          live: 'Signing in for free raises the allowance to {free.exportsPerDay} exports a day and {free.studioProjects} saved projects, and the media stays as long as you choose rather than {anonymous.resultRetentionHours}.',
          fallback: 'Signing in for free raises the daily allowance and the number of saved projects, and the media stays as long as you choose rather than for the guest window.',
        },
      ],
    },
    {
      id: 'tools',
      heading: 'Kapwing tools you may not need an editor for',
      paragraphs: [
        "Kapwing's free chart puts several helpers behind its paid plans. Each of these runs here as its own page, with no project and no watermark:",
      ],
      block: {
        kind: 'tools',
        items: [
          {
            toolSlug: 'transcribe-video',
            label: 'Get a transcript or SRT file',
            body: {
              text: 'Kapwing keeps transcript and SRT or VTT downloads for paid plans; here they come from one upload, and use the AI allowance.',
              cite: ['pricing'],
            },
          },
          {
            toolSlug: 'remove-background-from-image',
            label: 'Cut out a photo',
            body: {
              text: 'Kapwing lists its image background remover on paid plans only. Ours returns a transparent PNG or WebP, or a JPG on white or black, and counts as an everyday job.',
              cite: ['pricing'],
            },
          },
          {
            toolSlug: 'clean-voice-audio',
            label: 'Clean up a voice recording',
            body: 'Reduce hiss, room tone and rumble in a podcast, interview or voice memo before it goes on the timeline.',
          },
          {
            toolSlug: 'video-trimmer',
            label: 'Just trim a clip',
            body: 'When the whole job is cutting the start and end, a project is overkill.',
          },
        ],
      },
    },
  ],
  faq: [
    {
      question: 'Is Kapwing free?',
      answer: {
        text: 'It has a free plan with ten credits, exports of up to four minutes at 720p and thirty minutes a month, all carrying a Kapwing watermark. Kapwing does not offer a trial of its paid plans.',
        cite: ['pricing'],
      },
    },
    {
      question: 'Does Darkroom limit how long my video can be?',
      answer:
        'No plan sets a maximum length for a Darkroom export. What a plan limits is the number of exports a day, the output height and the formats on offer; a long timeline simply takes longer to render.',
    },
    {
      question: 'Can my team edit a Darkroom project together?',
      answer:
        'Not today. A project belongs to the account that made it, or to the browser session of a guest, and there is no shared editing, commenting or review link. For that, Kapwing is the better tool.',
    },
    {
      question: 'Can I use Darkroom from Claude or ChatGPT like the Kapwing MCP?',
      answer: {
        text: 'No. Kapwing opened its MCP connector to all users on 12 October 2026; Darkroom has no public connector. Inside Darkroom, signed-in users can ask our own assistant to make edits.',
        cite: ['mcp-notes'],
      },
    },
    {
      question: 'What does the first paid plan cost on each?',
      answer: {
        text: 'Kapwing Pro is $24 a month billed monthly, or $16 a month on annual billing, and it is a subscription that renews until you cancel. Our Premium price is on our pricing page, and it is per account.',
        cite: ['pricing'],
      },
    },
    {
      question: 'Is anything stamped on a Darkroom export?',
      answer: 'Nothing. Guests, free accounts and paid plans all get the frames exactly as the timeline composes them.',
    },
  ],
  sources: [
    { id: 'pricing', publisher: 'Kapwing', title: 'Pricing (plan cards, monthly and annual, and the comparison chart)', href: 'https://www.kapwing.com/pricing', read: READ },
    { id: 'editor', publisher: 'Kapwing', title: 'Online Video Editor (FAQ)', href: 'https://www.kapwing.com/video-editor', read: READ },
    { id: 'convert', publisher: 'Kapwing', title: 'Video Converter Online (FAQ)', href: 'https://www.kapwing.com/tools/convert', read: READ },
    { id: 'ai', publisher: 'Kapwing', title: 'AI Video Editor (FAQ: does Kapwing require an account?)', href: 'https://www.kapwing.com/ai', read: READ },
    { id: 'mcp', publisher: 'Kapwing', title: 'Kapwing MCP: video editing inside ChatGPT and Claude', href: 'https://www.kapwing.com/mcp', read: READ },
    {
      id: 'mcp-notes',
      publisher: 'Kapwing Help Center',
      title: 'Release Notes, Kapwing MCP (last updated 27 October 2026)',
      href: 'https://www.kapwing.com/help/release-notes-kapwing-mcp/',
      read: READ,
    },
  ],
  toolLink: {
    label: 'Coming from Kapwing?',
    description: "Darkroom against Kapwing's free plan, including the things Kapwing does better.",
  },
};

// MM187: Clideo, compared with our single-purpose video tools (not Darkroom: Clideo's draw is one
// job per page). Facts read on 2026-12-09 (competitor-facts.md, "Clideo"). Its help centre was
// read in a browser (plain fetches meet a Cloudflare challenge). Structure: a job-by-job map
// (the `tools` block carries the comparison), then the free plan table, then where Clideo wins.
const CLIDEO: AlternativePage = {
  slug: 'clideo',
  competitor: 'Clideo',
  reviewed: true,
  lastReviewed: '2026-12-10',
  written: READ,
  toolSlug: 'video-trimmer',
  metaTitle: 'Clideo Alternative for Trims, Compression and GIFs',
  metaDescription:
    "Clideo's free tools export 720p with a corner watermark. Ours trim, compress, convert and caption video with no mark and no account. Where Clideo wins.",
  kicker: 'Clideo alternative',
  h1: 'A Clideo alternative for one quick video job at a time',
  lede: {
    text: "Clideo built its name on small, single-purpose video pages: cut, compress, make a GIF. Without a Pro plan, every file it exports carries a small Clideo watermark in the bottom-right corner, and video stops at 720p. Our single-job video tools work the same way, one upload and one result, with nothing added to the picture.",
    cite: ['help-limits', 'pricing'],
  },
  cta: {
    label: 'Trim a video now',
    note: {
      live: '{anonymous.opsPerDay} jobs a day without an account',
      fallback: 'A free number of jobs a day, no account needed',
    },
  },
  closing: 'One file, one job, and the corner stays empty.',
  disclaimer:
    'Media Manipulator is not affiliated with Clideo; the name is used here only to identify the service these tools are compared with.',
  readout: [
    {
      label: 'Clideo, without Pro',
      state: 'limited',
      value: 'Watermark · 720p',
      detail: { text: 'Uploads up to 500 MB, and visitors cannot use its AI features.', cite: ['help-limits'] },
    },
    {
      label: 'Our video tools, as a guest',
      state: 'open',
      value: 'No mark',
      detail: {
        live: 'Files up to {anonymous.maxFileBytes} and videos up to {anonymous.maxVideoSeconds}.',
        fallback: 'A file size and length allowance for guests, larger with an account.',
      },
    },
  ],
  sections: [
    {
      id: 'job-by-job',
      heading: 'Clideo job by job, and the page that does it here',
      paragraphs: [
        'Clideo lists dozens of tools. Most visits are for a handful of them, and each of those has a single page on our site that takes one upload and hands back one file:',
      ],
      block: {
        kind: 'tools',
        items: [
          {
            toolSlug: 'video-trimmer',
            label: 'Cut video → Video trimmer',
            body: 'Keeps the stretch you mark. Where the format allows, the packets are copied rather than re-encoded, so the cut costs no quality and finishes about as fast as the file can be read.',
          },
          {
            toolSlug: 'compress-video',
            label: 'Compress video → Video compressor',
            body: {
              text: "Clideo's free plan offers what it calls basic compression. Ours picks a quality level, keeps the source resolution unless you ask for 1080p, 720p or 480p, and writes MP4 or WebM.",
              cite: ['pricing'],
            },
          },
          {
            toolSlug: 'convert-video-to-animated-gif',
            label: 'GIF maker → Video to GIF',
            body: 'Turns a short MP4, WebM, MOV or MKV clip into a looping animated GIF.',
          },
          {
            toolSlug: 'extract-audio-from-video',
            label: 'Video to MP3 → Extract audio',
            body: 'Saves the soundtrack as MP3, WAV, M4A, AAC, FLAC or OGG, and says so plainly when a video has no audio at all.',
          },
          {
            toolSlug: 'transcribe-video',
            label: 'Video to text → Transcribe video',
            body: {
              live: "Clideo reserves speech recognition for signed-in users with credits. Here a guest can transcribe to SRT, VTT, text or JSON as one of {anonymous.aiOpsPerDay} AI jobs a day.",
              fallback: "Clideo reserves speech recognition for signed-in users with credits. Here a guest can transcribe to SRT, VTT, text or JSON from the daily AI allowance.",
            },
          },
          {
            toolSlug: 'content-studio',
            label: 'Merge, speed or reverse → Darkroom',
            body: 'For joining clips, changing speed or playing backwards there is no one-step page here. Darkroom, our timeline editor, does all three in a single project.',
          },
        ],
      },
    },
    {
      id: 'compare',
      heading: 'Clideo without Pro, next to our tools without an account',
      paragraphs: [
        {
          text: 'Clideo has three kinds of user: visitors with no account, registered users on the free plan, and Pro subscribers. The first two share the same export limits, so one column covers both.',
          cite: ['help-limits'],
        },
      ],
      block: {
        kind: 'comparison',
        caption: 'Clideo for visitors and free accounts, and our single-purpose video tools for guests',
        columns: { them: 'Clideo, visitor or free account', us: 'Our tools, guest' },
        rows: [
          {
            label: 'Mark on the file',
            them: { text: 'A small Clideo watermark, bottom right, on video and images', cite: ['help-limits'] },
            us: 'Nothing is added',
          },
          {
            label: 'Output resolution',
            them: { text: '480p or 720p at standard quality, or GIF', cite: ['help-limits'] },
            us: {
              live: 'The source resolution unless you choose a smaller one; at most {anonymous.maxOutputHeight} lines when you set a height',
              fallback: 'The source resolution unless you choose a smaller one',
            },
          },
          {
            label: 'Largest upload',
            them: { text: '500 MB per file', cite: ['help-limits', 'pricing'] },
            us: {
              live: '{anonymous.maxFileBytes} per file, {free.maxFileBytes} with a free account',
              fallback: 'A per-file cap for guests, larger with a free account',
            },
          },
          {
            label: 'Longest video',
            them: { text: 'No length limit stated for the free plan', cite: ['help-limits'] },
            us: {
              live: '{anonymous.maxVideoSeconds} as a guest, {free.maxVideoSeconds} with a free account',
              fallback: 'A length cap for guests, longer with a free account',
            },
          },
          {
            label: 'Speech to text',
            them: { text: 'Not for visitors; ten credits a month once registered', cite: ['help-limits', 'help-credits'] },
            us: {
              live: '{anonymous.aiOpsPerDay} AI jobs a day as a guest',
              fallback: 'A daily AI allowance as a guest',
            },
          },
          {
            label: 'Chaining tools',
            them: { text: 'Download, then upload again to use another tool', cite: ['help-limits'] },
            us: 'The same: each tool takes a file and returns a file',
          },
          {
            label: 'Where your work is kept',
            them: { text: 'Visitors: projects are not stored; registered users: 14 days', cite: ['help-limits', 'help-storage'] },
            us: {
              live: 'Results for {anonymous.resultRetentionHours} as a guest; with an account you pick the window',
              fallback: 'Results for a fixed window as a guest; with an account you pick it',
            },
          },
          {
            label: 'Paid plan',
            them: { text: 'Pro, $12 a month or $108 a year', cite: ['pricing'] },
            us: {
              live: 'Premium, {price.premium.monthly} a month or {price.premium.yearly} a year',
              fallback: 'Premium, by the month or the year',
            },
          },
        ],
      },
    },
    {
      id: 'where-clideo-wins',
      heading: 'Where Clideo is better',
      paragraphs: [
        'We do not cover everything Clideo does. If your job is on this list, Clideo is the better place for it.',
      ],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Breadth of small tools',
            body: {
              text: 'Clideo has single pages for merging, looping, reversing, changing speed, stop motion, memes, slideshows, filters and adding music. We have no one-step page for those; some of them are only possible in our timeline editor.',
              cite: ['tools'],
            },
          },
          {
            term: 'Recording',
            body: {
              text: 'Clideo records the screen, a camera or audio straight into a project, up to fifteen minutes per session without Pro. We have no screen or camera recorder.',
              cite: ['tools', 'help-limits'],
            },
          },
          {
            term: 'Translation and voiceover',
            body: {
              text: 'Clideo translates subtitles and adds an AI voiceover in another language, and turns typed text into narration. We translate subtitle files, but we do not dub or narrate a video.',
              cite: ['tools', 'help-credits'],
            },
          },
          {
            term: 'Keeping projects',
            body: {
              text: 'A registered Clideo user can reopen projects from the last fourteen days, and Pro keeps them for as long as the subscription runs. Our single-purpose tools keep results, not editable projects.',
              cite: ['help-storage'],
            },
          },
          {
            term: 'An editing assistant and an iPhone app',
            body: {
              text: 'Clideo has an AI agent that edits by chat for registered users on the desktop web, and its Pro plan covers an iOS editor. We have neither on these tools.',
              cite: ['help-agent', 'help-pro'],
            },
          },
        ],
      },
    },
    {
      id: 'what-to-test',
      heading: 'A two-minute test before you switch',
      paragraphs: [
        'Pick the clip you would normally take to Clideo and run it through the matching page here. Then compare three things: the corners of the frame, the pixel size of the result, and how long the download took to start playing. If a tool here cannot do the job, its page says so before you upload, under the heading about when not to use it.',
        {
          live: 'Larger files and longer videos are the usual reason to sign up: a free account moves the cap from {anonymous.maxFileBytes} to {free.maxFileBytes} per file and from {anonymous.maxVideoSeconds} to {free.maxVideoSeconds} of video.',
          fallback: 'Larger files and longer videos are the usual reason to sign up: a free account raises both the per-file cap and the length of video a tool accepts.',
        },
      ],
    },
  ],
  faq: [
    {
      question: 'Does Clideo add a watermark?',
      answer: {
        text: "For visitors and free registered users, yes: Clideo's help centre says exported videos and images carry a small Clideo watermark in the bottom-right corner. Pro removes it.",
        cite: ['help-limits'],
      },
    },
    {
      question: 'Do your tools keep the original resolution?',
      answer:
        'Yes, unless you choose a smaller height. The trimmer copies the original video stream whenever the format allows it, and the compressor scales only when you pick 1080p, 720p or 480p.',
    },
    {
      question: 'Is there a Clideo-style video merger here?',
      answer:
        'Not as its own page. Put the clips on one track in Darkroom, our browser timeline editor, and export once; that also covers changing speed and reversing a clip.',
    },
    {
      question: 'How many videos can I process without signing up?',
      answer: {
        live: '{anonymous.opsPerDay} everyday jobs a day, plus {anonymous.aiOpsPerDay} AI jobs such as transcription. A free account raises those to {free.opsPerDay} and {free.aiOpsPerDay}.',
        fallback: 'A set number of everyday jobs and AI jobs each day. A free account raises both; the pricing page lists the current numbers.',
      },
    },
    {
      question: 'What does Clideo Pro cost compared with Premium?',
      answer: {
        text: 'Clideo Pro is $12 a month, or $108 billed once a year, and renews automatically until you stop it. Our Premium price, by month and by year, is on our pricing page and is filled into the table above.',
        cite: ['pricing'],
      },
    },
    {
      question: 'What happens to my file after the job?',
      answer: {
        live: 'A guest’s upload and result are deleted after {anonymous.resultRetentionHours}. With an account you choose how long a result stays, from an hour to two years.',
        fallback: 'A guest’s upload and result are deleted after a fixed window. With an account you choose how long a result stays.',
      },
    },
  ],
  sources: [
    { id: 'pricing', publisher: 'Clideo', title: 'Pricing (monthly and yearly views)', href: 'https://clideo.com/pricing', read: READ },
    {
      id: 'help-limits',
      publisher: 'Clideo Help Center',
      title: 'Are there any usage limitations?',
      href: 'https://help.clideo.com/hc/en-us/articles/4412770604562-Are-there-any-usage-limitations',
      read: READ,
    },
    {
      id: 'help-storage',
      publisher: 'Clideo Help Center',
      title: 'How long are my projects stored?',
      href: 'https://help.clideo.com/hc/en-us/articles/4414003828882-How-long-are-my-projects-stored',
      read: READ,
    },
    { id: 'help-credits', publisher: 'Clideo Help Center', title: 'How do credits work?', href: 'https://help.clideo.com/hc/en-us/articles/27594566356252', read: READ },
    { id: 'help-agent', publisher: 'Clideo Help Center', title: 'AI Agent limits and credit usage', href: 'https://help.clideo.com/hc/en-us/articles/29180537784732', read: READ },
    {
      id: 'help-pro',
      publisher: 'Clideo Help Center',
      title: 'Clideo Pro plans',
      href: 'https://help.clideo.com/hc/en-us/articles/4414012253842-Clideo-Pro-plans',
      read: READ,
    },
    { id: 'tools', publisher: 'Clideo', title: 'Clideo Tools (the full list)', href: 'https://clideo.com/tools', read: READ },
  ],
  toolLink: {
    label: 'Coming from Clideo?',
    description: "Clideo's free limits next to ours, job by job, and what Clideo still does better.",
  },
};

// MM187: FreeConvert, compared with our converters and compressors. Facts read on 2026-12-09
// (competitor-facts.md, "FreeConvert"). The difference is the meter: FreeConvert counts
// conversion minutes, we count jobs, so the page is built around how each one runs out, then
// the "better" list (FreeConvert wins on formats, batches, target size, imports and an API).
// Only allowlisted tool pages are linked; the noindex converter hubs are not.
const FREECONVERT: AlternativePage = {
  slug: 'freeconvert',
  competitor: 'FreeConvert',
  reviewed: true,
  lastReviewed: '2026-12-10',
  written: READ,
  toolSlug: 'compress-video',
  metaTitle: 'FreeConvert Alternative Without Conversion Minutes',
  metaDescription:
    'FreeConvert meters free use in conversion minutes, 20 a day. Our converters and compressors count jobs instead. Where FreeConvert is better, and why.',
  kicker: 'FreeConvert alternative',
  h1: 'A FreeConvert alternative that counts files, not minutes',
  lede: {
    text: 'FreeConvert gives visitors twenty conversion minutes a day, with a cap of five minutes for any single file. A long video can use up the day in one go. Our compressors and converters count each file as one job, whatever its length, and you do not need an account for either.',
    cite: ['pricing'],
  },
  cta: {
    label: 'Open the video compressor',
    note: {
      live: '{anonymous.opsPerDay} files a day, no account',
      fallback: 'A daily file allowance, no account',
    },
  },
  closing: 'One file in, one smaller file out, one job counted.',
  disclaimer:
    'Media Manipulator is not affiliated with FreeConvert; its name is used only so the reader knows which service is being compared.',
  readout: [
    {
      label: 'FreeConvert, free',
      state: 'limited',
      value: '20 min a day',
      detail: { text: 'Conversion minutes measure time on its servers; one file may use at most five.', cite: ['pricing'] },
    },
    {
      label: 'Our converters, as a guest',
      state: 'open',
      value: 'Per file',
      detail: {
        live: '{anonymous.opsPerDay} jobs a day, files up to {anonymous.maxFileBytes}.',
        fallback: 'A daily number of jobs, each file counted once.',
      },
    },
  ],
  sections: [
    {
      id: 'meters',
      heading: 'Two ways of counting free use',
      paragraphs: [
        {
          text: "FreeConvert's meter is time. A conversion minute is the time a file spends being converted on its servers, so a photo or a document usually costs one, while a large video or a demanding codec costs more. Free use is twenty minutes a day for the website and its API together, with no account needed on the website, and FreeConvert refunds the minutes of a task that fails.",
          cite: ['pricing'],
        },
        {
          live: 'Our meter is the job. Compressing a two-hour lecture and converting a single photo each count once against the daily allowance, {anonymous.opsPerDay} for a guest and {free.opsPerDay} with a free account, and a job that fails gives its unit back. What a long video does run into is the length limit: {anonymous.maxVideoSeconds} for a guest and {free.maxVideoSeconds} with a free account.',
          fallback:
            'Our meter is the job. Compressing a two-hour lecture and converting a single photo each count once against the daily allowance, and a job that fails gives its unit back. What a long video does run into is the length limit, which a free account raises.',
        },
        'Neither model is simply better. Many small images favour FreeConvert, where each costs about a minute and paid plans convert a hundred at a time. A handful of big videos favours counting per job.',
      ],
    },
    {
      id: 'compare',
      heading: 'FreeConvert free next to our tools for guests',
      block: {
        kind: 'comparison',
        caption: "FreeConvert's free use and Media Manipulator's converters and compressors used without an account",
        columns: { them: 'FreeConvert, free', us: 'Media Manipulator, guest' },
        rows: [
          {
            label: 'Daily allowance',
            them: { text: 'Twenty conversion minutes, shared by website and API', cite: ['pricing'] },
            us: {
              live: '{anonymous.opsPerDay} jobs, one per file',
              fallback: 'A number of jobs, one per file',
            },
          },
          {
            label: 'Per file',
            them: { text: 'Five conversion minutes at most, and 1 GB', cite: ['pricing', 'video-converter'] },
            us: {
              live: 'Up to {anonymous.maxFileBytes} and {anonymous.maxVideoSeconds} of video',
              fallback: 'A file size and video length cap for guests',
            },
          },
          {
            label: 'Account',
            them: { text: 'Not needed on the website; needed to use free minutes through the API', cite: ['pricing'] },
            us: 'Not needed',
          },
          {
            label: 'Getting files in',
            them: { text: 'From the device, Dropbox, Google Drive, OneDrive or a URL', cite: ['video-converter'] },
            us: 'From the device, one file per job',
          },
          {
            label: 'Compression control',
            them: { text: 'A target size as a percentage of the original, or a target quality, with codec choice', cite: ['video-compressor'] },
            us: 'Three quality levels and an optional smaller height; no target size',
          },
          {
            label: 'When files are deleted',
            them: { text: 'Automatically, 8 hours after conversion', cite: ['video-converter', 'api'] },
            us: {
              live: 'Deleted after {anonymous.resultRetentionHours} for a guest; signed in, you set the time',
              fallback: 'Deleted after a fixed window for a guest; signed in, you set the time',
            },
          },
          {
            label: 'First paid plan',
            them: { text: 'Basic, $12.99 a month, or $10.83 a month paid yearly', cite: ['pricing'] },
            us: {
              live: 'Premium, {price.premium.monthly} a month',
              fallback: 'Premium, at the monthly price on our pricing page',
            },
          },
          {
            label: 'Ads',
            them: { text: 'Removed on paid plans', cite: ['pricing'] },
            us: 'Shown to free visitors; removed on Premium',
          },
        ],
      },
    },
    {
      id: 'where-freeconvert-wins',
      heading: 'Where FreeConvert is better',
      paragraphs: ['FreeConvert is a bigger converter than ours, and on several jobs that settles it.'],
      block: {
        kind: 'terms',
        items: [
          {
            term: 'Number of formats',
            body: {
              text: 'FreeConvert lists more than 500 image formats, camera RAW included, and its API handles more than 200. Our converters cover the formats people send most, not the long tail.',
              cite: ['image-converter', 'api'],
            },
          },
          {
            term: 'Batches and merging',
            body: {
              text: 'Every paid FreeConvert plan converts a hundred files at a time and merges a hundred files. Each job here takes one file.',
              cite: ['pricing'],
            },
          },
          {
            term: 'A target file size',
            body: {
              text: "FreeConvert's compressor can aim for a size, as a percentage of the original. Ours offers quality levels instead, so hitting an upload limit exactly can take a second try.",
              cite: ['video-compressor'],
            },
          },
          {
            term: 'Imports from the cloud',
            body: {
              text: 'FreeConvert pulls files from Dropbox, Google Drive, OneDrive or a link. Here a file must come from your device.',
              cite: ['video-converter'],
            },
          },
          {
            term: 'A developer API',
            body: {
              text: 'FreeConvert sells a conversion API with chained jobs, webhooks and imports from cloud storage, and free minutes cover it too. We have no public API.',
              cite: ['api', 'pricing'],
            },
          },
        ],
      },
    },
    {
      id: 'tools',
      heading: 'Our converters and compressors',
      paragraphs: ['Each of these is a single page that takes one file and returns one file:'],
      block: {
        kind: 'tools',
        items: [
          {
            toolSlug: 'compress-video',
            label: 'Shrink a video file',
            body: 'Three levels from smallest file to high quality, an optional step down to 1080p, 720p or 480p, and H.264 or WebM output.',
          },
          {
            toolSlug: 'compress-image',
            label: 'Compress an image',
            body: 'Smaller JPG, PNG and WebP files for a website or an email attachment.',
          },
          {
            toolSlug: 'image-resizer',
            label: 'Resize an image',
            body: 'Exact pixel dimensions for JPG, PNG, WebP and GIF, keeping the aspect ratio when you want it kept.',
          },
          {
            toolSlug: 'pdf-to-jpg',
            label: 'Turn a PDF into JPGs',
            body: 'One JPG per page, delivered in a zip when there are several.',
          },
          {
            toolSlug: 'image-to-pdf',
            label: 'Put images in a PDF',
            body: 'A JPEG goes into the PDF untouched; other images are stored without loss.',
          },
          {
            toolSlug: 'remove-exif-metadata',
            label: 'Strip photo metadata',
            body: 'Location, camera and time data removed before a photo goes anywhere public.',
          },
        ],
      },
    },
  ],
  faq: [
    {
      question: 'What is a conversion minute on FreeConvert?',
      answer: {
        text: 'FreeConvert counts the time your file spends converting on its servers. Photos and documents usually take about one minute; large files and advanced codecs take more. Free use is twenty minutes a day, at most five for one file.',
        cite: ['pricing'],
      },
    },
    {
      question: 'Is one long video really just one job here?',
      answer: {
        live: 'Yes, as long as it fits the per-file limits: {anonymous.maxFileBytes} and {anonymous.maxVideoSeconds} as a guest, or {free.maxFileBytes} and {free.maxVideoSeconds} with a free account.',
        fallback: 'Yes, as long as it fits the per-file size and length limits, which a free account raises.',
      },
    },
    {
      question: 'Can I compress a video to an exact size, like 25 MB?',
      answer:
        'Not here. The compressor works by quality level, so the result depends on the footage. If you need a fixed size, pick the smallest-file level and a lower height, then check the result.',
    },
    {
      question: 'Can I convert many files at once?',
      answer: {
        text: 'Not here; each job takes one file. Paid FreeConvert plans run a hundred conversions at a time.',
        cite: ['pricing'],
      },
    },
    {
      question: 'Do your converters add a watermark?',
      answer: 'No. A converted or compressed file comes back without any mark, on every plan.',
    },
    {
      question: 'Which is cheaper for a paid plan?',
      answer: {
        text: 'FreeConvert Basic is $12.99 a month, or $10.83 a month paid yearly, and stays metered in conversion minutes. Our Premium is priced per month too, with a daily job allowance instead of minutes; its price is in the table above, read live from our plan settings.',
        cite: ['pricing'],
      },
    },
  ],
  sources: [
    { id: 'pricing', publisher: 'FreeConvert', title: 'Pricing (monthly and yearly views, FAQ)', href: 'https://www.freeconvert.com/pricing', read: READ },
    { id: 'video-converter', publisher: 'FreeConvert', title: 'Online Video Converter', href: 'https://www.freeconvert.com/video-converter', read: READ },
    { id: 'video-compressor', publisher: 'FreeConvert', title: 'Video Compressor (advanced settings)', href: 'https://www.freeconvert.com/video-compressor', read: READ },
    { id: 'image-converter', publisher: 'FreeConvert', title: 'Image Converter', href: 'https://www.freeconvert.com/image-converter', read: READ },
    { id: 'api', publisher: 'FreeConvert', title: 'File Conversion API', href: 'https://www.freeconvert.com/api', read: READ },
  ],
  toolLink: {
    label: 'Coming from FreeConvert?',
    description: 'Jobs against conversion minutes, and the jobs where FreeConvert is the better pick.',
  },
};

/** Every comparison page. One entry per address; no index page (ticket MM175 decision 2). */
export const ALTERNATIVE_PAGES: AlternativePage[] = [REMOVE_BG, VEED, KAPWING, CLIDEO, FREECONVERT];

export const ALTERNATIVES_PREFIX = '/alternatives/';

export function alternativePath(slug: string): string {
  return `${ALTERNATIVES_PREFIX}${slug}`;
}

export function getAlternativePage(slug: string): AlternativePage | undefined {
  return ALTERNATIVE_PAGES.find((p) => p.slug === slug);
}

/** Every tool page a comparison page links to: its primary action plus its `tools` blocks. */
export function pageToolSlugs(page: AlternativePage): string[] {
  const out = [page.toolSlug];
  for (const section of page.sections) {
    if (section.block?.kind === 'tools') out.push(...section.block.items.map((i) => i.toolSlug));
  }
  return [...new Set(out)];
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
    if (block.kind === 'tools') out.push(...block.items.map((i) => i.body));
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
    if (block.kind === 'tools') out.push(...block.items.map((i) => i.label));
  }
  out.push(...page.faq.map((f) => f.question));
  return out;
}
