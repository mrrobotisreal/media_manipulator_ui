import { getServerT } from '@/lib/i18n/server';
import { localizeHref } from '@/i18n/locales';
import type { EmbeddedMediaKind } from '@/components/embedded-tool-panel';
import {
  SPECIALIZED_DROPZONES,
  describePanelChrome,
  describeUploadLimits,
  type PanelChromeInput,
} from '@/components/tools/panel-chrome';
import { UPLOAD_LIMITS_KEYS, YOUR_FILES_PATH, uploadLimitsSizers, type UploadLimitsTranslate } from '@/lib/auth/uploadLimitsCopy';
import type { ToolPanelShellLabels } from '@/components/tools/tool-panel-shell';

/**
 * MM88: SERVER COMPONENTS ONLY (it reads every locale through `getServerT`). Resolves the
 * strings of the server-rendered tool shell for the page's locale; the result is plain data,
 * passed to `EmbeddedToolPanelClient` as `shellLabels`.
 */
export function getToolPanelShellLabels(
  panel: EmbeddedMediaKind | (PanelChromeInput & { defaultAIImageOperation?: string }),
  locale?: string,
): ToolPanelShellLabels {
  const loc = locale ?? 'en-US';
  const t = getServerT('interface', loc);
  const input: PanelChromeInput & { defaultAIImageOperation?: string } =
    typeof panel === 'string' ? { defaultMediaKind: panel } : panel;
  const mediaKind = input.defaultMediaKind;
  const focusedTask = describePanelChrome(input).specializedPanel;
  const focused = focusedTask ? SPECIALIZED_DROPZONES[focusedTask] : undefined;
  // MM178: the same words and stand-ins UploadLimitsLine builds on the client.
  const tr: UploadLimitsTranslate = (key, values) => (values ? t(key, { values }) : t(key));
  const sizers = uploadLimitsSizers({ ...describeUploadLimits(input), locale: loc, t: tr });
  const pending = tr(UPLOAD_LIMITS_KEYS.pending);
  return {
    uploadLimits: { pending, sizers: [pending, sizers.guest, sizers.account], yourFilesHref: localizeHref(YOUR_FILES_PATH, loc) },
    specialized: focused
      ? {
          dropHere: t('specializedToolShell.dropHere', { values: { hint: t(focused.hintKey) } }),
          selectHint: t('specializedToolShell.selectHint'),
          selectFile: t('specializedToolShell.selectFile'),
        }
      : undefined,
    sectionAria: t('embeddedToolPanel.sectionAria'),
    tryItNow: t('embeddedToolPanel.tryItNow'),
    dragDrop: t('embeddedToolPanel.dragDrop', {
      values: { kind: t(`embeddedToolPanel.mediaKinds.${mediaKind}`) },
    }),
    selectHint: t('embeddedToolPanel.selectHint'),
    selectFile: t('embeddedToolPanel.selectFile'),
    recommendedOutput: t('embeddedToolPanel.recommendedOutput'),
    outputLocked: t('embeddedToolPanel.outputLocked'),
    expectedInput: t('embeddedToolPanel.expectedInput'),
    accepts: t('embeddedToolPanel.accepts'),
    footerHref: localizeHref('/', loc),
    footerPrefix: t('embeddedToolPanel.needFullPrefix'),
    footerLink: t('embeddedToolPanel.openFullConverter'),
    footerSuffix: t('embeddedToolPanel.needFullSuffix'),
  };
}

