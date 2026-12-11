/**
 * MM209: how Darkroom names a connected AI app and the tools it calls, in the user's language.
 * The API sends a closed app vocabulary and fixed tool names (never free text), so every name
 * here comes from the locale files; an unknown tool reads as a plain "made an edit".
 */
import type { ConnectorApp } from '@/lib/connector/api';
import { parseConnectorHistoryLabel } from '@/lib/connector/link';
import { AGENT_HISTORY_PREFIX } from '@/lib/studioStore';

type T = (key: string, opts?: Record<string, unknown>) => string;

/** Every tool whose name the banner can show (the API's toolspec.go plus the read and plan tools). */
export const CONNECTOR_TOOL_NAMES = [
  'get_project',
  'get_transcript',
  'propose_plan',
  'split',
  'trim',
  'move_clip',
  'delete_clip',
  'cut_range',
  'grade',
  'apply_look',
  'set_transition',
  'set_transform',
  'set_keyframes',
  'set_canvas',
  'add_title',
  'set_caption_style',
  'set_caption_words',
  'set_speed',
  'freeze_frame',
  'audio_preset',
  'set_volume',
  'set_ducking',
  'add_marker',
  'add_clip',
] as const;

const KNOWN = new Set<string>(CONNECTOR_TOOL_NAMES);

export const connectorAppName = (t: T, app: ConnectorApp | null): string => t(`contentStudio.connector.apps.${app ?? 'other'}`);

export const connectorToolName = (t: T, tool: string): string =>
  t(`contentStudio.connector.tools.${KNOWN.has(tool) ? tool : 'other'}`);

/**
 * An undo label as the tooltip shows it: "Claude: Cut the pauses" (the app's own summary) or
 * "Claude: Cut a time range" (the tool's name when the app gave none). Null for any other label.
 */
export function connectorHistoryText(label: string, t: T): string | null {
  if (!label.startsWith(AGENT_HISTORY_PREFIX)) return null;
  const parsed = parseConnectorHistoryLabel(label);
  if (!parsed) return null;
  const step = parsed.summary ?? connectorToolName(t, parsed.tool ?? '');
  return t('contentStudio.connector.historyLabel', { app: connectorAppName(t, parsed.app), step });
}
