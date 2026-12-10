'use client';

import React from 'react';
import Link from 'next/link';
import { Clapperboard, Sparkles, Plus, ArrowLeft, Clock, Loader2, Video } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { useLocalization } from '@/i18n/useLocalization';
import { useLocalizedHref } from '@/i18n/useLocalizedHref';
import { analytics, EVENTS, normalizeMediaKind, safeFileExtension, sizeInMb } from '@/lib/analytics';
import { studioHost } from '@/lib/studio/telemetry';
import { clampCanvas } from '@/lib/studio/exportOptions';
import { useCreateProject, useRecentProjects } from '@/lib/useStudioProject';
import Editor from './editor';
import FocusableEditorShell from './focusable-editor-shell';
import { useFocusMode } from './useFocusMode';
import { Panel } from '@/components/darkroom/panel';
import { useRecorderHandoff } from '@/lib/recorder/useRecorderHandoff';
import { usePendingStudioRecording } from '@/lib/recorder/pendingStudioRecording';
// import Breadcrumbs from '../tool-landing-page';
// import { useToolPages } from '@/i18n/useToolPages';
// import type { ToolPageContent } from '@/content/toolPages';

// Canvas presets (part 20): the four aspect ratios people actually deliver, each
// at its standard working size, plus the original 720p/4K sizes and Custom.
const RESOLUTIONS = [
  { key: '1920x1080', label: '16:9 — 1920×1080', width: 1920, height: 1080 },
  { key: '1080x1920', label: '9:16 — 1080×1920', width: 1080, height: 1920 },
  { key: '1080x1080', label: '1:1 — 1080×1080', width: 1080, height: 1080 },
  { key: '1080x1350', label: '4:5 — 1080×1350', width: 1080, height: 1350 },
  { key: '1280x720', label: '720p — 1280×720', width: 1280, height: 720 },
  { key: '3840x2160', label: '4K — 3840×2160', width: 3840, height: 2160 },
  { key: 'custom', label: 'Custom…', width: 1920, height: 1080 },
];
const FPS_OPTIONS = [24, 30, 60];

interface ContentStudioPageProps {
  /**
   * Render only the editor, with no page shell of its own.
   *
   * The host is slotted into `ToolLandingPage` as its `panel`, which already
   * supplies the width cap, the horizontal gutter, the `Panel` surface, and an
   * `<h1>` + tagline + breadcrumbs. Repeating all of that here nested a second
   * `max-w` / `px-4` / `Panel` inside the first — at 360px that left the editor
   * roughly 48px of usable width (B10) — and put a second `<h1>` on the page.
   *
   * `studio-host-client.tsx` is the only mount point, so this is effectively
   * always on; the standalone path is kept for a future non-embedded route.
   */
  embedded?: boolean;
}

/**
 * Content Studio host page. Switches between the entry screen (new project +
 * recents) and the live editor. The header chrome is shared across both.
 */
const ContentStudioPage: React.FC<ContentStudioPageProps> = ({ embedded = false }) => {
  const { t } = useLocalization('interface');
  const localized = useLocalizedHref();
  // const { toolPages } = useToolPages();
  const [openProjectId, setOpenProjectId] = React.useState<string | null>(null);
  // Focus/fullscreen state lives at the host level: the host owns the portal
  // decision (relocating the editor to a full-viewport overlay) while keeping
  // the Editor instance mounted, so editing state survives the toggle.
  const focusMode = useFocusMode();
  const { enterFocus, exitFocus } = focusMode;

  // MM203: a recording sent from /tools/recorder ("Edit in Darkroom"). It waits until a
  // project is created or opened; that project's media bin uploads it (record-menu.tsx).
  const setPendingRecording = usePendingStudioRecording((s) => s.set);
  useRecorderHandoff('content-studio', (file) => {
    setPendingRecording(file);
    trackHandoffChoice(file);
  });

  // Creating or opening a project goes straight to the full-page editor, like
  // Aperture and Motion (Mitch, 2026-11-05). The CreaTV embed stays inline.
  const openProject = React.useCallback(
    (id: string) => {
      setOpenProjectId(id);
      if (!embedded) enterFocus();
    },
    [embedded, enterFocus],
  );
  const closeProject = React.useCallback(() => {
    exitFocus();
    setOpenProjectId(null);
  }, [exitFocus]);

  const body = openProjectId ? (
    <FocusableEditorShell focused={focusMode.focused} containerRef={focusMode.containerRef}>
      <Editor projectId={openProjectId} onClose={closeProject} focusMode={focusMode} />
    </FocusableEditorShell>
  ) : (
    <EntryScreen onOpen={openProject} />
  );

  if (embedded) return body;

  return (
    <div className="max-w-[1800px] mx-auto my-4 px-4">
      <Panel level="1">
          <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between mb-6">
            {/* <Breadcrumbs tool={toolPages.find((t) => t.slug === 'content-studio')! as ToolPageContent} /> */}
            <div className="flex items-start gap-4">
              <div className="shrink-0 mt-1 rounded-lg bg-primary/10 p-3">
                <Clapperboard className="w-8 h-8 text-primary" />
              </div>
              <div>
                <div className="flex items-center gap-3">
                  <h1 className="text-2xl md:text-3xl font-bold text-card-foreground leading-tight">
                    {t('contentStudio.title')}
                  </h1>
                  <Badge className="bg-data text-data-foreground hover:bg-data">
                    <Sparkles className="w-3 h-3" />
                    {t('contentStudio.badge')}
                  </Badge>
                </div>
                <p className="text-sm text-muted-foreground mt-1 max-w-3xl">{t('contentStudio.tagline')}</p>
              </div>
            </div>
            <Link
              href={localized('/tools')}
              className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-card-foreground transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              {t('contentStudio.backToTools')}
            </Link>
          </header>

          {body}
      </Panel>
    </div>
  );
};

/** The recorder hand-off is the tool funnel's file choice for Darkroom (`source: recorder`). */
function trackHandoffChoice(file: File) {
  analytics.track(
    EVENTS.FILE_SELECTED,
    {
      file_extension: safeFileExtension(file.name),
      size_bytes: file.size,
      file_size_mb: sizeInMb(file.size),
      media_kind: normalizeMediaKind(file.type.split('/')[0]),
      source: 'recorder',
    },
    { tool_slug: 'content-studio', media_kind: normalizeMediaKind(file.type.split('/')[0]) },
  );
}

/** Shown on the entry screen while a recording from the recorder waits for a project. */
function PendingRecordingNote() {
  const { t } = useLocalization('interface');
  const file = usePendingStudioRecording((s) => s.file);
  if (!file) return null;
  return (
    <p role="status" className="mb-4 flex items-start gap-2 rounded-md border border-data/40 bg-data/10 px-3 py-2 text-sm text-foreground" data-testid="studio-pending-recording">
      <Video className="mt-0.5 size-4 shrink-0 text-data" aria-hidden="true" />
      <span>{t('contentStudio.recordingWaiting', { name: file.name })}</span>
    </p>
  );
}

const EntryScreen: React.FC<{ onOpen: (id: string) => void }> = ({ onOpen }) => {
  const { t, formatDate } = useLocalization('interface');
  const recents = useRecentProjects();
  /**
   * Content Studio's funnel is not the tool funnel.
   *
   * There is no file_selected → job_started shape here: a visitor creates a project, edits
   * for twenty minutes, and may never export. Part 10 (ADR ws/0003) gave the editor
   * first-class `studio_*` events in place of the old `feature_used` escape hatch, and
   * project_created vs project_opened is the one distinction that matters most:
   * new projects measure acquisition into the editor, opened ones measure whether anybody
   * comes back to work they started.
   */
  const createProject = useCreateProject((project) => {
    analytics.track(EVENTS.STUDIO_PROJECT_CREATED, { host: studioHost() }, { feature: 'studio' });
    onOpen(project.id);
  });

  const [name, setName] = React.useState('');
  const [resKey, setResKey] = React.useState(RESOLUTIONS[0].key);
  const [fps, setFps] = React.useState('30');
  const [customW, setCustomW] = React.useState('1920');
  const [customH, setCustomH] = React.useState('1080');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = RESOLUTIONS.find((r) => r.key === resKey) ?? RESOLUTIONS[0];
    const size = res.key === 'custom' ? clampCanvas(Number(customW), Number(customH)) : { width: res.width, height: res.height };
    createProject.mutate({
      name: name.trim() || 'Untitled project',
      fps: Number(fps),
      width: size.width,
      height: size.height,
    });
  };

  return (
    <>
    <PendingRecordingNote />
    <div className="grid gap-6 lg:grid-cols-3" data-section="studio-projects">
      {/* new project */}
      <form onSubmit={submit} className="space-y-4 rounded-lg border border-edge border-l-2 border-l-data bg-surface-1 p-4 shadow-[inset_0_1px_0_var(--edge-highlight)] sm:p-6">
        <div className="flex items-center gap-2">
          <Plus className="w-5 h-5 text-data" />
          <h2 className="text-lg font-semibold text-card-foreground">{t('contentStudio.newProject.title')}</h2>
        </div>

        <div className="space-y-2">
          <Label htmlFor="cs-name">{t('contentStudio.newProject.name')}</Label>
          <Input id="cs-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('contentStudio.newProject.namePlaceholder')} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="cs-resolution">{t('contentStudio.newProject.resolution')}</Label>
          <Select value={resKey} onValueChange={setResKey}>
            {/* Radix renders the trigger as a <button role="combobox">, which a
                sibling <Label> cannot name. It needs its own. */}
            <SelectTrigger id="cs-resolution" aria-label={t('contentStudio.newProject.resolution')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RESOLUTIONS.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {resKey === 'custom' && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="cs-custom-w">{t('contentStudio.canvas.width')}</Label>
              <Input id="cs-custom-w" inputMode="numeric" value={customW} onChange={(e) => setCustomW(e.target.value.replace(/\D/g, ''))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cs-custom-h">{t('contentStudio.canvas.height')}</Label>
              <Input id="cs-custom-h" inputMode="numeric" value={customH} onChange={(e) => setCustomH(e.target.value.replace(/\D/g, ''))} />
            </div>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="cs-fps">{t('contentStudio.newProject.fps')}</Label>
          <Select value={fps} onValueChange={setFps}>
            <SelectTrigger id="cs-fps" aria-label={t('contentStudio.newProject.fps')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FPS_OPTIONS.map((f) => (
                <SelectItem key={f} value={String(f)}>
                  {f} fps
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" className="w-full" disabled={createProject.isPending}>
          {createProject.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Plus className="w-4 h-4 mr-2" />}
          {t('contentStudio.newProject.create')}
        </Button>
      </form>

      {/* recents */}
      <Panel level="2" as="section" className="lg:col-span-2">
        <h2 className="text-lg font-semibold text-card-foreground mb-3 flex items-center gap-2">
          <Clock className="w-4 h-4 text-primary" />
          {t('contentStudio.recents.title')}
        </h2>
        {recents.isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            {t('contentStudio.recents.loading')}
          </p>
        ) : recents.isError ? (
          <p className="text-sm text-destructive">{t('contentStudio.recents.error')}</p>
        ) : recents.data && recents.data.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {recents.data.map((project) => (
              <li key={project.id}>
                <button
                  type="button"
                  onClick={() => {
                    analytics.track(
                      EVENTS.STUDIO_PROJECT_OPENED,
                      { host: studioHost() },
                      { feature: 'studio' },
                    );
                    onOpen(project.id);
                  }}
                  className="w-full text-left rounded-lg border border-border bg-background/40 p-3 hover:bg-muted/40 transition-colors"
                >
                  <span className="block font-medium text-card-foreground truncate">{project.name}</span>
                  <span className="block text-xs text-muted-foreground mt-0.5">
                    {project.width}×{project.height} · {project.fps} fps · {formatDate(project.updatedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t('contentStudio.recents.empty')}</p>
        )}
      </Panel>
    </div>
    </>
  );
};

export default ContentStudioPage;
