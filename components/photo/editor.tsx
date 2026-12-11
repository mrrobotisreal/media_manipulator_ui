'use client';

import * as React from 'react';
import { Move, Redo2, Shapes, Type, Undo2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { toast } from 'sonner';

import { Wordmark } from '@/components/darkroom/wordmark';
import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { authedFetch } from '@/lib/auth/authedFetch';
import Link from 'next/link';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { PHOTO_BRAND } from '@/lib/photo/brand';
import { createDraftWriter, deletePhotoDraft, getPhotoDraft, prunePhotoDrafts, putPhotoDraft, shouldOfferRecovery, type PhotoDraft } from '@/lib/photo/draftStore';
import { workerHistogramPort, type Histogram, type HistogramPort } from '@/lib/photo/gl/histogram';
import {
  clearLocalProject,
  decideOpen,
  decideUploadOffer,
  docForUpload,
  getLocalProject,
  putLocalProject,
  updateLocalDoc,
  type LocalProject,
} from '@/lib/photo/localProject';
import { classifyPhotoRoute, isJobId, isLikelyServerOnlyFormat, nameFromFile } from '@/lib/photo/projects';
import { isPhotoshopFile, psdInfoOfError, psdOpenedProps, psdOutcomeOf, undecodedOpen } from '@/lib/photo/psd';
import {
  createPhotoProject,
  fetchProjectImage,
  getPhotoCapabilities,
  getPhotoProject,
  listPhotoProjects,
  type PhotoCapabilities,
  type PhotoProjectSummary,
} from '@/lib/photo/projectsApi';
import { keepMine, loadTheirs, saveDoc } from '@/lib/photo/saveFlow';
import { contentLayers, isContentLayer, newPhotoDoc, type TextParams } from '@/lib/photo/photoTypes';
import { addShapeLayer, addTextLayer, defaultShapeParams, reshapeStale, staleTextLayers } from '@/lib/photo/contentOps';
import { geometryOutputSize } from '@/lib/photo/colorMath';
import { textEditedProps } from '@/lib/photo/analytics';
import { ensureFaces, loadTextEngines, shapeLayerParams } from '@/lib/photo/text/browserText';
import { ComposeProvider, type ComposeContextValue, type DrawnShape } from './compose/compose-context';
import { ComposeOverlay } from './compose/compose-overlay';
import { ShapePanel } from './compose/shape-panel';
import { TextPanel } from './compose/text-panel';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { getBaseURL } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { PhotoCanvas, type CanvasHandle, type PhotoSourceInfo } from './canvas';
import { fetchProjectFile, proxyCandidates, type HealOutcome } from '@/lib/photo/aiApi';
import { currentBaseRef } from '@/lib/photo/healOps';
import { onCompareUsed, onPresetApplied, onShortcutsOpened } from '@/lib/photo/seams';
import { takeHandoff } from '@/lib/photo/handoff';
import { resolvePhotoToolSlug, setPhotoTier, setPhotoToolSlug, photoTierProp } from '@/lib/photo/analytics';
import { resolveContentGate, resolveProjectsGate } from '@/lib/photo/gating';
import { EVENTS } from '@/lib/analytics/events';
import type { TiersResponse } from '@/lib/auth/accountApi';
import { usePhotoAnalytics } from './use-photo-analytics';
import { PhotoUpgradeCta } from './upgrade-cta';
import { type PhotoPanelId } from '@/lib/photo/panelIds';
import { appendPreset, parsePresetLayers, presetById } from '@/lib/photo/presets';
import { setLocalBase } from '@/lib/photo/localProject';
import { clearMaskAssets, registerSubjectMask } from '@/lib/photo/maskAssets';
import { upgradePhotoDoc } from '@/lib/photo/geometryOps';
import { isShapeTool, useToolStore, type ComposeTool } from '@/lib/photo/toolStore';
import { BRUSH_SIZE_MAX, BRUSH_SIZE_MIN } from '@/lib/photo/brushEngine';
import { setHealStrokes } from './heal-session';
import { sourceThumb } from './source-thumb';
import { PhotoSessionProvider, type PhotoSession } from './session-context';
import { ToolOverlay } from './tool-overlay';
import { MasksPanel } from './masks/masks-panel';
import { GeometryPanel } from './panels/geometry-panel';
import { HealPanel } from './panels/heal-panel';
import { RedEyePanel } from './panels/redeye-panel';
import { DetailPanel } from './panels/detail-panel';
import { PresetsPanel } from './panels/presets-panel';
import { HistoryPanel } from './panels/history-panel';
import { ShortcutsSheet } from './shortcuts-sheet';
import { ConflictDialog, DraftDialog, LocalBanner, PsdNotice, ReplaceLocalDialog, UploadOffer } from './dialogs';
import { ExportDialog } from './export-dialog';
import { LayersPanel, panelForLayer, type PanelId } from './layers-panel';
import { OpenScreen } from './open-screen';
import { BasicPanel } from './panels/basic-panel';
import { BlackWhitePanel, ChannelMixerPanel, ColorBalancePanel, PhotoFilterPanel, SplitTonePanel } from './panels/color-panels';
import { CurvesPanel } from './panels/curves-panel';
import { HslPanel } from './panels/hsl-panel';
import { LevelsPanel } from './panels/levels-panel';
import { EffectsPanel, LutPanel } from './panels/lut-effects-panels';
import { HistogramPlot } from './histogram-plot';
import { useSignedIn } from './use-signed-in';
import { MEDI_BRAND, MEDI_MARK_SRC } from '@/lib/assistant/brand';
import { getAssistantCapabilities } from '@/lib/assistant/api';
import { createPhotoAdapter, type PhotoContentAdded } from '@/lib/assistant/adapters/photo';
import { captureJpeg } from '@/lib/assistant/frame';
import { withAssistantShard } from '@/lib/i18n/ensureShard';
import { photoAssistantTrack } from '@/lib/photo/analytics';
import { selectSubjectMask } from '@/lib/photo/subjectMask';
import { useMediaQuery } from '@/lib/useMediaQuery';
import type { AssistantCapabilities } from '@/schemas/assistant';
import { flushKept, useKeptSessionEnd } from '@/lib/assistant/copilot/kept';
import { flashReveal } from '@/lib/assistant/copilot/reveal';
import { photoRevealBridge } from '@/lib/assistant/copilot/revealBridges';

// MM108: Medi's copilot panel, loaded on first open with its i18n shard (nothing in the editor's first load).
const CopilotPanel = dynamic(() => withAssistantShard(() => import('@/components/assistant/copilot-panel')), { ssr: false });

interface MediEditorRefs {
  session: PhotoSession;
  histogram: Histogram | null;
  caps: AssistantCapabilities | null;
  canvas: React.RefObject<CanvasHandle | null>;
  setPanel: (p: PanelId) => void;
  openExport: () => void;
  t: (key: string, vars?: Record<string, unknown>) => string;
  localized: (href: string) => string;
  /** MM221 */
  textEnv?: () => { outputAspect: number; contentLimit: number | null };
  onTextOps?: (added: PhotoContentAdded[]) => void;
}

/** The mounted editor's live state (one editor per page, like `usePhotoStore`); set by an effect. */
const mediEditor: { current: MediEditorRefs | null } = { current: null };

/** The Aperture copilot adapter over the editor's live state (read through `get` at call time, never during render). */
function createEditorPhotoAdapter(get: () => MediEditorRefs) {
  return createPhotoAdapter({
    store: usePhotoStore,
    t: (key, vars) => get().t(key, vars),
    histogram: () => get().histogram,
    previewSize: () => get().session.source,
    captureFrame: async () => {
      const c = get().canvas.current?.previewCanvas();
      const caps = get().caps;
      return c ? captureJpeg(c, caps && caps.enabled ? caps.maxFrameBytes : undefined) : null;
    },
    projectId: () => get().session.projectId,
    onSubjectMask: async (layerId) => {
      const st = usePhotoStore.getState();
      const id = layerId && st.doc?.layers.some((l) => l.id === layerId) ? layerId : st.selection;
      get().setPanel('masks');
      if (id) await selectSubjectMask(get().session, id);
    },
    onHeal: () => {
      useToolStore.getState().setTool('heal');
      get().setPanel('heal');
    },
    onExport: () => get().openExport(),
    onOpenTool: (p) => {
      const slug = typeof p.slug === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(p.slug) ? p.slug : null;
      if (slug) window.open(get().localized(`/tools/${slug}`), '_blank', 'noopener');
    },
    textEnv: () => get().textEnv?.() ?? { outputAspect: 1, contentLimit: null },
    onTextOps: (added) => get().onTextOps?.(added),
  });
}

const EMPTY_SESSION = { projectId: null, signedIn: false, source: null } as unknown as PhotoSession;
const photoCopilotAdapter = createEditorPhotoAdapter(
  () => mediEditor.current ?? { session: EMPTY_SESSION, histogram: null, caps: null, canvas: { current: null }, setPanel: () => {}, openExport: () => {}, t: (k) => k, localized: (h) => h },
);

/** Whether the Aperture copilot answers for this caller (capabilities list `photo` as a copilot surface). */
export const photoCopilotOn = (c: AssistantCapabilities | null): boolean => !!c && c.enabled && c.copilot.enabled && c.copilot.surfaces.includes('photo');

const PANELS: PanelId[] = ['presets', 'basic', 'detail', 'geometry', 'masks', 'heal', 'redEye', 'curves', 'levels', 'hsl', 'colorBalance', 'blackWhite', 'channelMixer', 'photoFilter', 'splitTone', 'lut', 'effects', 'history'];
const AUTOSAVE_MS = 2500;

type Picked = { r: number; g: number; b: number; n: number } | null;

export interface PhotoEditorProps {
  projectId: string;
}

/** The Aperture editor shell (ticket MM97 decision 8). */
export default function PhotoEditor({ projectId }: PhotoEditorProps) {
  const { t } = useLocalization('interface');
  const route = React.useMemo(() => classifyPhotoRoute(projectId), [projectId]);
  const signedIn = useSignedIn();
  const localized = useLocalizedHref();
  // MM101: consent-gated `photo_*` events through the seams (lib/photo/analytics.ts).
  const pa = usePhotoAnalytics();
  /** How this session's photo arrived (set where it is chosen; `projects` for a saved project). */
  const openSource = React.useRef<import('@/lib/analytics/events').PhotoEditorSource>('upload');
  const openedFor = React.useRef<string | null>(null);
  const localDecode = React.useRef(true);

  const doc = usePhotoStore((s) => s.doc);
  const name = usePhotoStore((s) => s.name);
  const revision = usePhotoStore((s) => s.revision);
  const dirty = usePhotoStore((s) => s.dirty);
  const canUndo = usePhotoStore((s) => s.past.length > 0 && s.gestureDepth === 0);
  const canRedo = usePhotoStore((s) => s.future.length > 0 && s.gestureDepth === 0);
  // MM221: text layers draw at draft quality while a drag or slider gesture is live.
  const gestureLive = usePhotoStore((s) => s.gestureDepth > 0);

  const [source, setSource] = React.useState<PhotoSourceInfo | null>(null);
  const [originalFile, setOriginalFile] = React.useState<File | null>(null);
  const [serverId, setServerId] = React.useState<string | null>(null);
  const [isLocal, setIsLocal] = React.useState(false);
  /**
   * MM221: Develop (adjustments) or Compose (text layers); UI state only. The `?mode=compose` deep
   * link (the ?panel= pattern) is read once here: the editor only renders in the browser.
   */
  const [mode, setModeState] = React.useState<'develop' | 'compose'>(() => (new URLSearchParams(window.location.search).get('mode') === 'compose' ? 'compose' : 'develop'));
  const [panel, setPanel] = React.useState<PanelId | 'layers'>(() => (mode === 'compose' ? 'text' : 'basic'));
  const [fontsLoading, setFontsLoading] = React.useState(false);
  const [contentGated, setContentGated] = React.useState(false);
  const [openError, setOpenError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(route.kind !== 'new' && route.kind !== 'invalid');
  const [localProject, setLocalProject] = React.useState<LocalProject | null>(null);
  const [recent, setRecent] = React.useState<PhotoProjectSummary[]>([]);
  const [caps, setCaps] = React.useState<PhotoCapabilities | null>(null);
  const [pendingFile, setPendingFile] = React.useState<File | null>(null);
  const [draft, setDraft] = React.useState<PhotoDraft | null>(null);
  const [conflict, setConflict] = React.useState<number | null>(null);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  const [showOriginal, setShowOriginal] = React.useState(false);
  const [split, setSplit] = React.useState<number | null>(null);
  const [picking, setPicking] = React.useState<'curves' | 'hsl' | 'mask' | null>(null);
  const [picked, setPicked] = React.useState<Picked>(null);
  const [reduced, setReduced] = React.useState(false);
  const [histogram, setHistogram] = React.useState<Histogram | null>(null);
  const [saveState, setSaveState] = React.useState<'saved' | 'saving' | 'error' | 'uploading'>('saved');
  const [uploadOffer, setUploadOffer] = React.useState<{ canUpload: boolean } | null>(null);
  const [offerBusy, setOfferBusy] = React.useState(false);
  const [offerError, setOfferError] = React.useState(false);
  const [freeProjects, setFreeProjects] = React.useState<number>(5);
  const [tiers, setTiers] = React.useState<TiersResponse | null>(null);
  const [sheetOpen, setSheetOpen] = React.useState(true);
  const [pickedMask, setPickedMask] = React.useState<{ r: number; g: number; b: number; n: number; shift: boolean } | null>(null);
  const [assistantCaps, setAssistantCaps] = React.useState<AssistantCapabilities | null>(null);
  const [copilotOpen, setCopilotOpen] = React.useState(false);
  /** MM220: a Photoshop file just opened; its notice stays until dismissed or another photo opens. */
  const [psdNotice, setPsdNotice] = React.useState(false);
  const copilotOn = photoCopilotOn(assistantCaps);
  useKeptSessionEnd('photo'); // MM113: leaving the editor reports Medi edits that survived
  const phone = useMediaQuery('(max-width: 767px)');
  const tool = useToolStore((st) => st.tool);
  const maskView = useToolStore((st) => st.maskView);
  const maskLayerId = useToolStore((st) => st.maskLayerId);
  /** Heal bases already decoded for this session (hash/local id → bytes). */
  const baseBlobs = React.useRef(new Map<string, Blob>());
  const loadedBase = React.useRef<string | null>(null);
  const originalBlob = React.useRef<Blob | null>(null);
  /** MM100: the panel (and built-in look) a tool page asked for; applied once the photo is loaded. */
  const pendingEntry = React.useRef<{ panel: PhotoPanelId | null; preset: string | null } | null>(null);

  const canvasRef = React.useRef<CanvasHandle>(null);
  const histPort = React.useRef<HistogramPort | null>(null);
  const revisionRef = React.useRef(0);
  const rendered = React.useRef(0);
  const histBusy = React.useRef(false);

  const title = name || t('photo.untitled');
  React.useEffect(() => {
    document.title = `${PHOTO_BRAND} · ${title}`;
  }, [title]);

  // Workstation parity spec hook (`e2e/photo-parity.spec.ts`): dev builds only, opt-in by query.
  React.useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    if (new URLSearchParams(window.location.search).get('parity') !== '1') return;
    void import('@/lib/photo/gl/photoRenderer').then((m) => {
      (window as unknown as { __photoParity?: unknown }).__photoParity = { PhotoRenderer: m.PhotoRenderer };
    });
  }, []);

  // ---- capabilities + tier numbers ------------------------------------
  React.useEffect(() => {
    void getPhotoCapabilities().then(setCaps);
  }, []);
  // MM108: Medi's capabilities (re-read on sign-in: the remaining turns are per user). Off by any failure.
  React.useEffect(() => {
    if (signedIn === null) return;
    let alive = true;
    void getAssistantCapabilities().then((c) => alive && setAssistantCaps(c));
    return () => {
      alive = false;
    };
  }, [signedIn]);
  React.useEffect(() => {
    void fetch(`${getBaseURL()}/tiers`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: (Partial<TiersResponse> & { tiers?: Array<{ tier: string; limits: { photoProjects?: number } }> }) | null) => {
        const free = j?.tiers?.find((x) => x.tier === 'free')?.limits.photoProjects;
        if (typeof free === 'number' && free > 0) setFreeProjects(free);
        if (j?.tiers) setTiers(j as TiersResponse);
      })
      .catch(() => undefined);
  }, []);

  // MM101: `context.tool_slug` = the page that opened the editor (?slug from the tool page's drop zone,
  // else a same-site /tools/<slug> referrer, else `aperture`); the tier rides along once known.
  React.useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setPhotoToolSlug(resolvePhotoToolSlug({ slug: q.get('slug'), referrer: document.referrer, selfHost: window.location.host }));
  }, []);
  const tierName = signedIn === true ? photoTierProp(caps?.tier) : 'anonymous';
  React.useEffect(() => {
    if (signedIn !== null) setPhotoTier(tierName);
  }, [signedIn, tierName]);
  /** Report a projects-limit wall once per kind (the guest banner, a refused upload, a full account). */
  const projectsGated = React.useRef(new Set<string>());
  const projectsGate = React.useMemo(() => resolveProjectsGate(tierName, signedIn === true ? Number.POSITIVE_INFINITY : undefined, tiers), [tierName, signedIn, tiers]);
  const projectsCta = projectsGate.allowed ? (tierName === 'anonymous' ? 'signup' : tierName === 'free' ? 'premium' : tierName === 'premium' ? 'pro' : 'none') : projectsGate.cta;
  const reportProjectsGate = React.useCallback(
    (kind: string) => {
      if (projectsGated.current.has(kind)) return;
      projectsGated.current.add(kind);
      pa.track(EVENTS.PHOTO_EXPORT_GATED, { reason: 'projects', tier: tierName, upgrade_path: projectsCta });
    },
    [pa, tierName, projectsCta],
  );

  // ---- MM221: Compose mode ------------------------------------------------
  const outSize = React.useMemo(() => (source && doc ? geometryOutputSize(doc.geometry, source.width, source.height) : { width: 1, height: 1 }), [source, doc]);
  const outAspect = outSize.width / Math.max(1, outSize.height);
  const contentCount = doc ? contentLayers(doc.layers).length : 0;
  const contentGate = React.useMemo(() => resolveContentGate(tierName, contentCount, tiers), [tierName, contentCount, tiers]);
  const setMode = React.useCallback(
    (m: 'develop' | 'compose', report = true) => {
      setModeState((cur) => {
        if (cur === m) return cur;
        if (report) pa.track(EVENTS.PHOTO_MODE_CHANGED, { mode: m });
        return m;
      });
      useToolStore.getState().setTool('none');
      if (m === 'compose') {
        setPanel('text');
        setFontsLoading(true);
        void loadTextEngines()
          .catch(() => undefined)
          .finally(() => setFontsLoading(false));
      } else setPanel((p) => (p === 'text' || p === 'shape' ? 'basic' : p));
    },
    [pa],
  );
  // Opened on ?mode=compose: load the text engines once, as the switch does.
  React.useEffect(() => {
    if (mode !== 'compose') return;
    let alive = true;
    void loadTextEngines()
      .catch(() => undefined)
      .finally(() => alive && setFontsLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only: later switches load through setMode
  }, []);
  // Keep the URL's ?mode in step with the switch (replaceState: no history entry, no reload).
  React.useEffect(() => {
    const url = new URL(window.location.href);
    const want = mode === 'compose' ? 'compose' : null;
    if (url.searchParams.get('mode') === want) return;
    if (want) url.searchParams.set('mode', want);
    else url.searchParams.delete('mode');
    window.history.replaceState(window.history.state, '', url.toString());
  }, [mode]);

  /** Re-shape stale text layers with what is loaded; fetch missing faces, then try again (no undo step). */
  const refreshText = React.useCallback(() => {
    const st = usePhotoStore.getState();
    if (!st.doc || !source) return;
    const out = geometryOutputSize(st.doc.geometry, source.width, source.height);
    const aspect = out.width / Math.max(1, out.height);
    if (staleTextLayers(st.doc, aspect).length === 0) return;
    void loadTextEngines()
      .then(async () => {
        for (let round = 0; round < 3; round += 1) {
          const cur = usePhotoStore.getState().doc;
          if (!cur) return;
          const r = reshapeStale(cur, aspect, shapeLayerParams);
          if (r.doc !== cur) usePhotoStore.getState().amend(() => r.doc);
          if (r.stale === 0 || r.missing.length === 0) return;
          setFontsLoading(true);
          const ok = await ensureFaces(r.missing);
          setFontsLoading(false);
          if (!ok) return;
        }
      })
      .catch(() => setFontsLoading(false));
  }, [source]);
  // A doc arriving with text (a project, a draft, Medi's add_text, a crop changing the aspect) is re-shaped once loaded.
  React.useEffect(() => {
    if (doc && contentCount > 0) refreshText();
  }, [doc, contentCount, outAspect, refreshText]);

  const textEditedAt = React.useRef(new Map<string, number>());
  const onTextEdited = React.useCallback(
    (layerId: string, params: TextParams) => {
      const now = Date.now();
      const last = textEditedAt.current.get(layerId) ?? 0;
      if (now - last < 10_000) return;
      textEditedAt.current.set(layerId, now);
      pa.track(EVENTS.PHOTO_TEXT_EDITED, textEditedProps(params));
    },
    [pa],
  );

  const contentCta = contentGate.allowed ? 'none' : contentGate.cta;
  const addText = React.useCallback(
    (at: { x: number; y: number } | null): boolean => {
      const st = usePhotoStore.getState();
      if (!st.doc) return false;
      const used = contentLayers(st.doc.layers).length;
      const gate = resolveContentGate(tierName, used, tiers);
      if (!gate.allowed) {
        setContentGated(true);
        pa.track(EVENTS.PHOTO_CONTENT_GATED, { kind: 'text', limit: gate.limit ?? used, tier: tierName });
        return false;
      }
      setContentGated(false);
      const box = at ? { x: at.x, y: at.y } : {};
      const r = addTextLayer(st.doc, { params: { text: t('photo.compose.defaultText') }, box }, outAspect, shapeLayerParams);
      st.mutate('Add text', () => r.doc, r.id);
      pa.track(EVENTS.PHOTO_CONTENT_LAYER_ADDED, { kind: 'text' });
      useToolStore.getState().setComposeTool('move');
      setPanel('text');
      refreshText();
      return true;
    },
    [tierName, tiers, pa, t, outAspect, refreshText],
  );

  // MM222: a shape drawn on the canvas (or placed by a click) lands selected, with the Move tool back on.
  const addShape = React.useCallback(
    (drawn: DrawnShape): boolean => {
      const st = usePhotoStore.getState();
      if (!st.doc) return false;
      const used = contentLayers(st.doc.layers).length;
      const gate = resolveContentGate(tierName, used, tiers);
      if (!gate.allowed) {
        setContentGated(true);
        pa.track(EVENTS.PHOTO_CONTENT_GATED, { kind: 'shape', limit: gate.limit ?? used, tier: tierName });
        return false;
      }
      setContentGated(false);
      const params = { ...defaultShapeParams(drawn.shape), ...(drawn.points ? { points: drawn.points } : {}), ...(drawn.shape === 'line' ? { arrow: useToolStore.getState().lineArrow } : {}) };
      const r = addShapeLayer(st.doc, { params, box: { ...drawn.box, rotate: 0 } });
      st.mutate('Add shape', () => r.doc, r.id);
      pa.track(EVENTS.PHOTO_CONTENT_LAYER_ADDED, { kind: 'shape', shape: drawn.shape });
      useToolStore.getState().setComposeTool('move');
      setPanel('shape');
      return true;
    },
    [tierName, tiers, pa],
  );

  const composeValue = React.useMemo<ComposeContextValue>(
    () => ({
      outW: outSize.width,
      outH: outSize.height,
      shape: shapeLayerParams,
      fontsLoading,
      refresh: refreshText,
      addText,
      addShape,
      contentLimit: contentGate.limit,
      gated: contentGated,
      upgrade: contentGated ? <PhotoUpgradeCta cta={contentCta} placement="aperture_text" ctaId={`aperture_text_${contentCta}`} tier={tierName} track={pa} /> : null,
      onTextEdited,
    }),
    [outSize.width, outSize.height, fontsLoading, refreshText, addText, addShape, contentGate.limit, contentGated, contentCta, tierName, pa, onTextEdited],
  );

  // ---- opening ------------------------------------------------------------
  const decode = React.useCallback(async (blob: Blob): Promise<PhotoSourceInfo> => {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    return { bitmap, width: bitmap.width, height: bitmap.height };
  }, []);

  const beginEditing = React.useCallback(
    (src: PhotoSourceInfo, file: File | null, id: string, docIn: ReturnType<typeof newPhotoDoc>, projName: string, serverRev: number | null) => {
      setSource(src);
      setOriginalFile(file);
      clearMaskAssets();
      setHealStrokes(null);
      useToolStore.getState().setTool('none');
      useToolStore.getState().setMaskView('off');
      loadedBase.current = currentBaseRef(docIn);
      usePhotoStore.getState().load(id, docIn, projName, serverRev);
      revisionRef.current = usePhotoStore.getState().revision;
      // MM101: once per opened document (a background upload's id swap is not a new opening).
      if (openedFor.current === null || openedFor.current !== id) {
        openedFor.current = id;
        pa.opened(openSource.current, localDecode.current);
      }
      const entry = pendingEntry.current;
      if (entry) {
        pendingEntry.current = null;
        if (entry.panel) setPanel(entry.panel);
        const def = entry.preset ? presetById(entry.preset) : undefined;
        const layers = def && !def.computed ? parsePresetLayers(def.layers) : null;
        if (def && layers && layers.length > 0) {
          const group = t('photo.presets.groupName', { name: t(def.nameKey) }).slice(0, 80);
          usePhotoStore.getState().mutate(`Preset|builtin:${def.id}`, (d) => appendPreset(d, def.id, layers, group));
          onPresetApplied(def.id, 'builtin');
        }
      }
      setLoading(false);
    },
    [t, pa],
  );

  /** A server heal base as a decodable proxy (`bases/<hash>.proxy.jpg|png`); null when unavailable. */
  const loadServerBase = React.useCallback(
    async (projectId: string, ref: string): Promise<PhotoSourceInfo | null> => {
      for (const rel of proxyCandidates(ref)) {
        try {
          return await decode(await fetchProjectFile(projectId, rel));
        } catch {
          // try the next candidate
        }
      }
      return null;
    },
    [decode],
  );

  // Open a server project (by id).
  const openServer = React.useCallback(
    async (id: string) => {
      setLoading(true);
      try {
        const p = await getPhotoProject(id);
        let blob: Blob;
        try {
          blob = await fetchProjectImage(id, 'original');
        } catch {
          blob = await fetchProjectImage(id, 'proxy');
        }
        let src: PhotoSourceInfo;
        try {
          src = await decode(blob);
        } catch {
          src = await decode(await fetchProjectImage(id, 'proxy'));
        }
        const healed = currentBaseRef(p.doc);
        if (healed?.startsWith('bases/')) {
          const hs = await loadServerBase(id, healed);
          if (hs) src = hs;
        }
        originalBlob.current = blob;
        setServerId(id);
        setIsLocal(false);
        openSource.current = 'projects';
        localDecode.current = true;
        // MM143: a version 1 document's masks move to source space once, before editing starts.
        const opened = await upgradePhotoDoc(p.doc);
        beginEditing(src, null, id, opened, p.name, p.revision);
        const d = await getPhotoDraft(id);
        if (shouldOfferRecovery(d, opened, p.updatedAt ? Date.parse(p.updatedAt) : null)) setDraft(d);
      } catch {
        setOpenError(t('photo.invalidProject'));
        setLoading(false);
      }
    },
    [beginEditing, decode, loadServerBase, t],
  );

  const openLocal = React.useCallback(
    async (lp: LocalProject) => {
      setLoading(true);
      if (!lp.original) {
        setOpenError(t('photo.open.decodeFailed'));
        setLoading(false);
        return;
      }
      try {
        const src = await decode(lp.base ?? lp.original);
        originalBlob.current = lp.original;
        const lb = currentBaseRef(lp.doc);
        if (lb && lp.base) baseBlobs.current.set(lb, lp.base);
        setServerId(null);
        setIsLocal(true);
        setLocalProject(lp);
        openSource.current = 'projects';
        localDecode.current = true;
        beginEditing(src, new File([lp.original], lp.fileName, { type: lp.original.type }), 'local', await upgradePhotoDoc(lp.doc), lp.name, null);
        window.history.replaceState(null, '', '/photo/local');
      } catch {
        setOpenError(t('photo.open.decodeFailed'));
        setLoading(false);
      }
    },
    [beginEditing, decode, t],
  );

  // New photo from a File (drop/choose/`?from=`).
  const openFile = React.useCallback(
    async (file: File, replaceConfirmed = false) => {
      setOpenError(null);
      const signed = signedIn === true;
      if (!signed) {
        const existing = await getLocalProject();
        if (decideOpen(existing) === 'confirm-replace' && !replaceConfirmed) {
          setPendingFile(file);
          return;
        }
      }
      setLoading(true);
      let src: PhotoSourceInfo | null = null;
      try {
        src = await decode(file);
      } catch {
        src = null;
      }
      localDecode.current = src !== null;
      const projName = nameFromFile(file.name, t('photo.untitled'));
      setPsdNotice(false);
      if (!src) {
        // MM220: a Photoshop file follows the HEIC path (signed in only), and only while the
        // server reads PSD (`capabilities.psd`; unknown yet = let the server answer).
        const psd = isPhotoshopFile(file);
        const next = undecodedOpen(file, { signedIn: signed, serverOnly: isLikelyServerOnlyFormat(file), psdReadable: caps ? caps.psd : null });
        if (next !== 'upload') {
          setOpenError(next === 'sign_in' ? t('photo.open.signInFormat') : t('photo.open.decodeFailed'));
          setLoading(false);
          return;
        }
        // Signed in: the server makes a proxy we can decode.
        try {
          setSaveState('uploading');
          const proj = await createPhotoProject({ file, fileName: file.name, name: projName });
          const proxy = await decode(await fetchProjectImage(proj.id, 'proxy'));
          setServerId(proj.id);
          setIsLocal(false);
          beginEditing(proxy, file, proj.id, await upgradePhotoDoc(proj.doc), proj.name || projName, proj.revision);
          pa.created(file, proxy);
          if (psd) {
            pa.track(EVENTS.PHOTO_PSD_OPENED, psdOpenedProps('ok', proj.psd));
            setPsdNotice(true);
          }
          window.history.replaceState(null, '', `/photo/${proj.id}`);
          setSaveState('saved');
        } catch (err) {
          const outcome = psd ? psdOutcomeOf(err) : null;
          if (outcome) pa.track(EVENTS.PHOTO_PSD_OPENED, psdOpenedProps(outcome, psdInfoOfError(err)));
          setOpenError(outcome === 'no_composite' ? t('photo.open.psdNoComposite') : t('photo.open.decodeFailed'));
          setLoading(false);
          setSaveState('error');
        }
        return;
      }
      const newDoc = newPhotoDoc(src.width, src.height);
      if (!signed) {
        const lp: LocalProject = { name: projName, fileName: file.name, original: file, base: null, doc: newDoc, savedAt: Date.now() };
        await putLocalProject(lp);
        setLocalProject(lp);
        setServerId(null);
        setIsLocal(true);
        beginEditing(src, file, 'local', newDoc, projName, null);
        pa.created(file, src);
        window.history.replaceState(null, '', '/photo/local');
        return;
      }
      // Signed in: edit now, upload in the background.
      const tempId = `new-${Date.now().toString(36)}`;
      setServerId(null);
      setIsLocal(false);
      beginEditing(src, file, tempId, newDoc, projName, null);
      pa.created(file, src);
      setSaveState('uploading');
      void createPhotoProject({ file, fileName: file.name, name: projName, doc: newDoc })
        .then((proj) => {
          setServerId(proj.id);
          usePhotoStore.getState().setProjectId(proj.id);
          usePhotoStore.getState().markSaved(proj.revision);
          window.history.replaceState(null, '', `/photo/${proj.id}`);
          setSaveState('saved');
        })
        .catch(async () => {
          // Could not create a project (cap, offline): keep the work in this browser.
          setSaveState('error');
          reportProjectsGate('upload_refused');
          toast.error(t('photo.banner.uploadFailed'));
          const lp: LocalProject = { name: projName, fileName: file.name, original: file, base: null, doc: newDoc, savedAt: Date.now() };
          await putLocalProject(lp);
          setLocalProject(lp);
          setIsLocal(true);
        });
    },
    [beginEditing, decode, signedIn, t, pa, reportProjectsGate, caps],
  );

  // First load once Firebase has answered.
  const started = React.useRef(false);
  React.useEffect(() => {
    if (started.current || signedIn === null) return;
    started.current = true;
    void (async () => {
      if (route.kind === 'invalid') {
        setOpenError(t('photo.invalidProject'));
        setLoading(false);
        return;
      }
      if (route.kind === 'server') {
        if (!signedIn) {
          setOpenError(t('photo.invalidProject'));
          setLoading(false);
          return;
        }
        await openServer(route.id);
        return;
      }
      const lp = await getLocalProject();
      if (route.kind === 'local') {
        if (lp) await openLocal(lp);
        else {
          setOpenError(t('photo.invalidProject'));
          setLoading(false);
        }
        return;
      }
      // /photo/new
      setLocalProject(lp);
      if (signedIn) void listPhotoProjects().then(setRecent).catch(() => undefined);
      const query = new URLSearchParams(window.location.search);
      // MM100: a tool page's drop zone left the photo in IndexedDB (lib/photo/handoff.ts).
      if (query.get('handoff') === '1') {
        const handed = await takeHandoff();
        if (handed) {
          pendingEntry.current = { panel: handed.panel, preset: handed.preset };
          openSource.current = 'tool_page';
          setLoading(true);
          await openFile(handed.file);
          return;
        }
      }
      const from = query.get('from');
      if (isJobId(from)) {
        openSource.current = 'result';
        setLoading(true);
        try {
          let res = await authedFetch(`${getBaseURL()}/result/${encodeURIComponent(from)}`);
          if (!res.ok) res = await authedFetch(`${getBaseURL()}/download/${encodeURIComponent(from)}`);
          if (!res.ok) throw new Error('result unavailable');
          const blob = await res.blob();
          const cd = res.headers.get('Content-Disposition') ?? '';
          const fn = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)?.[1];
          await openFile(new File([blob], fn ? decodeURIComponent(fn) : `result-${from}.${(blob.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: blob.type }));
        } catch {
          setOpenError(t('photo.open.fromFailed'));
          setLoading(false);
        }
      }
    })();
  }, [signedIn, route, openServer, openLocal, openFile, t]);

  // ---- sign-in offer for the browser-local project ----------------------
  React.useEffect(() => {
    if (signedIn !== true || route.kind === 'server' || !isLocal || !localProject?.original) return;
    let alive = true;
    void (async () => {
      const list = await listPhotoProjects().catch(() => [] as PhotoProjectSummary[]);
      const cap = (await getPhotoCapabilities()).photoProjects;
      if (alive) setUploadOffer({ canUpload: decideUploadOffer(localProject, list.length, cap || -1).offer });
    })();
    return () => {
      alive = false;
    };
  }, [signedIn, isLocal, localProject, route.kind]);

  const acceptOffer = async () => {
    if (!localProject?.original) return;
    setOfferBusy(true);
    setOfferError(false);
    try {
      const cur = usePhotoStore.getState().doc ?? localProject.doc;
      const proj = await createPhotoProject({ file: localProject.base ?? localProject.original, fileName: localProject.fileName, name: usePhotoStore.getState().name || localProject.name, doc: docForUpload({ ...localProject, doc: cur }) });
      await clearLocalProject();
      window.location.replace(`/photo/${proj.id}`);
    } catch {
      setOfferError(true);
      setOfferBusy(false);
    }
  };

  // ---- persistence: local doc, drafts, server autosave -------------------
  React.useEffect(() => {
    if (!doc) return;
    const id = usePhotoStore.getState().projectId ?? 'local';
    const writer = createDraftWriter(() => {
      const s = usePhotoStore.getState();
      if (!s.doc) return;
      void putPhotoDraft({ projectId: s.projectId ?? id, name: s.name, savedAt: Date.now(), baseRevision: s.serverRevision, document: s.doc });
    });
    void prunePhotoDrafts();
    const unsub = usePhotoStore.subscribe((s) => {
      if (s.revision === revisionRef.current) return;
      revisionRef.current = s.revision;
      writer.notifyChange();
    });
    const hide = () => writer.flush();
    window.addEventListener('pagehide', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      unsub();
      writer.flush();
      writer.dispose();
      window.removeEventListener('pagehide', hide);
      document.removeEventListener('visibilitychange', hide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!doc]);

  // Guest: persist every edit to the one local project.
  React.useEffect(() => {
    if (!isLocal || !doc) return;
    const h = setTimeout(() => void updateLocalDoc(doc, name), 600);
    return () => clearTimeout(h);
  }, [isLocal, doc, name]);

  const save = React.useCallback(async () => {
    let s = usePhotoStore.getState();
    if (!s.doc || !serverId || s.serverRevision === null) return false;
    // MM221: never save outlines that do not match their text (design §6.4): re-shape first.
    if (source && s.doc.layers.some(isContentLayer)) {
      const out = geometryOutputSize(s.doc.geometry, source.width, source.height);
      const aspect = out.width / Math.max(1, out.height);
      if (staleTextLayers(s.doc, aspect).length > 0) {
        try {
          await loadTextEngines();
          let r = reshapeStale(s.doc, aspect, shapeLayerParams);
          if (r.missing.length && (await ensureFaces(r.missing))) r = reshapeStale(r.doc, aspect, shapeLayerParams);
          if (r.doc !== s.doc) usePhotoStore.getState().amend(() => r.doc);
          if (r.stale > 0) {
            setSaveState('error');
            return false;
          }
        } catch {
          setSaveState('error');
          return false;
        }
        s = usePhotoStore.getState();
        if (!s.doc || s.serverRevision === null) return false;
      }
    }
    setSaveState('saving');
    const out = await saveDoc(serverId, s.serverRevision, s.name, s.doc);
    if (out.ok) {
      usePhotoStore.getState().markSaved(out.project.revision);
      setSaveState('saved');
      void deletePhotoDraft(serverId);
      pa.saved(s.doc);
      flushKept('saved', 'photo'); // MM113
      return true;
    }
    if (out.kind === 'conflict') {
      setConflict(out.serverRevision);
      setSaveState('error');
    } else {
      setSaveState('error');
      // MM221: the server's plan cap (403 photo_content_limit): show the limit line in Compose.
      if (out.error?.code === 'photo_content_limit') {
        setContentGated(true);
        const limit = typeof out.error.body?.limit === 'number' ? out.error.body.limit : contentLayers(s.doc.layers).length;
        // The kind of the topmost content layer (the most recent add, as a rule).
        pa.track(EVENTS.PHOTO_CONTENT_GATED, { kind: contentLayers(s.doc.layers).at(-1)?.kind ?? 'text', limit, tier: tierName });
      }
    }
    return false;
  }, [serverId, pa, source, tierName]);

  React.useEffect(() => {
    if (!serverId || !dirty) return;
    const h = setTimeout(() => void save(), AUTOSAVE_MS);
    return () => clearTimeout(h);
  }, [serverId, dirty, revision, save]);

  const onKeepMine = async () => {
    const s = usePhotoStore.getState();
    if (!serverId || !s.doc || conflict === null) return;
    const out = await keepMine(serverId, conflict, s.name, s.doc);
    if (out.ok) {
      usePhotoStore.getState().markSaved(out.project.revision);
      setConflict(null);
      setSaveState('saved');
    }
  };
  const onLoadTheirs = async () => {
    if (!serverId) return;
    const p = await loadTheirs(serverId);
    if (p) {
      usePhotoStore.getState().replaceDoc(await upgradePhotoDoc(p.doc), p.revision);
      usePhotoStore.getState().rename(p.name);
      usePhotoStore.getState().markSaved(p.revision);
      void deletePhotoDraft(serverId);
    }
    setConflict(null);
  };

  // ---- histogram (every 200 ms while the doc changes) ---------------------
  React.useEffect(() => {
    if (!source) return;
    histPort.current = workerHistogramPort();
    const timer = setInterval(() => {
      if (histBusy.current || rendered.current === 0) return;
      const px = canvasRef.current?.readPixels();
      if (!px) return;
      rendered.current = 0;
      histBusy.current = true;
      void histPort.current?.compute(px).then((h) => setHistogram(h)).finally(() => (histBusy.current = false));
    }, 200);
    return () => {
      clearInterval(timer);
      histPort.current?.dispose();
    };
  }, [source]);
  const onRendered = React.useCallback(() => {
    rendered.current += 1;
  }, []);

  // ---- keyboard ---------------------------------------------------------------
  const copilotRef = React.useRef(false);
  React.useEffect(() => {
    copilotRef.current = copilotOn;
  }, [copilotOn]);
  React.useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.key === '\\' && !typing(e)) {
        setShowOriginal(true);
        onCompareUsed('hold');
      }
      if (!typing(e) && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const ts = useToolStore.getState();
        const key = e.key.toLowerCase();
        if (key === 'm') {
          ts.cycleMaskView();
          setPanel('masks');
        } else if (key === 'b') {
          ts.toggleTool('brush');
          ts.setBrush({ erase: false });
          setPanel('masks');
        } else if (key === 'e') {
          ts.setBrush({ erase: !ts.brush.erase });
          if (ts.tool !== 'brush' && ts.tool !== 'heal') ts.setTool('brush');
        } else if (e.key === '[') ts.setBrush({ size: Math.max(BRUSH_SIZE_MIN, Math.round(ts.brush.size * 0.85)) });
        else if (e.key === ']') ts.setBrush({ size: Math.min(BRUSH_SIZE_MAX, Math.round(ts.brush.size / 0.85) + 1) });
        else if (key === 'g') {
          ts.toggleTool('gradient');
          setPanel('masks');
        } else if (key === 'r') {
          ts.toggleTool('radial');
          setPanel('masks');
        } else if (key === 'c') {
          ts.toggleTool('crop');
          setPanel('geometry');
        } else if (key === 'h') {
          ts.toggleTool('heal');
          setPanel('heal');
        } else if (e.key === 'Escape') ts.setTool('none');
        else if (e.key === '0') canvasRef.current?.fit();
        else if (e.key === '1') canvasRef.current?.actualSize();
        else if (e.key === '+' || e.key === '=') canvasRef.current?.zoomBy(1.25);
        else if (e.key === '-' || e.key === '_') canvasRef.current?.zoomBy(0.8);
        else if (e.key === '?') {
          setShortcutsOpen((o) => !o);
          onShortcutsOpened();
        }
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z' && !typing(e)) {
        e.preventDefault();
        if (e.shiftKey) usePhotoStore.getState().redo();
        else usePhotoStore.getState().undo();
      } else if (mod && e.key.toLowerCase() === 'y' && !typing(e)) {
        e.preventDefault();
        usePhotoStore.getState().redo();
      } else if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save();
      } else if (mod && e.key.toLowerCase() === 'e' && !e.shiftKey) {
        e.preventDefault();
        setExportOpen(true);
      } else if (mod && e.key.toLowerCase() === 'j' && copilotRef.current) {
        e.preventDefault();
        setCopilotOpen((o) => {
          if (!o) photoAssistantTrack(EVENTS.ASSISTANT_OPENED, { surface: 'photo', entry: 'shortcut' });
          return !o;
        });
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === '\\') setShowOriginal(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [save]);

  // ---- layer selection → panel -------------------------------------------------
  const openPanel = (p: PanelId) => setPanel(p);
  const selection = usePhotoStore((s) => s.selection);
  const selType = usePhotoStore((s) => s.doc?.layers.find((l) => l.id === s.selection)?.type);
  const selKind = usePhotoStore((s) => s.doc?.layers.find((l) => l.id === s.selection)?.kind);
  const [seenSel, setSeenSel] = React.useState<string | null>(null);
  if (selection !== seenSel) {
    setSeenSel(selection);
    if (selKind === 'text' || selKind === 'shape') {
      if (mode === 'compose') setPanel(selKind);
    } else {
      const p = selType ? panelForLayer(selType) : null;
      if (p && mode === 'develop') setPanel(p);
    }
  }

  const onPick = (rgb: { r: number; g: number; b: number }, shift = false) => {
    if (picking === 'mask') {
      setPickedMask({ ...rgb, n: Date.now(), shift });
      setPicking(null);
      return;
    }
    setPicked({ ...rgb, n: Date.now() });
    setPicking(null);
  };

  // ---- heal base swapping (MM98) -----------------------------------------------
  const healRef = usePhotoStore((st) => (st.doc ? currentBaseRef(st.doc) : null));
  const swapSource = React.useCallback(async (ref: string | null) => {
    try {
      let next: PhotoSourceInfo | null = null;
      if (ref === null) {
        const blob = originalBlob.current;
        if (blob) next = await decode(blob);
      } else if (ref.startsWith('local:')) {
        const b = baseBlobs.current.get(ref);
        if (b) next = await decode(b);
      } else if (serverId) {
        next = await loadServerBase(serverId, ref);
      }
      if (next) {
        loadedBase.current = ref;
        setSource(next);
        if (isLocal) void setLocalBase(ref ? baseBlobs.current.get(ref) ?? null : null);
      }
    } catch {
      // keep the current source; the doc and the pixels stay consistent with each other
    }
  }, [decode, isLocal, loadServerBase, serverId]);
  React.useEffect(() => {
    if (!source || loadedBase.current === healRef) return;
    void swapSource(healRef);
  }, [healRef, source, swapSource]);

  // A <= 96 px float thumbnail of the source for mask and preset thumbnails, derived from the source.
  const thumb = React.useMemo(() => sourceThumb(source), [source]);

  const session = React.useMemo<PhotoSession>(
    () => ({
      projectId: serverId,
      signedIn: signedIn === true,
      capabilities: caps,
      source: source ? { width: source.width, height: source.height } : null,
      currentFile: () => {
        if (isLocal && localProject) {
          const b = (healRef ? baseBlobs.current.get(healRef) : null) ?? localProject.base ?? localProject.original;
          return b ? { blob: b, name: localProject.fileName } : null;
        }
        const f = originalFile ?? (originalBlob.current ? new File([originalBlob.current], 'photo') : null);
        return f ? { blob: f, name: f.name } : null;
      },
      thumb,
      histogram,
      requestPick: () => setPicking('mask'),
      picked: pickedMask,
      keepLocalMask: (ref, blob) => registerSubjectMask(ref, blob),
      zoom100: () => canvasRef.current?.actualSize(),
      onHealed: async (outcome: HealOutcome) => {
        let next: PhotoSourceInfo | null = null;
        if (outcome.blob) {
          baseBlobs.current.set(outcome.baseRef, outcome.blob);
          next = await decode(outcome.blob);
          if (isLocal) void setLocalBase(outcome.blob);
        } else if (serverId) {
          next = await loadServerBase(serverId, outcome.baseRef);
        }
        if (!next) throw new Error('heal base could not be loaded');
        loadedBase.current = outcome.baseRef;
        setSource(next);
      },
    }),
    [serverId, signedIn, caps, source, isLocal, localProject, healRef, originalFile, thumb, histogram, pickedMask, decode, loadServerBase],
  );
  // ---- Medi (MM108): the editor state the copilot adapter reads at call time ------------------
  React.useEffect(() => {
    mediEditor.current = {
      session,
      histogram,
      caps: assistantCaps,
      canvas: canvasRef,
      setPanel,
      openExport: () => setExportOpen(true),
      t: (key, vars) => String(t(key, vars as Record<string, unknown>)),
      localized,
      textEnv: () => ({ outputAspect: outAspect, contentLimit: contentGate.limit }),
      onTextOps: (added) => {
        // Medi's text lands unshaped: show it in Compose and shape it (report the switch as a mode change).
        setMode('compose');
        refreshText();
        for (const a of added) pa.track(EVENTS.PHOTO_CONTENT_LAYER_ADDED, a);
      },
    };
  }, [session, histogram, assistantCaps, t, localized, outAspect, contentGate.limit, setMode, refreshText, pa]);

  // ---- Medi "Show me" (MM114): select the layer, open its panel, flash the control ------------
  React.useEffect(() => {
    let cancel: (() => void) | null = null;
    const off = photoRevealBridge.register((target) => {
      cancel?.();
      if (target.layerId) usePhotoStore.getState().setSelection(target.layerId);
      if (target.panel) setPanel(target.panel as PanelId);
      setSheetOpen(true);
      cancel = flashReveal([...target.keys, 'photo:panel']);
    });
    return () => {
      off();
      cancel?.();
    };
  }, []);

  const fetchMaskBlob = React.useCallback(
    (ref: string) => (serverId ? fetchProjectFile(serverId, ref) : Promise.reject(new Error('no project'))),
    [serverId],
  );

  // ---- render ------------------------------------------------------------------------
  if (!doc || !source) {
    return (
      <>
        {loading ? (
          <div className="flex min-h-dvh items-center justify-center p-4 text-sm text-muted-foreground" role="status">
            {t('photo.loading')}
          </div>
        ) : (
          <OpenScreen
            onFile={(f) => void openFile(f)}
            localName={localProject ? localProject.name : null}
            onContinueLocal={() => localProject && void openLocal(localProject)}
            recent={recent}
            onOpenRecent={(id) => {
              window.location.assign(`/photo/${id}`);
            }}
            error={openError}
            psd={caps?.psd === true}
          />
        )}
        <ReplaceLocalDialog
          open={!!pendingFile}
          onCancel={() => setPendingFile(null)}
          onConfirm={() => {
            const f = pendingFile;
            setPendingFile(null);
            if (f) void openFile(f, true);
          }}
        />
      </>
    );
  }

  const stateLabel =
    saveState === 'uploading' ? t('photo.bar.state.uploading') : saveState === 'saving' ? t('photo.bar.state.saving') : saveState === 'error' ? t('photo.bar.state.error') : isLocal ? t('photo.bar.state.local') : dirty ? t('photo.bar.state.unsaved') : t('photo.bar.state.saved');
  const canSave = !!serverId && saveState !== 'uploading';
  const panelBody = (() => {
    switch (panel) {
      case 'basic':
        return <BasicPanel />;
      case 'curves':
        return <CurvesPanel pickedValue={picking === null && picked ? picked : null} onRequestPick={() => setPicking('curves')} />;
      case 'levels':
        return <LevelsPanel histogram={histogram} />;
      case 'hsl':
        return <HslPanel pickedValue={picking === null && picked ? picked : null} onRequestPick={() => setPicking('hsl')} />;
      case 'colorBalance':
        return <ColorBalancePanel />;
      case 'blackWhite':
        return <BlackWhitePanel />;
      case 'channelMixer':
        return <ChannelMixerPanel />;
      case 'photoFilter':
        return <PhotoFilterPanel />;
      case 'splitTone':
        return <SplitTonePanel />;
      case 'lut':
        return <LutPanel />;
      case 'effects':
        return <EffectsPanel />;
      case 'masks':
        return <MasksPanel />;
      case 'geometry':
        return <GeometryPanel />;
      case 'heal':
        return <HealPanel />;
      case 'redEye':
        return <RedEyePanel />;
      case 'detail':
        return <DetailPanel />;
      case 'presets':
        return <PresetsPanel />;
      case 'history':
        return <HistoryPanel />;
      case 'layers':
        return <LayersPanel onOpenPanel={openPanel} mode={mode} />;
      case 'text':
        return <TextPanel />;
      case 'shape':
        return <ShapePanel />;
    }
  })();
  const tabs: (PanelId | 'layers')[] = mode === 'compose' ? ['text', 'shape', 'layers'] : [...PANELS, 'layers'];

  return (
    <PhotoSessionProvider value={session}>
    <ComposeProvider value={composeValue}>
    <div className="flex h-dvh flex-col bg-background text-foreground" data-testid="photo-editor" data-section="editor">
      <header className="flex flex-wrap items-center gap-2 border-b border-edge px-3 py-2" data-section="editor-toolbar">
        <Link href={localized('/')} aria-label={t('photo.backHome', { brand: PHOTO_BRAND })} className="shrink-0">
          <Wordmark />
        </Link>
        <span className="rounded-full border border-premium/40 bg-premium/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-premium" data-testid="photo-beta-chip">
          {PHOTO_BRAND} · {t('photo.beta')}
        </span>
        <input
          aria-label={t('photo.projectName')}
          value={name}
          maxLength={80}
          placeholder={t('photo.untitled')}
          onChange={(e) => usePhotoStore.getState().rename(e.target.value)}
          className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-2 py-1 text-sm hover:border-edge focus:border-primary"
        />
        <div role="radiogroup" aria-label={t('photo.compose.modeLabel')} className="flex shrink-0 rounded-md border border-edge p-0.5" data-testid="photo-mode-switch">
          {(['develop', 'compose'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              data-testid={`photo-mode-${m}`}
              onClick={() => setMode(m)}
              className={cn('rounded px-2.5 py-1 text-xs transition-colors', mode === m ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {t(`photo.compose.mode.${m}`)}
            </button>
          ))}
        </div>
        {mode === 'compose' ? (
          <div role="toolbar" aria-label={t('photo.compose.toolsLabel')} className="flex shrink-0 gap-0.5" data-testid="compose-tools">
            <ComposeToolButton tool="move" label={t('photo.compose.tool.move')} icon={<Move className="size-4" aria-hidden="true" />} />
            <ComposeToolButton tool="text" label={t('photo.compose.tool.text')} icon={<Type className="size-4" aria-hidden="true" />} />
            <ShapeToolButton label={t('photo.compose.tool.shape')} onPick={() => setPanel('shape')} />
          </div>
        ) : null}
        {reduced ? (
          <span className="rounded border border-edge px-2 py-0.5 text-xs text-muted-foreground" data-testid="reduced-chip" title={t('photo.bar.bigPhotoNote')}>
            {t('photo.bar.reducedPreview')}
          </span>
        ) : null}
        <span className="text-xs text-muted-foreground" aria-live="polite" data-testid="save-state">
          {stateLabel}
        </span>
        <Button size="icon" variant="ghost" aria-label={t('photo.bar.undo')} disabled={!canUndo} onClick={() => usePhotoStore.getState().undo()}>
          <Undo2 className="size-4" aria-hidden="true" />
        </Button>
        <Button size="icon" variant="ghost" aria-label={t('photo.bar.redo')} disabled={!canRedo} onClick={() => usePhotoStore.getState().redo()}>
          <Redo2 className="size-4 rtl:-scale-x-100" aria-hidden="true" />
        </Button>
        <Button size="sm" variant="outline" onClick={() => canvasRef.current?.fit()}>
          {t('photo.bar.fit')}
        </Button>
        <Button size="sm" variant="outline" onClick={() => canvasRef.current?.actualSize()}>
          {t('photo.bar.actualSize')}
        </Button>
        <Button size="sm" variant="outline" aria-pressed={split !== null} onClick={() => { if (split === null) onCompareUsed('split'); setSplit((s) => (s === null ? 0.5 : null)); }}>
          {t('photo.bar.split')}
        </Button>
        <Button size="sm" variant="outline" disabled={!canSave} onClick={() => void save()}>
          {t('photo.bar.save')}
        </Button>
        <Button size="icon" variant="ghost" aria-label={t('photo.bar.shortcuts')} onClick={() => { setShortcutsOpen(true); onShortcutsOpened(); }} data-testid="shortcuts-open">
          <span aria-hidden="true" className="font-mono text-sm">?</span>
        </Button>
        {copilotOn ? (
          <Button
            size="sm"
            variant={copilotOpen ? 'secondary' : 'outline'}
            aria-pressed={copilotOpen}
            aria-label={t('photo.bar.mediLabel', { brand: MEDI_BRAND })}
            title={t('photo.bar.mediLabel', { brand: MEDI_BRAND })}
            onClick={() => {
              if (!copilotOpen) photoAssistantTrack(EVENTS.ASSISTANT_OPENED, { surface: 'photo', entry: 'button' });
              setCopilotOpen((o) => !o);
            }}
            data-testid="medi-copilot-toggle"
            className="gap-1.5"
          >
            <img src={MEDI_MARK_SRC} alt="" width={16} height={16} />
            {t('photo.bar.medi', { brand: MEDI_BRAND })}
          </Button>
        ) : null}
        <Button size="sm" onClick={() => setExportOpen(true)} data-testid="export-open" data-track="editor.export:open">
          {t('photo.bar.export')}
        </Button>
      </header>

      {psdNotice ? <PsdNotice onDismiss={() => setPsdNotice(false)} /> : null}
      {isLocal && signedIn !== true ? (
        <LocalBanner count={freeProjects} cta={<PhotoUpgradeCta cta={projectsCta} placement="aperture_projects" ctaId="aperture_projects_signup" tier={tierName} track={pa} />} onShown={() => reportProjectsGate('local_banner')} />
      ) : null}
      {uploadOffer && isLocal && signedIn === true ? (
        <UploadOffer
          canUpload={uploadOffer.canUpload}
          busy={offerBusy}
          error={offerError}
          onAccept={() => void acceptOffer()}
          onDismiss={() => setUploadOffer(null)}
          cta={!uploadOffer.canUpload ? <PhotoUpgradeCta cta={projectsCta} placement="aperture_projects" ctaId={`aperture_projects_${projectsCta}`} tier={tierName} track={pa} /> : null}
          onShown={!uploadOffer.canUpload && caps ? () => reportProjectsGate('account_full') : undefined}
        />
      ) : null}

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-0 flex-1" data-section="editor-viewer">
          <PhotoCanvas
            handleRef={canvasRef}
            source={source}
            doc={doc}
            showOriginal={showOriginal}
            split={split}
            onSplitChange={setSplit}
            picking={picking !== null}
            onPick={onPick}
            onReducedPreview={setReduced}
            onRendered={onRendered}
            maskView={maskView}
            viewLayerId={maskLayerId ?? selection}
            fetchMaskBlob={fetchMaskBlob}
            toolActive={mode === 'develop' && tool !== 'none' && tool !== 'eyedropper'}
            ignoreCrop={mode === 'develop' && tool === 'crop'}
            draft={gestureLive}
            overlay={({ view, iw, ih, wrap }) =>
              mode === 'compose' ? <ComposeOverlay view={view} iw={iw} ih={ih} wrap={wrap} /> : <ToolOverlay view={view} iw={iw} ih={ih} wrap={wrap} source={{ width: source.width, height: source.height }} />
            }
          />
          <div className="pointer-events-none absolute bottom-2 start-2 w-48 opacity-90" dir="ltr">
            <HistogramPlot histogram={histogram} className="h-14 w-full" />
          </div>
        </div>

        <aside
          className={cn('flex min-h-0 flex-col border-edge bg-surface-1 md:w-80 md:shrink-0 md:border-s', 'max-md:border-t', sheetOpen ? 'max-md:h-[46dvh]' : 'max-md:h-11')}
          aria-label={t('photo.bar.panelsTab')}
          data-section="editor-inspector"
        >
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-edge px-2 py-1.5" role="tablist">
            <button type="button" className="shrink-0 px-2 text-xs md:hidden" aria-expanded={sheetOpen} onClick={() => setSheetOpen((o) => !o)}>
              {sheetOpen ? '▾' : '▴'}
            </button>
            {tabs.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={panel === p}
                onClick={() => {
                  setPanel(p);
                  setSheetOpen(true);
                }}
                className={cn('shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs', panel === p ? 'bg-primary/15 text-foreground' : 'text-muted-foreground hover:text-foreground')}
              >
                {t(`photo.panels.${p}`)}
              </button>
            ))}
          </div>
          <div className={cn('min-h-0 flex-1 overflow-y-auto', !sheetOpen && 'max-md:hidden')} data-reveal="photo:panel" data-section={panel === 'layers' ? 'editor-layers' : undefined}>
            {panelBody}
          </div>
        </aside>
        {copilotOn && copilotOpen ? (
          <aside
            className={cn('flex min-h-0 flex-col border-edge', phone ? 'fixed inset-x-0 bottom-0 z-40 h-[70dvh] rounded-t-xl border-t shadow-2xl' : 'w-[360px] shrink-0 border-s')}
            data-testid="medi-copilot"
            data-section="editor-medi"
          >
            <CopilotPanel
              adapter={photoCopilotAdapter}
              capabilities={assistantCaps}
              signedIn={signedIn === true}
              tier={tierName}
              track={photoAssistantTrack}
              onClose={() => setCopilotOpen(false)}
            />
          </aside>
        ) : null}
      </div>

      <ExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        doc={doc}
        projectName={name || t('photo.untitled')}
        projectId={serverId}
        file={originalFile ? { blob: originalFile, name: originalFile.name } : localProject?.original ? { blob: localProject.original, name: localProject.fileName } : null}
        signedIn={signedIn === true}
        capabilities={caps}
        originalFile={originalFile}
        tiers={tiers}
        track={pa}
      />
      <ShortcutsSheet open={shortcutsOpen} onOpenChange={setShortcutsOpen} medi={copilotOn} />
      <ConflictDialog open={conflict !== null} onKeepMine={() => void onKeepMine()} onLoadTheirs={() => void onLoadTheirs()} />
      <DraftDialog
        open={!!draft}
        when={draft ? new Date(draft.savedAt).toLocaleString() : ''}
        onRestore={() => {
          // A draft written before MM143 is a version 1 document: converted like an opened one.
          if (draft) void upgradePhotoDoc(draft.document).then((d) => usePhotoStore.getState().mutate('Restore draft', () => d));
          setDraft(null);
        }}
        onDiscard={() => {
          if (draft) void deletePhotoDraft(draft.projectId);
          setDraft(null);
        }}
      />
      <ReplaceLocalDialog open={!!pendingFile} onCancel={() => setPendingFile(null)} onConfirm={() => { const f = pendingFile; setPendingFile(null); if (f) void openFile(f, true); }} />
    </div>
    </ComposeProvider>
    </PhotoSessionProvider>
  );
}

/** MM222: the toolbar's shape button: picks the last-used shape tool (Rectangle at first) and opens the Shape panel, where the four tools are. */
function ShapeToolButton({ label, onPick }: { label: string; onPick: () => void }) {
  const tool = useToolStore((s) => s.composeTool);
  // The last shape tool used (state adjusted during render, not a ref read in render).
  const [last, setLast] = React.useState<ComposeTool>('rect');
  if (isShapeTool(tool) && tool !== last) setLast(tool);
  const active = isShapeTool(tool);
  return (
    <Button
      size="icon"
      variant={active ? 'secondary' : 'ghost'}
      aria-pressed={active}
      aria-label={label}
      title={label}
      data-testid="compose-tool-shape"
      onClick={() => {
        useToolStore.getState().setComposeTool(active ? 'move' : last);
        onPick();
      }}
    >
      <Shapes className="size-4" aria-hidden="true" />
    </Button>
  );
}

/** One of Compose mode's canvas tools (Move, Text). */
function ComposeToolButton({ tool, label, icon }: { tool: 'move' | 'text'; label: string; icon: React.ReactNode }) {
  const active = useToolStore((s) => s.composeTool) === tool;
  return (
    <Button size="icon" variant={active ? 'secondary' : 'ghost'} aria-pressed={active} aria-label={label} title={label} data-testid={`compose-tool-${tool}`} onClick={() => useToolStore.getState().setComposeTool(tool)}>
      {icon}
    </Button>
  );
}
