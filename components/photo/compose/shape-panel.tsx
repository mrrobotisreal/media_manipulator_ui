'use client';

/**
 * MM222: the shape panel (Compose mode, design APERTURE_CONTENT_LAYERS.md §7). Picks a drawing tool
 * and edits the selected shape: corner rounding (rectangles), arrow heads (lines), the fill (none,
 * a colour, or a two-stop gradient whose ends are dragged on the photo), the outline (colour,
 * width, line style) and the box. Widths are percentages of the photo's height (the doc's H
 * units). The plan's limit line counts text and shapes together.
 */
import * as React from 'react';
import { Circle, Lock, MoveUpRight, Pentagon, Square, Unlock } from 'lucide-react';

import { useLocalization } from '@/i18n/useLocalization';
import { patchShape, patchShapeParams, setContentLock } from '@/lib/photo/contentOps';
import { usePhotoStore } from '@/lib/photo/photoStore';
import { SHAPE_DASHES, contentLayers, isShapeLayer, type ShapeKind, type ShapeParams } from '@/lib/photo/photoTypes';
import { SHAPE_TOOLS, useToolStore } from '@/lib/photo/toolStore';
import { AdjustSlider, PanelSection, ToggleChip } from '../controls';
import { Choice, ColorRow, ContentLimitLines, Toggle } from './compose-controls';

const pct = (v: number) => Math.round(v * 1000) / 10;

export const SHAPE_ICONS: Record<ShapeKind, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' }>> = { rect: Square, ellipse: Circle, line: MoveUpRight, polygon: Pentagon };

const DEFAULT_STROKE: NonNullable<ShapeParams['stroke']> = { color: '#ffffff', alpha: 1, width: 0.004, dash: 'solid' };
const DEFAULT_FILL: NonNullable<ShapeParams['fill']> = { color: '#ffffff', alpha: 0.35, gradient: null };

export function ShapePanel() {
  const { t } = useLocalization('interface');
  const selection = usePhotoStore((s) => s.selection);
  const layer = usePhotoStore((s) => {
    const l = s.doc?.layers.find((x) => x.id === s.selection);
    return isShapeLayer(l) ? l : null;
  });
  const count = usePhotoStore((s) => (s.doc ? contentLayers(s.doc.layers).length : 0));
  const tool = useToolStore((s) => s.composeTool);
  const mutate = usePhotoStore.getState().mutate;

  const setParams = (label: string, patch: Partial<ShapeParams>) => {
    if (!layer) return;
    mutate(label, (d) => patchShapeParams(d, layer.id, patch));
  };

  const header = (
    <div className="space-y-2 px-3 pt-3">
      <div role="group" aria-label={t('photo.compose.drawShape')} className="grid grid-cols-4 gap-1" data-testid="shape-tools">
        {SHAPE_TOOLS.map((k) => {
          const Icon = SHAPE_ICONS[k];
          return (
            <ToggleChip key={k} pressed={tool === k} onClick={() => useToolStore.getState().setComposeTool(tool === k ? 'move' : k)} className="flex min-h-9 flex-col items-center justify-center gap-0.5 px-1 py-1 text-[11px]">
              <Icon className="size-4" aria-hidden="true" />
              <span className="truncate">{t(`photo.compose.shapeKind.${k}`)}</span>
            </ToggleChip>
          );
        })}
      </div>
      <ContentLimitLines count={count} />
    </div>
  );

  if (!layer) {
    return (
      <div data-testid="panel-shape">
        {header}
        <p className="px-3 py-3 text-xs text-muted-foreground">{t(tool === 'polygon' ? 'photo.compose.polygonHint' : 'photo.compose.noShapeSelection')}</p>
      </div>
    );
  }

  const p = layer.params;
  const isLine = p.shape === 'line';
  const fill = p.fill;
  const stroke = p.stroke;
  const strokeOn = !!stroke;

  return (
    <div data-testid="panel-shape" data-shape={p.shape} key={selection ?? ''}>
      {header}
      <PanelSection
        title={t(`photo.compose.shapeKind.${p.shape}`)}
        actions={
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground"
            aria-pressed={!!layer.lock}
            aria-label={layer.lock ? t('photo.compose.unlock') : t('photo.compose.lock')}
            title={layer.lock ? t('photo.compose.unlock') : t('photo.compose.lock')}
            onClick={() => mutate(layer.lock ? 'Unlock shape' : 'Lock shape', (d) => setContentLock(d, layer.id, !layer.lock))}
          >
            {layer.lock ? <Lock className="size-4" aria-hidden="true" /> : <Unlock className="size-4" aria-hidden="true" />}
          </button>
        }
      >
        {p.shape === 'rect' ? (
          <AdjustSlider label={t('photo.compose.radius')} value={Math.round((p.radius ?? 0) * 100)} min={0} max={50} step={1} defaultValue={0} unit="%" gestureLabel="shape.radius" onChange={(v) => setParams('Corner rounding', { radius: v / 100 })} />
        ) : null}
        {isLine ? (
          <Choice
            label={t('photo.compose.arrow')}
            value={p.arrow ?? 'none'}
            options={['none', 'end', 'both'] as const}
            name={(o) => t(`photo.compose.arrowOption.${o}`)}
            onChange={(arrow) => {
              useToolStore.getState().setLineArrow(arrow);
              setParams('Arrow heads', { arrow });
            }}
          />
        ) : null}
        {p.shape === 'polygon' ? <p className="text-xs text-muted-foreground">{t('photo.compose.polygonPoints', { count: p.points?.length ?? 0 })}</p> : null}
      </PanelSection>

      {!isLine ? (
        <PanelSection title={t('photo.compose.shapeFill')}>
          <Toggle label={t('photo.compose.shapeFill')} on={!!fill} onToggle={() => setParams('Shape fill', { fill: fill ? null : DEFAULT_FILL })} />
          {fill ? (
            <>
              <Choice
                label={t('photo.compose.fillType')}
                value={fill.gradient ? 'gradient' : 'solid'}
                options={['solid', 'gradient'] as const}
                name={(o) => t(`photo.compose.fillTypeOption.${o}`)}
                onChange={(v) => setParams('Gradient', { fill: { ...fill, gradient: v === 'gradient' ? { color: '#000000', alpha: fill.alpha, from: { x: 0.5, y: 0 }, to: { x: 0.5, y: 1 } } : null } })}
              />
              <ColorRow label={fill.gradient ? t('photo.compose.gradientStart') : t('photo.compose.fill')} color={fill.color} alpha={fill.alpha} onColor={(color) => setParams('Shape fill', { fill: { ...fill, color } })} onAlpha={(alpha) => setParams('Shape fill', { fill: { ...fill, alpha } })} gesture="shape.fill" />
              {fill.gradient ? (
                <>
                  <ColorRow
                    label={t('photo.compose.gradientEnd')}
                    color={fill.gradient.color}
                    alpha={fill.gradient.alpha}
                    onColor={(color) => setParams('Gradient', { fill: { ...fill, gradient: { ...fill.gradient!, color } } })}
                    onAlpha={(alpha) => setParams('Gradient', { fill: { ...fill, gradient: { ...fill.gradient!, alpha } } })}
                    gesture="shape.gradient"
                  />
                  <p className="text-xs text-muted-foreground" data-testid="shape-gradient-hint">
                    {t('photo.compose.gradientHint')}
                  </p>
                </>
              ) : null}
            </>
          ) : null}
        </PanelSection>
      ) : null}

      <PanelSection title={isLine ? t('photo.compose.shapeKind.line') : t('photo.compose.outline')}>
        {!isLine ? <Toggle label={t('photo.compose.outline')} on={strokeOn} onToggle={() => setParams('Shape outline', { stroke: stroke ? null : DEFAULT_STROKE })} /> : null}
        {stroke ? (
          <>
            <ColorRow
              label={isLine ? t('photo.compose.lineColor') : t('photo.compose.outlineColor')}
              color={stroke.color}
              alpha={stroke.alpha}
              onColor={(color) => setParams('Shape outline', { stroke: { ...stroke, color } })}
              onAlpha={(alpha) => setParams('Shape outline', { stroke: { ...stroke, alpha } })}
              gesture="shape.stroke"
            />
            <AdjustSlider
              label={isLine ? t('photo.compose.lineWidth') : t('photo.compose.outlineWidth')}
              value={pct(stroke.width)}
              min={isLine ? 0.1 : 0}
              max={5}
              step={0.05}
              defaultValue={isLine ? 0.6 : 0.4}
              unit="%"
              gestureLabel="shape.strokeWidth"
              onChange={(v) => setParams('Shape outline', { stroke: { ...stroke, width: v / 100 } })}
            />
            <Choice label={t('photo.compose.dash')} value={stroke.dash} options={SHAPE_DASHES} name={(o) => t(`photo.compose.dashOption.${o}`)} onChange={(dash) => setParams('Line style', { stroke: { ...stroke, dash } })} />
          </>
        ) : null}
      </PanelSection>

      <PanelSection title={t('photo.compose.box')}>
        <AdjustSlider label={t('photo.compose.rotate')} value={layer.box.rotate} min={-180} max={180} step={0.5} defaultValue={0} unit="°" gestureLabel="shape.rotate" onChange={(v) => mutate('Rotate shape', (d) => patchShape(d, layer.id, { box: { rotate: v } }))} />
        <AdjustSlider label={t('photo.compose.boxWidth')} value={pct(layer.box.w)} min={1} max={200} step={0.5} defaultValue={30} unit="%" gestureLabel="shape.boxWidth" onChange={(v) => mutate('Resize shape', (d) => patchShape(d, layer.id, { box: { w: v / 100 } }))} />
        <AdjustSlider label={t('photo.compose.boxHeight')} value={pct(layer.box.h)} min={1} max={200} step={0.5} defaultValue={20} unit="%" gestureLabel="shape.boxHeight" onChange={(v) => mutate('Resize shape', (d) => patchShape(d, layer.id, { box: { h: v / 100 } }))} />
      </PanelSection>
    </div>
  );
}
