// MM34 — public changelog. Original, factual release notes (English body; the
// /changelog page chrome is localized). Newest first. Dates are the real
// merge dates from git (UI and API repos). Only list what has shipped. Email
// is configured off, so only the preference toggles are mentioned, never
// "we email you".

export type ChangelogTag = 'new' | 'improved' | 'fixed';

export interface ChangelogLink {
  label: string;
  /** Locale-neutral site path, e.g. '/pricing'. */
  href: string;
}

export interface ChangelogEntry {
  id: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  title: string;
  body: string;
  tags: ChangelogTag[];
  links?: ChangelogLink[];
}

export const CHANGELOG: ChangelogEntry[] = [
  // MM195: AI upscaler result limit (AI_UPSCALE_MAX_OUTPUT_PIXELS) at every size; 8x behind AI_UPSCALE_8X_ENABLED (off).
  {
    id: '2026-12-11-ai-upscaler-limit-and-8x',
    date: '2026-12-11',
    title: 'AI image upscaler: a limit on the size of the result, and 8x for small images',
    body: 'The AI image upscaler now limits the result to 67,108,864 pixels, about 67 megapixels, the same limit as AI image restoration. This changes what large photos can do: a 12-megapixel photo at 4x would have been 192 megapixels and is now refused, while 2x (48 megapixels) still works. The form reads your image\'s size in the browser and greys out any size that would pass the limit, saying which size fits; the server checks again before the GPU runs, and a refused request spends no AI job. The upscaler can also make 8x for small images up to about 1 megapixel. It runs two passes in one job and spends one AI job, and the form shows how the model you picked makes it: realesr-animevideov3 runs 4x and then its own 2x, while the photo and anime models, which have no 2x of their own, run 4x twice and halve the result with a Lanczos filter. 8x appears in the form once it is switched on. Links to the page can carry the size, including 8.',
    tags: ['new', 'improved'],
    links: [
      { label: 'AI image upscaler', href: '/tools/ai-image-upscaler' },
      { label: 'AI image restoration', href: '/tools/ai-image-restoration' },
    ],
  },
  // MM210: Medi builds an edit in Darkroom (add_clip from the bin, Build it, undo the whole build).
  {
    id: '2026-12-10-medi-builds-an-edit',
    date: '2026-12-10',
    title: 'Medi can build a short cut in Darkroom from the files in your bin',
    body: 'Medi in Darkroom now sees your media bin: each file\'s name, kind and length, and whether it is already on the timeline. It can put a file from the bin on a track, with in and out points, as one undo step. Ask for something like a 20-second cut with a title and press Plan my edit: the plan gets a Build it button that shows how many steps it has before you start, and running them costs nothing beyond the plan itself. Build it runs the steps one after another, reads the project again between them and stops at the first step that cannot be done, with a plain message. Each step is its own undo step, and Undo the whole build puts the project back as it was. With automatic applying switched off, every step waits for Apply. Medi only uses what is in your bin, so it says so instead of inventing footage or music, and it never starts an export itself: when the build is done, Next: export is a button you press. New starter in the panel: Build a short cut.',
    tags: ['new'],
    links: [
      { label: 'Medi', href: '/tools/medi' },
      { label: 'Darkroom', href: '/tools/content-studio' },
    ],
  },
  // MM185: compress to a target size (video in MB with Discord, WhatsApp and email presets; JPG and WebP in KB).
  {
    id: '2026-12-10-compress-to-target-size',
    date: '2026-12-10',
    title: 'Compress a video or an image to a size you set',
    body: 'The video compressor has a Target size mode. Type the most the file may weigh in MB, or pick Discord (20 MB), WhatsApp (64 MB) or Email (25 MB), and the server encodes in two passes so the result lands at or under that number, stepping the resolution down to 1080p, 720p or 480p only when the video is too long for the size. If the size cannot be reached at all, you are told the smallest one that would work before any encoding starts, and a file already under the target is stopped before it uploads. The image compressor takes a target in KB for JPG and WebP: pick 50 KB, 100 KB, 200 KB or 1 MB, or type your own, and the server tries qualities and then smaller dimensions until the photo fits. The result line shows the target next to the size you got.',
    tags: ['new'],
    links: [
      { label: 'Compress video', href: '/tools/compress-video' },
      { label: 'Compress image', href: '/tools/compress-image' },
    ],
  },
  // MM198: Darkroom edit by text (transcript panel, pause chips, Remove silences, Medi ripple_delete_range).
  {
    id: '2026-12-10-darkroom-edit-by-text',
    date: '2026-12-10',
    title: 'Darkroom: cut your video by editing the transcript',
    body: 'Darkroom has a transcript panel. Once a project has word-timed captions, press Transcript on the timeline toolbar to read them as text: click a word to jump there, select a stretch and press Delete, and those seconds are cut from every track at once while captions and markers move with the edit. Pauses show as chips you can cut the same way, and Remove silences lists every pause over a length you pick, keeps a short breath on each side and cuts the ones you leave ticked as a single undo step. Ask Medi to tighten the pauses and it now makes the cuts itself. If clips are moved or trimmed another way, the panel asks for fresh captions before it cuts.',
    tags: ['new'],
    links: [
      { label: 'Darkroom', href: '/tools/content-studio' },
      { label: 'Darkroom tutorial', href: '/tutorials/content-studio' },
    ],
  },
  // MM191: Darkroom's "Isolate music" passed the wrong mode; the transcribe-audio page claimed word timings.
  {
    id: '2026-12-09-isolate-music-and-transcript-timings',
    date: '2026-12-09',
    title: 'Isolate music works in Darkroom, and the audio transcription page describes its JSON correctly',
    body: '"Isolate music (AI)" in the Darkroom media bin failed every time: the server asked the vocal separation model for a mode it does not have. It now keeps everything except the vocals and adds the result to your bin as a new audio asset. Since 28 October a failed job has not counted against your AI allowance, but each failed run left an asset ending in "music" in the bin that never finished; you can delete it from its menu. The Transcribe Audio page also said its JSON output has a timestamp for every word. It does not: each segment has a start and an end time, and the page now says so in every language.',
    tags: ['fixed'],
    links: [
      { label: 'Darkroom', href: '/tools/content-studio' },
      { label: 'Transcribe audio', href: '/tools/transcribe-audio' },
    ],
  },
  // Home converter: Extract audio and Compress modes for a dropped video.
  {
    id: '2026-12-03-home-extract-audio-compress',
    date: '2026-12-03',
    title: 'Extract audio and compress a video straight from the home page',
    body: 'Drop a video on the home page and the options panel now has five modes instead of three: Convert, Transcribe, Transcode, Extract audio and Compress. Extract audio saves the sound track as MP3, WAV, M4A, AAC, FLAC or OGG, and Compress gives you the compression level, output format, resolution, codec, an optional CRF and the option to drop the audio, exactly as on their own tool pages. Both run on the file you already dropped, so there is no second upload step, and Run another keeps the file so you can try other settings.',
    tags: ['improved'],
    links: [
      { label: 'Extract audio from video', href: '/tools/extract-audio-from-video' },
      { label: 'Compress video', href: '/tools/compress-video' },
    ],
  },
  // MM122: six more caption animations, twelve looks, per-word timing/emphasis (Premium+), saved caption looks.
  {
    id: '2026-11-06-darkroom-caption-depth',
    date: '2026-11-06',
    title: 'Darkroom captions: six more animations, twelve looks, per-word timing and saved looks',
    body: 'Captions gain six animations: Bounce stretches the spoken word with a playful overshoot, Word by word reveals each word as it is said, Box highlight puts a coloured box behind it, Fade eases each group in and out, Typewriter types every word out letter by letter, and Glow lights its outline. The strength slider now tunes every animation. Six new looks join the catalogue (Cinema, Comic, Typewriter, Box Pop, Glow Night and Bounce Kids), twelve in all, each previewed with the same renderer as the export. With Premium or Pro, select a caption and its words appear on the caption lane: drag the boundary between two words to retime them to the frame, click a word to emphasise it in your highlight colour, and use Re-time from audio to go back to the transcribed timing. You can also save your own looks to your account and apply them in any project: Premium keeps 10, Pro unlimited; they are in your data export and are deleted with your account. Free accounts keep every animation and look and see the word timings read-only. Medi knows the new looks and, on Premium and Pro, can emphasise the important words for you. The pricing page lists per-word caption timing and saved caption looks per plan.',
    tags: ['new'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM121: word-timed animated captions (karaoke fill, highlight, pop), six looks, caption fonts, JASSUB preview.
  {
    id: '2026-11-06-darkroom-animated-captions',
    date: '2026-11-06',
    title: 'Darkroom captions that move with every word',
    body: 'Generated captions now carry a timing for every word, so they can be animated: Karaoke fill sweeps each word in your highlight colour as it is sung, Highlight recolours the word being spoken, and Pop makes it jump as it lands. Pick one of six looks (Bold Pop, Karaoke Classic, Clean Highlight, Minimal, Neon and Podcast) and tweak the font, outline, shadow, background, position and how many words show at once; 27 caption fonts include six new display faces, and Cyrillic, Greek, Hebrew, Arabic, Chinese, Japanese and Korean lines fall back to a font that has them. The editor preview now draws captions with libass, the same renderer that burns them into the export, so what you see is what you get. Editing a caption keeps the timings of the words you did not change. Everyone gets every style setting; guests get three looks and a free account unlocks the rest. Styling and animation are burned into the video; SRT, VTT and embedded tracks stay plain text. Medi can apply looks too: ask for TikTok-style captions, karaoke for a music video or calm captions for an interview.',
    tags: ['new'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM120: Pro formats (AV1, ProRes 422 MOV, FLAC, 24-bit WAV), size estimate, Pro badges.
  {
    id: '2026-11-06-darkroom-pro-formats',
    date: '2026-11-06',
    title: 'Darkroom Pro exports: AV1, ProRes 422, FLAC and 24-bit WAV',
    body: 'Pro now has export formats of its own. AV1 in MP4, WebM or MKV gives the smallest high-quality files, encoded on the GPU; older phones, TVs and browsers may not play AV1, so the dialog says so. ProRes 422 MOV is for handing a timeline to an editor in Final Cut, Premiere or Resolve: it is 10-bit 4:2:2 made from Darkroom\'s 8-bit picture, with 24-bit PCM audio, and because ProRes files are very large the dialog shows the estimated size before you export and warns above 4 GB. For music and podcasts, FLAC (lossless, about half the size of a WAV) and 24-bit WAV export the mix at 48 kHz without touching its loudness. On Premium these formats are listed with a Pro badge. Medi knows them too: ask it for an export to hand off to your editor, the smallest high-quality file, or a lossless master.',
    tags: ['new'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM119: Opus, Vorbis, WebM/VP9, .opus audio-only, embedded subtitle tracks, Queued.
  {
    id: '2026-11-06-darkroom-webm-opus-embedded-captions',
    date: '2026-11-06',
    title: 'Darkroom exports WebM and Opus, with caption tracks you can turn on and off',
    body: 'Premium and Pro can now export WebM with VP9 video and Opus audio, the pair browsers play natively and the best choice for embedding a video on a website. Opus also works in MKV and MP4 (Apple apps will not play Opus, so the dialog says so), Vorbis is available in WebM and MKV, and an audio-only .opus file is the smallest audio export at the same quality: 96 kbps mono suits a spoken podcast. A new Embedded captions choice puts your captions in the file as a subtitle track that viewers switch on and off in VLC, QuickTime, phones and browsers; it is plain text, so caption styling and animation still need Burn into video. VP9 encodes on the server CPU, so a WebM export may show Queued for a moment while an encoder frees up; it starts on its own and you can leave the page. Medi knows the new formats: ask it to set up an export for your website, a small audio file, or subtitles people can turn off.',
    tags: ['new'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM118: Darkroom output model (container x video x audio), MOV + MKV, Advanced, Medi prefill.
  {
    id: '2026-11-05-darkroom-export-formats',
    date: '2026-11-05',
    title: 'Darkroom exports MOV and MKV, and you can pick the codecs',
    body: 'The Darkroom export dialog now lists formats by what they are for: MP4 with H.264 plays everywhere, MP4 with H.265 is about half the size at the same quality, MOV opens straight in Final Cut Pro and iMovie, MKV keeps an archive copy small, and MP3 or WAV export the audio alone. Premium and Pro also get Advanced settings: choose the container, the video codec and the audio codec yourself (combinations that cannot work are greyed out with the reason), the audio bitrate, and stereo or mono. Formats your plan does not include stay visible with the plan that unlocks them. H.265 now needs a free account; H.264, MP3 and WAV stay open to everyone. Ask Medi to export for Instagram, YouTube or Final Cut and the dialog opens already set up; you still press Export. The Exports panel names each render by its format, for example MOV · H.265 · AAC 192k, and render again keeps it. The Darkroom page and tutorial now describe every format, and the pricing page lists the export formats per plan.',
    tags: ['new', 'improved'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM111: Medi launches (guide, copilots, jobs).
  {
    id: '2026-11-05-medi',
    date: '2026-11-05',
    title: 'Meet Medi, the guide and editing copilot',
    body: 'Medi is the assistant built into Media Manipulator. The round button in the corner of every public page opens a guide that finds the right tool and its settings, and a paperclip lets you drop a file so the advice fits it. Say what you want, or drop a file and say just run it, and Medi prepares the job and shows a confirmation card: the settings in your language, the queue and the daily allowance it would use. It never starts anything itself; a click on the card is always required. Start runs in place for video compress, resize, rotate, crop and trim, audio extract and remove, and transcription, and every other tool opens with Medi\'s settings already filled in. Medi knows the real options of about 90 tools. Inside Aperture, Darkroom and Motion, signed-in users get a copilot that edits from a plain request as one undo step, with a reason for every change. You can review an edit before it is applied, press Show me to find the control it moved, and Medi checks the numbers after an edit (brightness and clipping for pictures, loudness for audio) and adjusts up to three times, citing the figure each time. The daily number of copilot edits per plan is on the pricing page.',
    tags: ['new'],
    links: [
      { label: 'About Medi', href: '/tools/medi' },
      { label: 'Medi tutorial', href: '/tutorials/medi' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM93: full tool-page bodies in the remaining seven languages.
  {
    id: '2026-11-04-tool-pages-all-languages',
    date: '2026-11-04',
    title: 'Every tool page now reads in full in all 18 languages',
    body: 'The tool pages in Japanese, Chinese (Simplified), Chinese (Traditional), Korean, Arabic, Hindi and Vietnamese used to show a translated title over English text. All 98 tool pages are now translated in full in those seven languages too, as they already were in the ten from the previous update: the introduction, the steps, the technical details, the worked examples, the use cases, the privacy note, the FAQ and the related-tool links. The Aperture photo pages are being translated separately. These translations were written with an AI model; native-speaker review is ongoing, and only reviewed languages are offered to search engines.',
    tags: ['improved'],
  },
  // MM93: full tool-page bodies in the first ten non-English languages.
  {
    id: '2026-11-03-tool-pages-ten-languages',
    date: '2026-11-03',
    title: 'Every tool page now reads in full in ten languages',
    body: 'Opening a tool page in Ukrainian, Russian, German, French, Hebrew, Italian, Portuguese (Brazil), Portuguese (Portugal), Spanish (Spain) or Spanish (Latin America) used to show a translated title over English text on most tools. All 98 tool pages are now translated in full in those ten languages: the introduction, the steps, the technical details, the worked examples, the use cases, the privacy note, the FAQ and the related-tool links. The new Aperture photo pages follow separately. Japanese, Chinese (Simplified and Traditional), Korean, Arabic, Hindi and Vietnamese are next. These translations were written with an AI model; native-speaker review is ongoing, and only reviewed languages are offered to search engines.',
    tags: ['improved'],
  },
  // MA26: the Android app's legal copy and the public account-deletion page.
  {
    id: '2026-11-03-mobile-legal',
    date: '2026-11-03',
    title: 'Privacy Policy and Terms now cover the Android app; new account deletion page',
    body: 'The Privacy Policy has a new Section 17 and the Terms a new Section 25 for the Media Manipulator app for Android: what the app collects (device and app information, a per-install identifier, app analytics you can turn off in Account, a push notification token if you allow notifications, and crash reports), the permissions it uses, and how to delete your account. Section 6 now says Firebase is also used in the app for push notifications and crash reports, and Section 8 names the two services. A new public page, Delete account, explains how to delete your account in the app, on the website or by email if you cannot sign in, and what is deleted and what is kept. All of it is available in all 18 languages.',
    tags: ['improved'],
    links: [
      { label: 'Privacy Policy', href: '/privacy-policy' },
      { label: 'Delete account', href: '/delete-account' },
    ],
  },
  // MM103: Aperture presets move to the account.
  {
    id: '2026-11-03-aperture-presets-account',
    date: '2026-11-03',
    title: 'Aperture presets now follow your account',
    body: 'Presets you save in Aperture are kept on your account when you are signed in, so a look you make on your laptop is there on your phone. You can see, rename and delete them under Account, Projects. You can keep 10 on Free, 100 on Premium and any number on Pro. If you already had presets saved in your browser, Aperture asks once whether to move them to your account; if you decline they stay in the browser. Without an account nothing changes: presets stay in your browser.',
    tags: ['new'],
    links: [
      { label: 'Open Aperture', href: '/tools/aperture' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MM100: Aperture's public face (the editor itself shipped over MM97-MM99).
  {
    id: '2026-11-03-aperture-beta',
    date: '2026-11-03',
    title: 'Aperture, a photo editor, is in beta',
    body: 'Aperture edits photos without changing the original. Every adjustment is a layer you can reorder, fade, mask or delete: exposure, contrast, highlights and shadows, white balance, curves, levels, color by range, color balance, black and white, split toning, LUTs, sharpening, noise reduction, vignette and more. Limit any layer to part of the photo with a gradient, a brush, a color range or an AI subject selection, straighten or fix perspective, heal spots, start from 18 built-in looks (including color pop, where everything turns gray except one color), and apply your edits to several photos at once. The preview runs in your browser; the file you export is rendered on our server from the original. Without an account one photo is kept in your browser; with one, projects stay on your account (5 on Free, 50 on Premium, unlimited on Pro). Each export counts as one everyday job and each heal as one AI job. A tutorial and a page for each adjustment are on the site.',
    tags: ['new'],
    links: [
      { label: 'Open Aperture', href: '/tools/aperture' },
      { label: 'Aperture tutorial', href: '/tutorials/aperture' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  // MA09: Sign in with Apple, Forgot password, account linking (Apple button ships behind
  // NEXT_PUBLIC_AUTH_APPLE_ENABLED; Mitch flips it after the Preview check).
  {
    id: '2026-11-01-sign-in-with-apple',
    date: '2026-11-01',
    title: 'Sign in with Apple, and reset a forgotten password',
    body: 'You can now create an account or sign in with your Apple Account, including Hide My Email. The sign-in window also has a Forgot password? link that emails you a reset link. If your email already has an account with another sign-in method, you can link the two.',
    tags: ['new'],
  },
  // MM92: the English copy left on Pricing, Account, Tools and Voices in every other language.
  {
    id: '2026-10-31-locale-copy-gaps',
    date: '2026-10-31',
    title: 'Pricing, Account, Tools and Voices now read entirely in your language',
    body: 'A translator pointed out that parts of the site were still in English in every other language. The "Pricing" link in the footer, most of the Account page (the History, Projects, Billing, Privacy & data and Profile tabs), the names and descriptions of 52 tools in the Tools catalog and the home-page grid, the "Also:" line that lists a tool\'s other names, the two voice-demo titles on the Voices page, and the browser-tab titles of the Pricing and Account pages are now translated in all 17 other languages. The status page also gained a new state: when your browser cannot reach the status service at all, it now says "Status unavailable" and keeps checking, instead of claiming the service is down.',
    tags: ['fixed'],
    links: [
      { label: 'Compare plans', href: '/pricing' },
      { label: 'All tools', href: '/tools' },
    ],
  },
  // MM90: model-run tools spend the AI allowance; higher AI limits; AI meter in the nav.
  {
    id: '2026-10-29-ai-allowance',
    date: '2026-10-29',
    title: 'AI tools now have their own, larger daily allowance',
    body: 'Every plan now has two separate daily allowances that add up: everyday jobs for conversions and the other standard tools, and AI jobs for the tools that run an AI model. Transcription, caption translation, AI upscaling, face blurring, text redaction, object removal, vocal isolation and removal, and frame interpolation now count as AI jobs, alongside restoration, document scan, summaries and voices; background removal, Clean Voice and background-noise removal stay everyday jobs. An AI job never uses up an everyday job, so Premium\'s 300 everyday jobs and 100 AI jobs are 400 jobs a day. The AI allowance is larger too: 3 a day without an account (was 1), 10 with a free account (was 5), 100 on Premium (was 60) and 200 on Pro (was 120). The top bar now shows the AI allowance next to the everyday one, so you can see both at a glance.',
    tags: ['improved'],
    links: [{ label: 'Compare plans', href: '/pricing' }],
  },
  // MM86: reviewed locales and translated tool bodies.
  {
    id: '2026-10-29-tool-pages-translated',
    date: '2026-10-29',
    title: 'Tool pages now fully translated in Ukrainian, Russian and German',
    body: 'The 24 most-used tool pages are now translated in full into Ukrainian, Russian and German: the introduction, the steps, the technical details, the worked examples, "When not to use this", the privacy note and the FAQ, not only the title. Until now those pages showed a translated title over English text. English, Ukrainian, Russian and German are the languages a native speaker has reviewed, so they are the ones we offer to search engines. The other 14 languages are still available from the language menu; their translations were written with an AI model, and native-speaker review is ongoing, so search engines are asked not to index them until each one is reviewed. Where a translated Privacy Policy or Terms differs from the English text, the English version applies.',
    tags: ['improved'],
    links: [{ label: 'Compress Image', href: '/tools/compress-image' }],
  },
  // MM84: the copy bar, aliases and the catalog review mode.
  {
    id: '2026-10-29-tool-pages-rewritten',
    date: '2026-10-29',
    title: 'Rewrote the most-used tool pages with worked examples and tool-specific privacy notes',
    body: 'The 24 most-used tool pages, from Compress Video and Remove EXIF Metadata to the AI restoration, transcription and vocal-removal tools, have been rewritten from the code that runs them. Each now has two worked examples with real numbers (what goes in, the settings, what comes out and what decides the time), a "When not to use this" paragraph, technical details that name the actual commands and models, and a privacy note that says what that tool does with your file. Several pages that were the same tool under another name (MP4 Trimmer, Video Cutter, Video to GIF, JPG Converter and others) now point to their main page, and the catalog lists the main tools first with the rest in a collapsible list per category; search still finds every tool, including by its other names.',
    tags: ['improved'],
    links: [{ label: 'Browse the tools', href: '/tools' }],
  },
  // MM88: mobile polish and home first-load.
  {
    id: '2026-10-28-faster-first-load',
    date: '2026-10-28',
    title: 'Faster first load and a smaller cookie bar on phones',
    body: 'The home page now loads about 13 % less JavaScript: the result viewer and the file preview are fetched when you pick a file, not before, and they are ready by the time your result is. On a phone the cookie bar is now a two-line strip with Decline and Accept side by side (the same size, as before), instead of covering almost half the screen. The buttons in the top bar are easier to tap, the language menu opens on the correct side in Arabic and Hebrew, and keyboard users get a "Skip to content" link. Tool pages show their upload area straight away, in your language, instead of a loading box.',
    tags: ['improved'],
  },
  // MM85: contact page and a named founder.
  {
    id: '2026-10-28-contact-and-founder',
    date: '2026-10-28',
    title: 'New contact page; who makes Media Manipulator',
    body: 'There is now a contact page with a short form and our two addresses: support@media-manipulator.com for help, bugs and billing, and privacy@media-manipulator.com for privacy and data requests. A person reads every message and we usually reply within two business days; the form gives you a reference you can quote. The About page now says who builds the site: Mitchell Wintrow, its founder and sole engineer, with CreaTV Ltd. as the operating company. Tutorials show who wrote them and when they were last updated, and the home page explains what each group of tools does and what we deliberately leave out.',
    tags: ['new', 'improved'],
    links: [
      { label: 'Contact', href: '/contact' },
      { label: 'About', href: '/about' },
    ],
  },
  // MM87: the advertising disclosures Google's AdSense policies require.
  {
    id: '2026-10-28-privacy-advertising-cookies',
    date: '2026-10-28',
    title: 'Privacy policy: advertising cookie disclosures and opt-out links',
    body: 'The Privacy Policy has a new section 5.1 on advertising cookies and Google AdSense. It explains that Google, as a third-party vendor, uses cookies to serve ads based on your visits to this and other sites; that until you allow advertising Google serves only non-personalised ads; that visitors in the EEA, the UK and Switzerland see Google\'s own consent message while our cookie bar covers analytics only; and it links to Google Ads Settings, aboutads.info, youronlinechoices.eu and Google\'s page on how it uses information from sites that use its services. Section 1.5 lists the advertising identifiers Google\'s script may set. Ads are shown only to visitors without an account and to free accounts; Premium and Pro never see them. The pricing FAQ now also says there are never more than two ads on a page, never over the tools, and never on the home, pricing, account or legal pages.',
    tags: ['improved'],
    links: [
      { label: 'Read the Privacy Policy', href: '/privacy-policy' },
      { label: 'See plans', href: '/pricing' },
    ],
  },
  // MM82: AdSense loader under Consent Mode, advertising switch, consent bar fix.
  {
    id: '2026-10-28-ads-tool-pages',
    date: '2026-10-28',
    title: 'Ads are switching on for free and anonymous visitors on tool pages',
    body: 'Ads are switching on for free and anonymous visitors on tool pages; Premium and Pro never see them. At most one ad appears on a tool page, well below the tool itself, and never on the home page, the tools list, pricing, your account or the legal pages. Google\'s ad script only loads on pages that can show an ad, with every consent signal denied until you choose, so ads are not personalised unless you allow it. Outside Europe you can now turn personalised ads on or off under "Cookie settings" in the footer; in Europe, the UK and Switzerland Google\'s own consent message asks about ads, and our bar still asks only about analytics.',
    tags: ['new', 'improved'],
  },
  // MM81: vocal stems follow the input's format; Download as MP3 for older WAV results.
  {
    id: '2026-10-28-stem-format',
    date: '2026-10-28',
    title: 'Vocal removal now returns MP3 for MP3 files — up to 10× smaller',
    body: 'Removing or isolating vocals used to always return a WAV file, so a long MP3 could come back more than ten times its original size: an 87-minute song became an 880 MB WAV. Now the result comes back in the same format as your file: an MP3 stays an MP3 (at 320 kbps, so the separation adds no audible loss of its own), and a lossless file such as WAV, FLAC or AIFF comes back as FLAC, which is still lossless and about half the size of WAV. A new Output format menu lets you pick MP3, FLAC or WAV instead, and shows the estimated size of each before you start; WAV warns you when it would be over 500 MB. If you already have a large WAV result, a Download as MP3 button converts it on our server. It is free and never counts as an AI job.',
    tags: ['improved', 'new'],
    links: [
      { label: 'Remove vocals', href: '/tools/remove-vocals-from-song' },
      { label: 'Isolate vocals', href: '/tools/isolate-vocals-from-song' },
    ],
  },
  // MM80: large results download through the browser's download manager.
  {
    id: '2026-10-28-large-downloads',
    date: '2026-10-28',
    title: 'Large results now download reliably, with clear feedback',
    body: 'Downloading a very large result, such as the vocal or instrumental track of a long recording, could sit on a spinner and never produce a file. Downloads now go straight to your browser\'s own download manager, so even files close to a gigabyte arrive with the browser\'s progress bar and can be paused and resumed. The Download button says "Preparing download…" while it gets ready, then a line under it confirms that the download has started, with the file size. If something goes wrong you see why, with a Try again button. Downloading a result again never runs the job again and never uses up an operation.',
    tags: ['fixed', 'improved'],
  },
  // MM79: Darkroom voiceover from a saved or preset voice.
  {
    id: '2026-10-28-darkroom-voiceover',
    date: '2026-10-28',
    title: 'Generate a voiceover from a saved voice inside Darkroom',
    body: 'Darkroom\'s media bin has a new Generate voiceover button next to the microphone. Type a script, pick one of your saved voices or a preset voice and a language, and the voiceover is rendered on our own servers, added to the project as an audio clip and placed at the playhead, just like a recorded voiceover. Saved voices need you to be signed in; the preset voices work for everyone. Each voiceover counts as one AI job, a failed one is not counted, and the length of text per request depends on your plan. The button only appears when the voice engine is available.',
    tags: ['new'],
    links: [
      { label: 'Open Darkroom', href: '/tools/content-studio' },
      { label: 'Clone your voice', href: '/tools/voice-cloning' },
    ],
  },
  // MM75: video and audio summaries (the MM74 pipeline).
  {
    id: '2026-10-28-video-summaries',
    date: '2026-10-28',
    title: 'AI summaries of videos and recordings, with chapters you can click',
    body: 'Summarize video now writes a real summary: a title, a few sentences, chapters with start and end times, the topics, and the text that appears on screen, plus short notes on the picture and the speech. Click a chapter to jump to that moment in your file, copy the whole summary as Markdown, or download it as Markdown or JSON. The new Summarize audio page does the same for podcasts, interviews and voice memos. Pick the language the summary is written in, or keep the language that is spoken. Whisper transcribes the speech, a vision model looks at frames chosen where the picture changes, and a language model writes the summary, all on our own GPU servers; nothing is sent to a third-party AI. Summaries need a free account and count as one AI job; a failed job is not counted. Signed-in history now labels a summary with its title.',
    tags: ['new'],
    links: [
      { label: 'Summarize a video', href: '/tools/summarize-video' },
      { label: 'Summarize audio', href: '/tools/summarize-audio' },
    ],
  },
  // MM78: voices (clone, design, change a voice).
  {
    id: '2026-10-28-voices',
    date: '2026-10-28',
    title: 'Voices: clone your voice, design a new one, change the voice of a recording',
    body: 'Three new voice tools run on open models on our own servers. Voice cloning makes a voice from 5 to 60 seconds of your own speech and reads any text with it in 23 languages, with an emotion control. The voice designer turns a written description into free previews (three per description an hour) and keeps the one you like. The voice changer shifts the pitch and character of a recording instantly, or converts it to one of your saved voices or a preset voice with AI, and lets you compare before and after. Saving a voice needs an account and a confirmation that the voice is yours or that you have the speaker\'s permission; the number of saved voices, the length of text per request and conversion depend on your plan. Speech made with a saved or preset voice, and converted recordings, carry an inaudible watermark; shifted audio does not. Nothing you record is used to train any model, and you can delete a voice at any time from Account, Voices. A voice will not be a perfect copy of anyone, and the first request after a quiet period can take up to 20 seconds while the engine loads. The Privacy Policy (new section 1.10) and the Terms (new section 8.11) cover voices.',
    tags: ['new'],
    links: [
      { label: 'Clone your voice', href: '/tools/voice-cloning' },
      { label: 'Design a voice', href: '/tools/voice-designer' },
      { label: 'Change a voice', href: '/tools/voice-changer' },
    ],
  },
  {
    id: '2026-10-28-tools-catalog',
    date: '2026-10-28',
    title: 'The Tools page now lists every tool, with search',
    body: 'The Tools page is now a full catalog of more than a hundred tools, with a search box and category tabs, instead of the short list it showed before. The Audio section is back, and features that until now were only reachable inside the home-page converter have their own pages: change video speed, reverse, flip and stabilise video, change the frame rate, adjust brightness and colour, convert to HEVC; convert audio to WAV, FLAC, OGG, M4A or Opus, change audio speed or pitch, normalise, adjust volume, equalise, add reverb, trim and transcribe audio; add text to an image, crop, rotate, sharpen, blur, apply filters and edit image metadata; generate VTT captions; and a metadata inspector for any file. Each page opens its form on the setting it is about.',
    tags: ['new', 'improved'],
    links: [{ label: 'Browse all tools', href: '/tools' }],
  },
  {
    id: '2026-10-28-failed-jobs-not-counted',
    date: '2026-10-28',
    title: 'Failed and refused jobs no longer count against your daily allowance',
    body: 'A job that the server refuses (a file over your plan\'s size or length limit, an unsupported type) or that fails while processing no longer uses up one of your daily operations; the allowance is given back and the meter updates. Separately, an audio file with embedded cover art (for example an MP3 saved from a video) was being treated as a 90,000 fps video and rejected; cover art is now recognised as a picture and the audio converts normally.',
    tags: ['fixed'],
  },
  {
    id: '2026-10-27-18-languages',
    date: '2026-10-27',
    title: 'Now in 18 languages',
    body: 'Media Manipulator is now available in 18 languages. New since this month: French, Italian, Japanese, Simplified and Traditional Chinese, Korean, Arabic (right to left), Hindi, European and Brazilian Portuguese, Vietnamese, and Latin-American Spanish alongside the Spanish of Spain. Pick a language from the selector in the header; each one has its own address, such as /fr or /es-mx. The new translations were written with an AI model, and native-speaker review is ongoing, so some wording may still change. Where a translated Privacy Policy or Terms differs from the English text, the English version applies.',
    tags: ['new'],
  },
  {
    id: '2026-10-26-prices-in-euros',
    date: '2026-10-26',
    title: 'Prices in euros for European visitors, switchable any time',
    body: 'Visitors in Europe now see prices in euros: Premium is €8 a month or €80 a year and Pro is €15 or €150, the same numbers as in US dollars. Anyone can switch between USD and EUR on the pricing page, on the Billing tab and in the upgrade prompts, and the choice is remembered. A subscription keeps the currency it was bought in, and no tax is added on top.',
    tags: ['new'],
    links: [{ label: 'Compare plans', href: '/pricing' }],
  },
  {
    id: '2026-10-26-motion-pro-video',
    date: '2026-10-26',
    title: 'Motion: MP4, WebM and PNG sequence exports on Pro',
    body: 'Pro now includes video exports in Motion: MP4, WebM and PNG sequences, up to 4K at 60 fps and 60 seconds, with 150 Motion exports a day. The export dialog marks each format your plan does not include with a lock and names the plan that does, with one button to sign in or upgrade. Exports are still made in your browser.',
    tags: ['new', 'improved'],
    links: [
      { label: 'Open Motion', href: '/tools/motion' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  {
    id: '2026-10-26-motion-beta',
    date: '2026-10-26',
    title: 'Motion (beta): animate SVG in your browser',
    body: 'Motion is a new SVG animation editor. Import an SVG or Lottie file, or draw with the shape, pen and text tools, then animate position, scale, rotation, opacity, colour and stroke on a keyframe timeline with easing presets, custom curves and holds. One-click animators add stroke draw-on, motion paths, shape morphs, gradient, mask and blur animation. Export a static SVG for free, or an animated SVG, Lottie JSON, a React component, a JavaScript or TypeScript module, a Flutter widget or a GIF. Every export is made in your browser. Animated exports count toward a daily Motion allowance that depends on your plan, and the tool page shows which formats each plan includes. Projects stay in your browser, or in your account when you are signed in. The Privacy Policy and Terms have a short Motion addition.',
    tags: ['new'],
    links: [
      { label: 'Open Motion', href: '/tools/motion' },
      { label: 'Compare plans', href: '/pricing' },
    ],
  },
  {
    id: '2026-10-26-darkroom-rebuild-previews',
    date: '2026-10-26',
    title: 'Faster seeking for clips you imported earlier',
    body: 'Video clips imported before today now seek as quickly in the Darkroom preview as new ones, without importing them again. The media bin shows how many clips have an older preview: choose Rebuild to re-encode all of them from the original files, or pick Rebuild preview from a single clip\'s menu. You can keep editing while they rebuild, and each clip switches to its new preview when it is ready. Your edit and your exports are not changed.',
    tags: ['improved'],
    links: [{ label: 'Open Darkroom', href: '/tools/content-studio' }],
  },
  {
    id: '2026-10-26-darkroom-smoother-playback',
    date: '2026-10-26',
    title: 'Smoother Darkroom playback',
    body: 'Darkroom preview no longer freezes on a frame while the audio keeps playing. Before, a slow connection could leave the picture stuck for seconds, or until you paused and pressed play again. Now the music and dialogue set the pace, the picture catches up on its own, and the next clip starts loading before the cut. Video imported from today seeks faster in the preview. To speed up seeking on a clip imported earlier, import it again.',
    tags: ['fixed', 'improved'],
    links: [{ label: 'Open Darkroom', href: '/tools/content-studio' }],
  },
  {
    id: '2026-10-25-media-manipulator-pro',
    date: '2026-10-25',
    title: 'Media Manipulator Pro',
    body: 'A new plan above Premium: $15 a month or $150 a year. Pro raises the daily allowance for operations, AI jobs and Darkroom exports, keeps Premium\'s file size, length and resolution limits, and comes with the largest Motion allowance when Motion arrives. The pricing page now compares Free, Premium and Pro side by side. Premium subscribers can upgrade from the Billing tab and pay only the prorated difference, with the same renewal date; moving back to Premium happens at the end of the paid period. The 14-day refund on a first payment applies to both plans.',
    tags: ['new'],
    links: [{ label: 'Compare plans', href: '/pricing' }],
  },
  {
    id: '2026-10-24-share-links',
    date: '2026-10-24',
    title: 'Share a result with a link',
    body: 'Use Share on a finished result to copy a private link anyone can open to view and download it, with no account needed. Links last 72 hours by default and never longer than the file itself is kept. You can revoke them any time from your history. Metadata reports and Darkroom projects cannot be shared.',
    tags: ['new'],
  },
  {
    id: '2026-10-24-email-preferences',
    date: '2026-10-24',
    title: 'Email preferences in your profile',
    body: 'Signed-in accounts now have email toggles in Profile: one for AI job finished notices and one for expiry reminders. The choices are saved with your account and take effect once email sending is switched on; nothing is being sent yet.',
    tags: ['new'],
  },
  {
    id: '2026-10-24-account-tour',
    date: '2026-10-24',
    title: 'A short tour for new accounts',
    body: 'New accounts get a brief walkthrough covering History, Darkroom projects and your retention choice. You can skip it, and replay it any time from Profile.',
    tags: ['new'],
  },
  {
    id: '2026-10-24-upgrade-prompts',
    date: '2026-10-24',
    title: 'Clearer limit and upgrade messages',
    body: 'When you reach a daily limit, a file-size cap or a resolution cap, the message now says which one it was and what Premium changes. A small chip shows how many jobs you have left today.',
    tags: ['improved'],
    links: [{ label: 'Plans and limits', href: '/pricing' }],
  },
  {
    id: '2026-10-24-guest-recent',
    date: '2026-10-24',
    title: 'Recent results for guests',
    body: 'Without an account, your last results now appear in a Recent strip on the tool page. They are kept in your browser for 24 hours, up to 20 items, and move to your account history if you sign in.',
    tags: ['new'],
  },
  {
    id: '2026-10-24-presets-and-ai-tools',
    date: '2026-10-24',
    title: 'Tool presets and seven new AI tools',
    body: 'Tool pages now open with the right task already selected. Seven new AI tools have their own pages: AI image upscaler, blur faces in photo, redact text in image, remove object from photo, clean voice audio, remove background noise, and remove vocals from song.',
    tags: ['new', 'improved'],
    links: [{ label: 'Browse tools', href: '/tools' }],
  },
  {
    id: '2026-10-23-retention-and-account',
    date: '2026-10-23',
    title: 'You choose how long results are kept',
    body: 'Signed-in accounts can set retention from 24 hours to 2 years. The account page now has tabs for Overview, History, Projects, Billing, Privacy & data and Profile, with an export of your data and a way to delete your account.',
    tags: ['new'],
  },
  {
    id: '2026-10-23-premium',
    date: '2026-10-23',
    title: 'Premium with Stripe',
    body: 'Premium is available monthly or yearly through Stripe checkout. It removes ads and raises daily operations, file size, video length and output resolution. Manage or cancel from the account page.',
    tags: ['new'],
    links: [{ label: 'Plans and pricing', href: '/pricing' }],
  },
  {
    id: '2026-10-23-darkroom-images',
    date: '2026-10-23',
    title: 'Still images in Darkroom',
    body: 'Darkroom now accepts still images, including JPG, PNG, WebP and HEIC, as clips on the timeline alongside video and audio.',
    tags: ['new'],
    links: [{ label: 'Open Darkroom', href: '/tools/content-studio' }],
  },
  {
    id: '2026-10-23-metadata-inspector',
    date: '2026-10-23',
    title: 'Metadata inspector',
    body: 'Inspect the metadata embedded in an image, video or audio file, with a plain-language description for each tag. The inspector reads the file without altering it.',
    tags: ['new'],
    links: [{ label: 'Remove EXIF metadata', href: '/tools/remove-exif-metadata' }],
  },
  {
    id: '2026-10-23-result-viewers',
    date: '2026-10-23',
    title: 'Result viewers and compare',
    body: 'Results open in a built-in viewer instead of a plain download link. Compare original and result with a wipe slider, side by side or a toggle, for images, video and audio, and read transcripts and captions in the viewer.',
    tags: ['new', 'improved'],
  },
];
