/**
 * MM203: the English body of the recorder page (`/tools/recorder`, `?mode=screen|camera|audio`).
 * One page with three modes, never three pages. It starts hidden: the slug is not in
 * content/reviewAllowlist.ts, so it is `noindex, nofollow` and out of the sitemap until Mitch
 * has read it and asks for it to be indexed.
 *
 * Copy rules: no plan number or price (each tool's own limits apply once a file is sent on);
 * browser facts as read on 2026-12-10 (MDN browser-compat-data, WebKit's Safari 18.4 notes,
 * Mozilla bugs 1631143 and 1283464); the time limit and file sizes from the MM203 measurement.
 */
import type { ToolPageContent } from '@/content/toolPages';
import { privacyNoteFor } from '@/content/toolPrivacy';

export const RECORDER_PAGE_WRITTEN = '2026-12-10';

export const RECORDER_PAGE: Omit<ToolPageContent, 'lastReviewed' | 'aliasOf'> = {
  slug: 'recorder',
  name: 'Screen, Camera and Audio Recorder',
  h1: 'Record Your Screen, Camera or Microphone in the Browser',
  tagline:
    'Record a screen, window or tab, your webcam, or just your voice, play it back and scrub through it, then download it or send it straight to Darkroom, the trimmer, the compressor or a transcriber.',
  metaTitle: 'Online Screen Recorder, Webcam and Voice Recorder | Media Manipulator',
  metaDescription:
    'Record your screen, webcam or microphone in your browser with nothing uploaded. Scrub the result, download it, or open it in a video editor, trimmer or transcriber.',
  ogTitle: 'Record Your Screen, Camera or Microphone',
  ogDescription:
    'A recorder that works in the browser: screen with microphone and tab sound, webcam, or voice only. The file stays on your computer until you choose what to do with it.',
  category: 'video',
  embed: {
    defaultMediaKind: 'video',
    defaultTask: 'screen_recorder',
    title: 'Record',
    description:
      'Choose Screen, Camera or Microphone, press Record and allow what the browser asks for. When you stop, play the recording back, download it, or send it to another tool.',
  },
  intro:
    'This recorder captures your screen, your camera or your microphone with the browser\'s own recording engine, so the file is made on your computer and nothing is uploaded while you record. Screen mode can add your microphone and, in Chrome and Edge, the sound of the tab you share. When you stop, the file is tidied so that players know its length and can jump to any point, and you can watch it back before deciding what to do. Download it, or hand it to Darkroom to edit, to the trimmer to cut the ends, to the compressor to make it smaller, or to a transcriber to get the words as text. Only that last step uploads anything, and it goes through the chosen tool exactly as if you had picked the file yourself.',
  whatItDoes: [
    'Records a whole screen, one window or one browser tab, chosen in the browser\'s own share dialog, with your microphone added if you want it.',
    'Records the shared tab\'s sound in Chrome and Edge, and the whole computer\'s sound when you share a screen on Windows or ChromeOS, mixed with the microphone into one track.',
    'Records your webcam with or without the microphone, or the microphone alone for a voice note, an interview or a voiceover.',
    'Shows a running clock against the time limit, a live microphone level, and a countdown during the last minute before the recording stops by itself.',
    'Rewrites the finished file\'s container (without touching the picture or the sound) so it has a stated length and seek points, then plays it back with a scrub bar.',
    'Keeps each second of the recording in the browser\'s storage while you record, so if the page crashes or the tab closes, the next visit offers what was captured.',
  ],
  flowSteps: [
    { title: 'Pick what to record', description: 'Screen, Camera or Microphone. Screen and Camera can add the microphone; Screen can add the tab\'s sound where the browser allows it.' },
    { title: 'Press Record', description: 'Only now does the browser ask for permission. For the screen it opens its share dialog, where you choose a screen, a window or a tab.' },
    { title: 'Record and stop', description: 'Stop from the page or from the browser\'s Stop sharing bar. Near the limit a countdown appears, and the recording ends on its own at the limit.' },
    { title: 'Check it', description: 'The file gets a length and seek points, then plays back in the page so you can scrub to any moment.' },
    { title: 'Keep it or send it on', description: 'Download it, or open it in Darkroom, the trimmer, the compressor or a transcriber with the file already chosen.' },
  ],
  advancedDetails: [
    'The browser\'s MediaRecorder writes the file in one-second pieces. Chrome, Edge, Firefox and Safari 18.4 or later write WebM (VP8 or VP9 video, Opus sound); older Safari writes MP4 (H.264 video, AAC sound). Video is capped at 2.5 Mbit/s and sound at 128 kbit/s, which keeps a 1080p screen recording between a few and about twenty megabytes per minute depending on how much moves.',
    'A recorder\'s live file has no length in its header and no index of where each second starts, so players show no duration and cannot seek. When you stop, the open-source Mediabunny library copies every packet into a new WebM or MP4 container that states the length and carries the index (WebM Cues and SeekHead, or an MP4 sample table). Nothing is decoded or re-encoded, so the picture and the sound are bit-for-bit the same; on a recent laptop a 79 MB file took under a quarter of a second in our test.',
    'Screen and camera recordings stop at 30 minutes and microphone recordings at 60 minutes. We measured the browser\'s memory while recording at these rates and chose the limits so that a laptop with 8 GB of memory stays comfortable, including in browsers that keep the whole recording in memory until you stop.',
    'Each one-second piece is also written to the browser\'s IndexedDB storage as it arrives (the writes took about 1 ms each, at most 18 ms, in our test). The copy is deleted as soon as the finished recording is in the page. After a crash it is offered on your next visit to the recorder, as the unbroken run of pieces from the start, and forgotten after seven days.',
    'Sending to another tool stores the file in a separate browser store for that one tool and opens its page, which takes it exactly once. A hand-off that is not collected within ten minutes is dropped. The tool then uploads the file through its normal upload, with its own file-size and length limits.',
  ],
  whyItMatters: [
    'Most edits start with a recording, and a recorder that needs an install or an account is one more step between you and the edit. Here the recording is one click from the tool that finishes it.',
    'A browser recording without a length or seek points looks broken in many players and editors. Fixing the container before you download means the file behaves like any other video.',
    'Nothing about the recording leaves your computer unless you decide to send it, which matters when the screen shows mail, documents or a client\'s work.',
  ],
  useCases: [
    { title: 'Software walkthroughs', description: 'Record a window with your narration, trim the false start, then compress it for a ticket or a chat message.' },
    { title: 'Talking-head clips', description: 'Record yourself on the webcam and finish the clip in Darkroom with captions and music.' },
    { title: 'Interviews and voice notes', description: 'Record the microphone for up to an hour and send the file to the audio transcriber for a text version.' },
    { title: 'Bug reports', description: 'Capture the tab where something goes wrong, with its sound, and download a file the developer can scrub through.' },
  ],
  workedExamples: [
    {
      title: 'A 10-minute slide walkthrough with narration',
      body: 'Screen mode, one browser tab shared at 1920 x 1080 with the microphone on. Slides change every few seconds, so the WebM comes out at roughly 3 to 5 MB per minute, about 30 to 50 MB in all. Stopping takes about a second while the container is rewritten; the playback shows 10:00 and seeks instantly. Trim then opens with the file chosen, and the trimmer\'s lossless cut keeps the quality.',
    },
    {
      title: 'A 45-minute interview on the microphone',
      body: 'Microphone mode records Opus at 128 kbit/s, close to 1 MB per minute, so 45 minutes is about 43 MB. The countdown never appears (the limit is 60 minutes). Transcribe opens the audio transcriber with the file chosen; the upload and the transcription then follow that tool\'s usual rules.',
    },
  ],
  whenNotToUse:
    'Do not use this for recordings longer than the limit (30 minutes of screen or camera, 60 of sound): split the session into parts instead, or use a desktop recorder such as OBS Studio, which writes straight to disk. On a phone, screen recording is usually not offered to web pages at all; use the phone\'s own screen recorder and upload the file to the tool you need. And it does not draw on the screen, put your camera in a corner of a screen recording, or highlight the cursor.',
  whyMediaManipulator: [
    'The recording is made and kept in your browser; nothing reaches our servers until you send it on.',
    'Recording spends no part of any daily allowance; only the tool you send the file to counts its own work.',
    'The file is made seekable before you download it, without re-encoding, so you keep the quality the browser recorded.',
    'One click takes the recording into Darkroom, the trimmer, the compressor or a transcriber, already chosen.',
  ],
  privacyNote: privacyNoteFor(
    'video',
    'A recording is made and kept in your browser, and nothing about it reaches our servers until you send it to Darkroom, the trimmer, the compressor or a transcriber; from then on it is handled like any other upload to that tool, and the analytics never include the file, its name, a window title or a device name.',
  ),
  faq: [
    {
      question: 'Is anything uploaded while I record?',
      answer:
        'No. The browser records to memory and to its own storage on your computer. A file is uploaded only when you press one of the send buttons, and then only to the tool you chose. If you just download it, nothing is sent at all.',
    },
    {
      question: 'Can it record the sound from my computer or a tab?',
      answer:
        'In Chrome and Edge, yes: tick the option to share the tab\'s audio in the browser\'s share dialog. When you share a whole screen on Windows or ChromeOS they can also share the system\'s sound. Firefox and Safari do not offer this to web pages, so there you can add only the microphone.',
    },
    {
      question: 'Why is there no Screen option on my phone?',
      answer:
        'Android browsers do not let web pages capture the screen, and the page only offers modes the browser actually supports. Camera and Microphone still work. For a phone screen recording, use the phone\'s built-in recorder and upload the file to the tool you need.',
    },
    {
      question: 'What format is the file?',
      answer:
        'WebM in Chrome, Edge, Firefox and Safari 18.4 or later, with VP8 or VP9 video and Opus sound; MP4 with H.264 and AAC in older Safari. Darkroom, the trimmer, the compressor and the transcribers accept both. If you need MP4 from a WebM recording, send it to Compress or open it in Darkroom and export MP4.',
    },
    {
      question: 'How long can a recording be?',
      answer:
        'Thirty minutes for screen and camera, sixty for the microphone. The page shows the limit before you start, counts down during the last minute and stops by itself at the limit, keeping everything recorded up to then.',
    },
    {
      question: 'What happens if the tab crashes mid-recording?',
      answer:
        'Each second is saved in the browser as it is recorded. Open the recorder again in the same browser and it offers the interrupted recording, fixed up so it plays and seeks. Choose Keep it to get it back or Discard it to forget it. It is offered for seven days.',
    },
    {
      question: 'Why ask for permission only when I press Record?',
      answer:
        'So that opening the page never turns on a camera or a microphone. If you refuse, or the system blocks the browser, the page explains how to allow it in the browser you are using, including the macOS Screen & System Audio Recording setting.',
    },
  ],
  related: [
    { label: 'Darkroom', to: '/tools/content-studio', description: 'Edit the recording on a timeline with captions, titles and music.' },
    { label: 'Video trimmer', to: '/tools/video-trimmer', description: 'Cut the start and end of a screen or camera recording without re-encoding.' },
    { label: 'Compress video', to: '/tools/compress-video', description: 'Make a long recording small enough to send.' },
    { label: 'Transcribe video', to: '/tools/transcribe-video', description: 'Turn what was said in a recording into captions or text.' },
    { label: 'Extract audio from video', to: '/tools/extract-audio-from-video', description: 'Keep only the narration of a screen recording as an audio file.' },
  ],
  primaryKeyword: 'online screen recorder',
  secondaryKeywords: [
    'screen recorder with audio',
    'record screen and webcam online',
    'webcam recorder online',
    'online voice recorder',
    'record browser tab with sound',
    'screen recorder no download',
    'record screen in Chrome',
  ],
};
