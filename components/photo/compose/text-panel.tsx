'use client';

/**
 * MM221: the text panel (Compose mode, design APERTURE_CONTENT_LAYERS.md §6.3). Edits the selected
 * text layer; every change re-shapes in the same undo step when the fonts are loaded, else the
 * layer shows "Loading fonts…" and is re-shaped (without an undo step) when they arrive. Sizes are
 * shown as percentages of the photo's height (the doc's H units). No literal plan numbers: the
 * limit line reads `photoContentLayers` through the compose context.
 */
import * as React from 'react';
import { Lock, Plus, Unlock } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { useLocalization } from '@/i18n/useLocalization';
import { patchTextBox, patchTextParams, setTextLock } from '@/lib/photo/contentOps';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { PHOTO_TEXT_FAMILIES, TEXT_MAX_CHARS, contentLayers, isContentLayer, type TextLayer, type TextParams } from '@/lib/photo/photoTypes';
import { shapedIsCurrent } from '@/lib/photo/text/shape';
import { AdjustSlider, PanelSection, ToggleChip } from '../controls';
import { useCompose } from './compose-context';

const pct = (v: number) => Math.round(v * 1000) / 10;

export function TextPanel() {
  const { t } = useLocalization('interface');
  const compose = useCompose();
  const aspect = compose.outW / Math.max(1, compose.outH);
  const selection = usePhotoStore((s) => s.selection);
  const layer = usePhotoStore((s) => {
    const l = s.doc?.layers.find((x) => x.id === s.selection);
    return l && isContentLayer(l) ? l : null;
  });
  const count = usePhotoStore((s) => (s.doc ? contentLayers(s.doc.layers).length : 0));
  const mutate = usePhotoStore.getState().mutate;

  const setParams = (label: string, patch: Partial<TextParams>) => {
    if (!layer) return;
    mutate(label, (d) => patchTextParams(d, layer.id, patch, aspect, compose.shape));
    const next = usePhotoStore.getState().doc?.layers.find((l) => l.id === layer.id);
    if (next && isContentLayer(next)) compose.onTextEdited(next.id, next.params);
    compose.refresh();
  };

  const header = (
    <div className="space-y-2 px-3 pt-3">
      <Button size="sm" variant="outline" className="w-full gap-1.5" onClick={() => compose.addText(null)} data-testid="compose-add-text">
        <Plus className="size-4" aria-hidden="true" />
        {t('photo.compose.addText')}
      </Button>
      {compose.contentLimit !== null ? (
        <p className="text-xs text-muted-foreground" data-testid="compose-limit">
          {t('photo.compose.limit', { used: count, limit: compose.contentLimit })}
        </p>
      ) : null}
      {compose.gated ? (
        <p role="status" className="text-xs" data-testid="compose-gated">
          {t('photo.compose.limitReached', { count: compose.contentLimit ?? count })} {compose.upgrade}
        </p>
      ) : null}
    </div>
  );

  if (!layer) {
    return (
      <div data-testid="panel-text">
        {header}
        <p className="px-3 py-3 text-xs text-muted-foreground">{t('photo.compose.noSelection')}</p>
      </div>
    );
  }

  const p = layer.params;
  const fam = PHOTO_TEXT_FAMILIES.find((f) => f.family === p.family);
  const stale = p.text.length > 0 && !shapedIsCurrent(layer, aspect);

  return (
    <div data-testid="panel-text" key={selection ?? ''}>
      {header}
      <PanelSection
        title={t('photo.compose.text')}
        actions={
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            aria-pressed={!!layer.lock}
            aria-label={layer.lock ? t('photo.compose.unlock') : t('photo.compose.lock')}
            title={layer.lock ? t('photo.compose.unlock') : t('photo.compose.lock')}
            onClick={() => mutate(layer.lock ? 'Unlock text' : 'Lock text', (d) => setTextLock(d, layer.id, !layer.lock))}
          >
            {layer.lock ? <Lock className="size-4" aria-hidden="true" /> : <Unlock className="size-4" aria-hidden="true" />}
          </button>
        }
      >
        <TextArea layer={layer} onCommit={(text) => setParams('Edit text', { text })} label={t('photo.compose.text')} placeholder={t('photo.compose.placeholder')} />
        {stale || compose.fontsLoading ? (
          <p className="text-xs text-muted-foreground" role="status" data-testid="compose-fonts-loading">
            {t('photo.compose.loadingFonts')}
          </p>
        ) : null}
        <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          {t('photo.compose.font')}
          <select className="min-w-0 max-w-[60%] rounded border border-edge bg-surface-2 px-1 py-0.5 text-foreground" value={p.family} onChange={(e) => setParams('Font', { family: e.target.value })} data-testid="compose-font">
            {PHOTO_TEXT_FAMILIES.map((f) => (
              <option key={f.family} value={f.family}>
                {f.family}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-1.5">
          <ToggleChip pressed={p.weight === 700} disabled={!fam?.bold} onClick={() => setParams('Bold', { weight: p.weight === 700 ? 400 : 700 })}>
            {t('photo.compose.bold')}
          </ToggleChip>
          <ToggleChip pressed={p.uppercase} onClick={() => setParams('Uppercase', { uppercase: !p.uppercase })}>
            {t('photo.compose.uppercase')}
          </ToggleChip>
        </div>
        <AdjustSlider label={t('photo.compose.size')} value={pct(p.size)} min={0.5} max={50} step={0.1} defaultValue={6} unit="%" gestureLabel="text.size" onChange={(v) => setParams('Font size', { size: v / 100 })} />
        <AdjustSlider label={t('photo.compose.lineHeight')} value={p.lineHeight} min={0.8} max={3} step={0.05} defaultValue={1.2} gestureLabel="text.lineHeight" onChange={(v) => setParams('Line height', { lineHeight: v })} />
        <AdjustSlider label={t('photo.compose.letterSpacing')} value={p.letterSpacing} min={-0.1} max={0.5} step={0.01} defaultValue={0} gestureLabel="text.letterSpacing" onChange={(v) => setParams('Letter spacing', { letterSpacing: v })} />
        <Choice label={t('photo.compose.align')} value={p.align} options={['left', 'center', 'right'] as const} name={(o) => t(`photo.compose.alignOption.${o}`)} onChange={(align) => setParams('Align text', { align })} />
        <Choice label={t('photo.compose.vAlign')} value={p.vAlign} options={['top', 'middle', 'bottom'] as const} name={(o) => t(`photo.compose.vAlignOption.${o}`)} onChange={(vAlign) => setParams('Align text', { vAlign })} />
        <Choice label={t('photo.compose.wrap')} value={p.wrap} options={['box', 'none'] as const} name={(o) => t(`photo.compose.wrapOption.${o}`)} onChange={(wrap) => setParams('Wrap', { wrap })} />
      </PanelSection>

      <PanelSection title={t('photo.compose.style')}>
        <ColorRow label={t('photo.compose.fill')} color={p.fill.color} alpha={p.fill.alpha} onColor={(color) => setParams('Text color', { fill: { ...p.fill, color } })} onAlpha={(alpha) => setParams('Text color', { fill: { ...p.fill, alpha } })} gesture="text.fill" />
        <Toggle label={t('photo.compose.outline')} on={!!p.outline} onToggle={() => setParams('Outline', { outline: p.outline ? null : { color: '#000000', alpha: 1, width: 0.004 } })} />
        {p.outline ? (
          <>
            <ColorRow label={t('photo.compose.outlineColor')} color={p.outline.color} alpha={p.outline.alpha} onColor={(color) => setParams('Outline', { outline: { ...p.outline!, color } })} onAlpha={(alpha) => setParams('Outline', { outline: { ...p.outline!, alpha } })} gesture="text.outline" />
            <AdjustSlider label={t('photo.compose.outlineWidth')} value={pct(p.outline.width)} min={0} max={2} step={0.05} defaultValue={0.4} unit="%" gestureLabel="text.outlineWidth" onChange={(v) => setParams('Outline', { outline: { ...p.outline!, width: v / 100 } })} />
          </>
        ) : null}
        <Toggle label={t('photo.compose.shadow')} on={!!p.shadow} onToggle={() => setParams('Shadow', { shadow: p.shadow ? null : { color: '#000000', alpha: 0.6, dx: 0.004, dy: 0.004, blur: 0.004 } })} />
        {p.shadow ? (
          <>
            <ColorRow label={t('photo.compose.shadowColor')} color={p.shadow.color} alpha={p.shadow.alpha} onColor={(color) => setParams('Shadow', { shadow: { ...p.shadow!, color } })} onAlpha={(alpha) => setParams('Shadow', { shadow: { ...p.shadow!, alpha } })} gesture="text.shadow" />
            <AdjustSlider label={t('photo.compose.shadowX')} value={pct(p.shadow.dx)} min={-10} max={10} step={0.1} defaultValue={0.4} unit="%" gestureLabel="text.shadowX" onChange={(v) => setParams('Shadow', { shadow: { ...p.shadow!, dx: v / 100 } })} />
            <AdjustSlider label={t('photo.compose.shadowY')} value={pct(p.shadow.dy)} min={-10} max={10} step={0.1} defaultValue={0.4} unit="%" gestureLabel="text.shadowY" onChange={(v) => setParams('Shadow', { shadow: { ...p.shadow!, dy: v / 100 } })} />
            <AdjustSlider label={t('photo.compose.shadowBlur')} value={pct(p.shadow.blur)} min={0} max={2} step={0.05} defaultValue={0.4} unit="%" gestureLabel="text.shadowBlur" onChange={(v) => setParams('Shadow', { shadow: { ...p.shadow!, blur: v / 100 } })} />
          </>
        ) : null}
        <Toggle label={t('photo.compose.background')} on={!!p.background} onToggle={() => setParams('Background', { background: p.background ? null : { color: '#000000', alpha: 0.6, padding: 0.02, radius: 0.2, mode: 'block' } })} />
        {p.background ? (
          <>
            <ColorRow label={t('photo.compose.backgroundColor')} color={p.background.color} alpha={p.background.alpha} onColor={(color) => setParams('Background', { background: { ...p.background!, color } })} onAlpha={(alpha) => setParams('Background', { background: { ...p.background!, alpha } })} gesture="text.background" />
            <AdjustSlider label={t('photo.compose.padding')} value={pct(p.background.padding)} min={0} max={20} step={0.1} defaultValue={2} unit="%" gestureLabel="text.padding" onChange={(v) => setParams('Background', { background: { ...p.background!, padding: v / 100 } })} />
            <AdjustSlider label={t('photo.compose.radius')} value={Math.round(p.background.radius * 100)} min={0} max={50} step={1} defaultValue={20} unit="%" gestureLabel="text.radius" onChange={(v) => setParams('Background', { background: { ...p.background!, radius: v / 100 } })} />
            <Choice label={t('photo.compose.backgroundMode')} value={p.background.mode} options={['block', 'line'] as const} name={(o) => t(`photo.compose.backgroundModeOption.${o}`)} onChange={(mode) => setParams('Background', { background: { ...p.background!, mode } })} />
          </>
        ) : null}
      </PanelSection>

      <PanelSection title={t('photo.compose.box')}>
        <AdjustSlider label={t('photo.compose.rotate')} value={layer.box.rotate} min={-180} max={180} step={0.5} defaultValue={0} unit="°" gestureLabel="text.rotate" onChange={(v) => mutate('Rotate text', (d) => patchTextBox(d, layer.id, { rotate: v }, aspect, compose.shape))} />
        <AdjustSlider label={t('photo.compose.boxWidth')} value={pct(layer.box.w)} min={1} max={200} step={0.5} defaultValue={60} unit="%" gestureLabel="text.boxWidth" onChange={(v) => mutate('Resize text', (d) => patchTextBox(d, layer.id, { w: v / 100 }, aspect, compose.shape))} />
      </PanelSection>
    </div>
  );
}

/** The text field: edits commit on every keystroke (one undo step per typing pause via a gesture). */
function TextArea({ layer, onCommit, label, placeholder }: { layer: TextLayer; onCommit: (v: string) => void; label: string; placeholder: string }) {
  const typing = React.useRef(false);
  const end = () => {
    if (!typing.current) return;
    typing.current = false;
    usePhotoStore.getState().endGesture();
  };
  React.useEffect(() => () => end(), []);
  return (
    <textarea
      aria-label={label}
      placeholder={placeholder}
      value={layer.params.text}
      maxLength={TEXT_MAX_CHARS}
      rows={3}
      dir="auto"
      data-testid="compose-text"
      className="w-full resize-y rounded border border-edge bg-background px-2 py-1 text-sm"
      onChange={(e) => {
        if (!typing.current) {
          typing.current = true;
          usePhotoStore.getState().beginGesture('text.text');
        }
        onCommit(e.target.value);
      }}
      onBlur={end}
    />
  );
}

function Choice<T extends string>({ label, value, options, name, onChange }: { label: string; value: T; options: readonly T[]; name: (o: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground" role="group" aria-label={label}>
      <span>{label}</span>
      <div className="flex gap-1">
        {options.map((o) => (
          <ToggleChip key={o} pressed={value === o} onClick={() => onChange(o)} className="min-h-7 px-2">
            {name(o)}
          </ToggleChip>
        ))}
      </div>
    </div>
  );
}

function Toggle({ label, on, onToggle }: { label: string; on: boolean; onToggle: () => void }) {
  return (
    <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
      {label}
      <input type="checkbox" checked={on} onChange={onToggle} className="size-4 accent-primary" />
    </label>
  );
}

function ColorRow({ label, color, alpha, onColor, onAlpha, gesture }: { label: string; color: string; alpha: number; onColor: (c: string) => void; onAlpha: (a: number) => void; gesture: string }) {
  const { t } = useLocalization('interface');
  return (
    <div className="space-y-1">
      <label className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        {label}
        <input type="color" aria-label={label} value={color} className="h-7 w-10 rounded border border-edge bg-transparent" onChange={(e) => onColor(e.target.value.toLowerCase())} />
      </label>
      <AdjustSlider label={t('photo.compose.opacity')} value={Math.round(alpha * 100)} min={0} max={100} step={1} defaultValue={100} unit="%" gestureLabel={`${gesture}Alpha`} onChange={(v) => onAlpha(v / 100)} />
    </div>
  );
}
