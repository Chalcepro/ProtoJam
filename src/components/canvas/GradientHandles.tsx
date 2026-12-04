import React from 'react';
import { UIElement, FillLayer } from '../../types/components';
import { useProjectStore } from '../../store/useProjectStore';
import { fillsOf, gradPoints } from '../../lib/paint';
import { startGesture } from '../../lib/gesture';

type Pt = { x: number; y: number };

// Figma's on-canvas gradient handles, shown while a gradient's paint editor is
// open: a line from the start handle to the end handle (radial: centre to edge,
// angular: centre and its start direction) with a dot per colour stop on it.
// Drag the ends to move / turn / stretch the gradient, drag a stop dot along the
// line to move that stop. Drawn in the element's own box (w x h), inside the
// selection box, so it turns with the element.
export const GradientHandles: React.FC<{ element: UIElement; w: number; h: number; zoom: number }> = ({ element, w, h, zoom }) => {
  const editing = useProjectStore(s => s.editingFill);
  if (!editing || editing.elementId !== element.id) return null;
  const fills = fillsOf(element);
  const f = fills.find(x => x.id === editing.fillId);
  if (!f || !f.gradient || !(f.type === 'linear' || f.type === 'radial' || f.type === 'angular')) return null;

  const { from, to } = gradPoints(f, w, h);
  const stops = f.gradient.stops;
  const px = (p: Pt) => ({ x: p.x * w, y: p.y * h });
  const A = px(from), B = px(to);
  const R = 7 / zoom, r = 5 / zoom, line = 1.5 / zoom;

  const write = (g: Partial<NonNullable<FillLayer['gradient']>>) => {
    // keep the panel's Angle in step with where the handles point
    if (g.from && g.to) g.angle = Math.round(((Math.atan2((g.to.x - g.from.x) * w, -(g.to.y - g.from.y) * h) * 180) / Math.PI + 360) % 360);
    const next = fills.map(x => x.id === f.id ? { ...x, gradient: { ...x.gradient!, ...g } } : x);
    useProjectStore.getState().updateElementStyle(element.id, { fills: next });
  };

  // where the pointer is, in 0-1 of the box (undoing the zoom; the box's own
  // rotation is undone by measuring against the handle layer's corners)
  const local = (layer: SVGSVGElement, ev: PointerEvent): Pt => {
    const m = layer.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    return { x: p.x / w, y: p.y / h };
  };

  const drag = (what: 'from' | 'to' | number, e: React.PointerEvent<SVGElement>) => {
    e.stopPropagation(); e.preventDefault();
    const layer = (e.currentTarget as SVGElement).ownerSVGElement!;
    const st = [...stops];
    const move = (ev: PointerEvent) => {
      const p = local(layer, ev);
      if (what === 'from') write({ from: p, to });
      else if (what === 'to') write({ from, to: p });
      else {
        // a stop slides along the line: its share of the way from start to end
        const dx = (to.x - from.x) * w, dy = (to.y - from.y) * h, len2 = dx * dx + dy * dy || 1;
        const t = (((p.x - from.x) * w) * dx + ((p.y - from.y) * h) * dy) / len2;
        st[what] = { ...st[what], offset: Math.round(Math.max(0, Math.min(1, t)) * 100) };
        write({ from, to, stops: [...st] });
      }
    };
    const off = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); };
    const up = () => {
      off(); end();
      if (typeof what === 'number') write({ from, to, stops: [...st].sort((a, b) => a.offset - b.offset) });
      useProjectStore.getState().pushHistory();
    };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
    const end = startGesture(() => off());
  };

  const dot = (p: { x: number; y: number }, fill: string, size: number, onDown: (e: React.PointerEvent<SVGElement>) => void, title: string, key?: React.Key) => (
    <circle key={key} cx={p.x} cy={p.y} r={size} fill={fill} stroke="#fff" strokeWidth={2 / zoom}
            style={{ cursor: 'move', pointerEvents: 'auto', filter: 'drop-shadow(0 0 1px rgba(0,0,0,.6))' }} onPointerDown={onDown}>
      <title>{title}</title>
    </circle>
  );

  return (
    <svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 5 }}>
      {f.type === 'radial' && <circle cx={A.x} cy={A.y} r={Math.hypot(B.x - A.x, B.y - A.y)} fill="none" stroke="#fff" strokeDasharray={`${4 / zoom} ${3 / zoom}`} strokeWidth={line} opacity={.7} />}
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#000" strokeOpacity={.35} strokeWidth={line + 2 / zoom} />
      <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="#fff" strokeWidth={line} />
      {stops.map((s, k) => {
        if (k === 0 || k === stops.length - 1) return null;     // the ends are the handles
        const t = s.offset / 100;
        return dot({ x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t }, s.color, r, e => drag(k, e), `Stop ${s.offset}% - drag along the line`, k);
      })}
      {dot(A, stops[0]?.color || '#fff', R, e => drag('from', e), f.type === 'linear' ? 'Start - drag to move' : 'Centre - drag to move')}
      {dot(B, stops[stops.length - 1]?.color || '#fff', R, e => drag('to', e), f.type === 'linear' ? 'End - drag to turn or stretch' : f.type === 'radial' ? 'Edge - drag to resize' : 'Start direction - drag to turn')}
    </svg>
  );
};
