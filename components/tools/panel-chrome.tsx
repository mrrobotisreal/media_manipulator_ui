import * as React from 'react';
import Link from 'next/link';
import {
  FileText,
  Image as ImageIcon,
  Info,
  Music,
  Sparkles,
  Upload,
  Video as VideoIcon,
} from 'lucide-react';

import { Panel } from '@/components/darkroom/panel';
import { cn } from '@/lib/utils';
import type { EmbedPreset } from '@/content/toolPages';
import type { EmbeddedMediaKind, EmbeddedTask } from '@/components/embedded-tool-panel';
import type { UsageMetric } from '@/lib/auth/accountApi';
import { quotaMetricForTask } from '@/lib/auth/quotaMetric';
import { lengthKindForAccept, splitAtRetention, type UploadLengthKind } from '@/lib/auth/uploadLimitsCopy';

/**
 * MM88: the static chrome of the embedded tool panel, shared by the live panel
 * (`components/embedded-tool-panel.tsx`, client-only) and its server-rendered shell
 * (`components/tools/tool-panel-shell.tsx`, the `next/dynamic` loading state).
 *
 * Both render the same section, intro, quota-chip slot, format box, dropzone and footer
 * from these pieces and these class strings, so when the island hydrates nothing moves:
 * the shell is the panel's empty state with the file picker disabled. Presentational
 * only: no hooks, no i18n; callers pass already-translated text.
 */

export const ACCEPT_MAP: Record<EmbeddedMediaKind, string> = {
  image: 'image/*',
  video: 'video/*',
  audio: 'audio/*',
  // PDF kind also accepts images so the pdf-converter hub can take either
  // direction (PDF -> image or image -> PDF).
  pdf: 'application/pdf,image/*',
};

export const ICON_MAP: Record<EmbeddedMediaKind, React.ReactNode> = {
  image: <ImageIcon className="w-5 h-5" />,
  video: <VideoIcon className="w-5 h-5" />,
  audio: <Music className="w-5 h-5" />,
  pdf: <FileText className="w-5 h-5" />,
};

export const DEFAULT_TITLES: Record<EmbeddedMediaKind, string> = {
  image: 'Try the image converter',
  video: 'Try the video converter',
  audio: 'Try the audio converter',
  pdf: 'Try the PDF converter',
};

export const DEFAULT_DESCRIPTIONS: Record<EmbeddedMediaKind, string> = {
  image:
    'Upload an image and pick a format. The same converter as the homepage — no signup required.',
  video:
    'Upload a video to convert, compress, or trim. The same converter as the homepage — no signup required.',
  audio:
    'Upload an audio file to convert or compress. The same converter as the homepage — no signup required.',
  pdf:
    'Upload a PDF to convert to images, or an image to turn into a PDF. No signup required.',
};

export const SPECIALIZED_PANEL_TASKS: Partial<Record<EmbeddedTask, true>> = {
  inspect_metadata: true,
  audio_waveform: true,
  extract_audio: true,
  extract_video_only: true,
  extract_frames: true,
  caption_translator: true,
  stitch_audio_to_video: true,
  // Video-to-audio pages output audio, not video, so they reuse the
  // specialized extract-audio flow rather than the video converter.
  mp4_to_mp3: true,
  video_to_mp3: true,
  // Video utility pages (batch 2) each render a focused panel instead of the
  // full advanced video form.
  video_compressor: true,
  compress_mp4: true,
  video_trimmer: true,
  mp4_trimmer: true,
  video_cutter: true,
  cut_video_online: true,
  crop_video: true,
  resize_video: true,
  rotate_video: true,
  remove_audio_from_video: true,
  // MM75: both summary pages render the summarize panel.
  summarize_video: true,
  summarize_audio: true,
  // MM78 voices.
  voice_clone: true,
  voice_design: true,
  voice_convert: true,
};

/** The subset of the panel's props that decides its static chrome. */
export interface PanelChromeInput {
  defaultMediaKind: EmbeddedMediaKind;
  defaultTask?: EmbeddedTask;
  preset?: EmbedPreset;
  title?: string;
  description?: string;
  acceptOverride?: string;
  allowedInputFormats?: string[];
  defaultOutputFormat?: string;
  lockedInputFormat?: string;
  lockedOutputFormat?: string;
  defaultVideoOutputFormat?: string;
  lockedVideoOutputFormat?: string;
  defaultExtractAudioFormat?: string;
  lockedExtractAudioFormat?: string;
  transcribeMode?: boolean;
}

export interface PanelChrome {
  accept: string;
  heading: string;
  subheading: string;
  /** A single "output is locked" value, regardless of media kind. */
  lockedOutputDisplay: string | undefined;
  /** Shown only when the output is not locked, so the two chips never repeat a format. */
  recommendedFormat: string | undefined;
  /** The focused panel this page renders instead of the generic dropzone + form, if any. */
  specializedPanel: EmbeddedTask | null;
  /**
   * Whether the panel shows its own quota chip. False when the focused panel renders one
   * beside its own upload box (`panelHasOwnChip`), so a page never shows two (MM177).
   */
  showQuotaChip: boolean;
}

/**
 * MM78/MM75: the voice panels and the summarize panel render their own quota chip. The
 * summarize panel does it through SpecializedToolShell, and only once it can run.
 */
const OWN_CHIP_PANELS: Partial<Record<EmbeddedTask, true>> = {
  voice_clone: true,
  voice_design: true,
  voice_convert: true,
  summarize_video: true,
  summarize_audio: true,
};

/**
 * MM177 decision 1: the focused panels that render their own quota chip next to their own
 * upload box: every SpecializedToolShell panel (`SPECIALIZED_DROPZONES`, plus summarize)
 * and the voice panels. The embedded panel drops its chip for these, so the page says
 * "N of N … left today" once. The metadata inspector, caption translator and stitch panels
 * have no chip of their own and keep the panel's.
 */
export function panelHasOwnChip(task: EmbeddedTask | null | undefined): boolean {
  if (!task) return false;
  return Boolean(OWN_CHIP_PANELS[task] || SPECIALIZED_DROPZONES[task]);
}

export function describePanelChrome(p: PanelChromeInput): PanelChrome {
  const lockedOutputDisplay =
    p.lockedOutputFormat || p.lockedVideoOutputFormat || p.lockedExtractAudioFormat;
  const recommendedFormat = lockedOutputDisplay
    ? undefined
    : p.defaultOutputFormat || p.defaultVideoOutputFormat || p.defaultExtractAudioFormat;
  // A `panel: 'video_compressor'` preset selects the focused compressor panel
  // even when the page's defaultTask is the generic compress_video.
  const specializedPanel: EmbeddedTask | null =
    p.preset && p.preset.kind === 'video' && 'panel' in p.preset
      ? p.preset.panel
      : p.defaultTask && SPECIALIZED_PANEL_TASKS[p.defaultTask]
        ? p.defaultTask
        : null;
  return {
    accept: p.acceptOverride || ACCEPT_MAP[p.defaultMediaKind],
    heading: p.title || DEFAULT_TITLES[p.defaultMediaKind],
    subheading: p.description || DEFAULT_DESCRIPTIONS[p.defaultMediaKind],
    lockedOutputDisplay,
    recommendedFormat,
    specializedPanel,
    showQuotaChip: !panelHasOwnChip(specializedPanel),
  };
}

/** The panel's outer section. `compact` only tightens the large breakpoint. */
export function ToolPanelSection({
  compact = true,
  className,
  children,
  ...props
}: {
  compact?: boolean;
  className?: string;
  children?: React.ReactNode;
  'aria-label'?: string;
  'aria-busy'?: boolean;
  'data-tool-shell'?: string;
}) {
  return (
    <Panel
      level="2"
      as="section"
      // MM170: the tool's dwell + heatmap region (server shell and live panel alike).
      data-section="tool-panel"
      // Panel owns responsive padding; `compact` now only tightens the large
      // breakpoint rather than setting the old fixed p-10 / p-12.
      // MM179: below `md` a flex column, so the panel's description and footer
      // (`order-1`, ToolPanelIntro / ToolPanelFooter) follow the upload box on a phone.
      className={cn('my-8 flex flex-col md:block', compact && 'lg:p-6', className)}
      {...props}
    >
      {children}
    </Panel>
  );
}

export function ToolPanelIntro({
  mediaKind,
  transcribe,
  tryItNow,
  heading,
  subheading,
}: {
  mediaKind: EmbeddedMediaKind;
  transcribe?: boolean;
  tryItNow: string;
  heading: string;
  subheading: string;
}) {
  // MM179 decision 2: below `md` both wrappers are `display: contents`, so the heading and
  // the description are items of the panel's flex column (ToolPanelSection): the heading
  // stays first and the description (`order-1`) moves below the upload box, before the
  // footer. One copy of the text either way. The media icon sits beside the two-line block
  // from `md` up; on a phone the heading keeps its Sparkles mark and the icon is not drawn.
  return (
    <div className="contents md:flex md:items-start md:gap-3 md:mb-4">
      <span className="mt-1 text-primary max-md:hidden">
        {transcribe ? <FileText className="w-5 h-5" /> : ICON_MAP[mediaKind]}
      </span>
      <div className="contents md:block">
        <h2 className="mb-4 md:mb-0 text-xl font-semibold text-card-foreground flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary" /> {tryItNow}
        </h2>
        <p className="order-1 text-sm text-muted-foreground mt-4 md:mt-1">
          <span className="font-medium">{heading}.</span> {subheading}
        </p>
      </div>
    </div>
  );
}

export interface FormatLabels {
  recommendedOutput: string;
  outputLocked: string;
  expectedInput: string;
  accepts: string;
}

export function ToolPanelFormats({
  labels,
  recommendedFormat,
  lockedOutputDisplay,
  lockedInputFormat,
  allowedInputFormats,
}: {
  labels: FormatLabels;
  recommendedFormat?: string;
  lockedOutputDisplay?: string;
  lockedInputFormat?: string;
  allowedInputFormats?: string[];
}) {
  if (!(recommendedFormat || lockedOutputDisplay || lockedInputFormat || allowedInputFormats?.length)) {
    return null;
  }
  return (
    <div className="mb-4 flex items-start gap-2 rounded-md border border-primary/30 bg-primary/10 p-3">
      <Info className="w-4 h-4 text-primary mt-0.5 shrink-0" />
      <div className="text-sm text-card-foreground">
        {recommendedFormat && (
          <p>
            <span className="font-medium">{labels.recommendedOutput}</span>{' '}
            <code className="px-1.5 py-0.5 bg-card border border-border rounded text-xs">
              {recommendedFormat.toUpperCase()}
            </code>
          </p>
        )}
        {lockedOutputDisplay && (
          <p>
            <span className="font-medium">{labels.outputLocked}</span>{' '}
            <code className="px-1.5 py-0.5 bg-card border border-border rounded text-xs">
              {lockedOutputDisplay.toUpperCase()}
            </code>
          </p>
        )}
        {lockedInputFormat && (
          <p>
            <span className="font-medium">{labels.expectedInput}</span>{' '}
            <code className="px-1.5 py-0.5 bg-card border border-border rounded text-xs">
              {lockedInputFormat.toUpperCase()}
            </code>
          </p>
        )}
        {allowedInputFormats && allowedInputFormats.length > 0 && (
          <p>
            <span className="font-medium">{labels.accepts}</span>{' '}
            {allowedInputFormats.map((f) => f.toUpperCase()).join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}

export function dropzoneClass(isDragOver: boolean): string {
  return `border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
    isDragOver
      ? 'border-primary bg-primary/10'
      : 'border-muted-foreground/25 hover:border-muted-foreground/50'
  }`;
}

/** The dropzone's icon and two lines of copy (above the select button). */
export function DropzoneCopy({ dragDrop, selectHint }: { dragDrop: string; selectHint: string }) {
  return (
    <>
      <Upload className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
      <p className="font-medium text-card-foreground mb-1">{dragDrop}</p>
      <p className="text-sm text-muted-foreground mb-4">{selectHint}</p>
    </>
  );
}

/**
 * The focused panels that render `components/specialized-tool-shell.tsx` (its own quota
 * chip, a "Drop your {{hint}} here" dropzone and an `accept` of its own), with the
 * `interface:<key>.uploadHint` noun and accept list each one passes. The server shell
 * reads this so its empty state matches the panel the page will actually mount. A test
 * keeps it in step with the panels.
 */
export const SPECIALIZED_DROPZONES: Partial<
  Record<EmbeddedTask, { hintKey: string; accept: string | ((acceptOverride?: string) => string) }>
> = {
  extract_audio: { hintKey: 'extractAudio.uploadHint', accept: (o) => o ?? 'video/*' },
  mp4_to_mp3: { hintKey: 'extractAudio.uploadHint', accept: (o) => o ?? 'video/*' },
  video_to_mp3: { hintKey: 'extractAudio.uploadHint', accept: (o) => o ?? 'video/*' },
  extract_video_only: { hintKey: 'extractVideoOnly.uploadHint', accept: 'video/*' },
  remove_audio_from_video: { hintKey: 'extractVideoOnly.uploadHint', accept: 'video/*' },
  extract_frames: { hintKey: 'extractFrames.uploadHint', accept: 'video/*' },
  audio_waveform: { hintKey: 'audioWaveformPanel.uploadHint', accept: 'audio/*' },
  video_compressor: { hintKey: 'videoCompressor.uploadHint', accept: 'video/*' },
  compress_mp4: { hintKey: 'videoCompressor.uploadHint', accept: 'video/*' },
  video_trimmer: { hintKey: 'videoTrimmer.uploadHint', accept: 'video/*' },
  mp4_trimmer: { hintKey: 'videoTrimmer.uploadHint', accept: 'video/*' },
  video_cutter: { hintKey: 'videoTrimmer.uploadHint', accept: 'video/*' },
  cut_video_online: { hintKey: 'videoTrimmer.uploadHint', accept: 'video/*' },
  crop_video: { hintKey: 'videoTransform.uploadHint', accept: 'video/*' },
  resize_video: { hintKey: 'videoTransform.uploadHint', accept: 'video/*' },
  rotate_video: { hintKey: 'videoTransform.uploadHint', accept: 'video/*' },
};

export const SELECT_FILE_BUTTON =
  'bg-primary text-primary-foreground px-5 py-2 rounded-lg hover:bg-[var(--accent-primary-hover)] transition-colors disabled:cursor-wait disabled:opacity-60';

export function ToolPanelFooter({
  href,
  prefix,
  linkLabel,
  suffix,
}: {
  href: string;
  prefix: string;
  linkLabel: string;
  suffix: string;
}) {
  return (
    <p className="order-1 text-xs text-muted-foreground mt-4">
      {prefix}{' '}
      <Link
        href={href}
        className="text-primary underline decoration-primary/40 underline-offset-2 hover:decoration-primary"
      >
        {linkLabel}
      </Link>{' '}
      {suffix}
    </p>
  );
}

/**
 * MM178: the box of the one-line upload-limits note under every upload box, shared by the
 * live line (`components/account/upload-limits-line.tsx`) and the server shell
 * (`tool-panel-shell.tsx`), so the two are the same element for element.
 *
 * Limits arrive after hydration, so the box holds its final height from the first paint: the
 * visible text and invisible stand-ins (the pending sentence, and the longest guest and
 * signed-in lines with the upsell link; `uploadLimitsSizers`) are stacked in one grid cell,
 * and the cell is as tall as the tallest of them whatever the visible text is. The stand-ins'
 * text is pseudo-element content from a data attribute: invisible, out of the accessibility
 * tree, and not page text for search engines.
 */
/**
 * What the upload-limits line of a page's first upload box states: the length cap its accept
 * list implies and the allowance it spends. The focused SpecializedToolShell panels spend an
 * everyday job (none passes a quota task); the generic converter spends what its chip shows.
 */
export function describeUploadLimits(
  p: PanelChromeInput & { defaultAIImageOperation?: string },
): { length: UploadLengthKind; metric: UsageMetric } {
  const chrome = describePanelChrome(p);
  const focused = chrome.specializedPanel ? SPECIALIZED_DROPZONES[chrome.specializedPanel] : undefined;
  if (focused) {
    const accept = typeof focused.accept === 'function' ? focused.accept(p.acceptOverride) : focused.accept;
    return { length: lengthKindForAccept(accept), metric: quotaMetricForTask(undefined) };
  }
  return {
    length: lengthKindForAccept(chrome.accept),
    metric: quotaMetricForTask(p.defaultTask, {
      aiOperation: p.defaultAIImageOperation ?? (p.preset && 'aiOperation' in p.preset ? p.preset.aiOperation : undefined),
      transcribe: p.transcribeMode,
    }),
  };
}

export const UPLOAD_LIMITS_LINE =
  'grid text-xs leading-4 tabular-nums text-muted-foreground [&>*]:col-start-1 [&>*]:row-start-1';

export function UploadLimitsStack({
  sizers,
  className,
  children,
}: {
  /** The pending sentence and the longest guest and signed-in lines, in that order. */
  sizers: readonly string[];
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className={cn(UPLOAD_LIMITS_LINE, className)} data-upload-limits="">
      {sizers.map((text, i) => (
        <span key={i} aria-hidden="true" data-sizer={text} className="invisible before:content-[attr(data-sizer)]" />
      ))}
      <p>{children}</p>
    </div>
  );
}

/**
 * MM193 decision 6: the line's text with its retention fact ("Files deleted after …", "Files kept
 * for the time you chose", or the whole pending sentence) as a link to How it works, "What
 * happens to your file". Shared by the live line and the server shell so the two stay element
 * for element. The link adds no words, so the reserved height is the same.
 */
export function UploadLimitsText({ text, retention, href }: { text: string; retention: string | null; href: string }) {
  const parts = splitAtRetention({ text, retention });
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.before}
      <Link
        href={href}
        data-track="tool.upload-limits:your-files"
        className="underline decoration-muted-foreground/40 underline-offset-2 hover:text-foreground"
      >
        {parts.fact}
      </Link>
      {parts.after}
    </>
  );
}
