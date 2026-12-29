/* Drawings over the frame. The SVG sits exactly over the video's displayed frame and uses 0..1 coordinates, so a
   stroke means the same place at any size. In draw mode it captures one pointer (a finger, a pen or the mouse) and
   only then blocks touch scrolling; otherwise it lets taps through to the player.
   The stroke being drawn is painted straight to the DOM once per frame; React only hears about finished strokes. */
import { memo, useEffect, useRef, type PointerEvent as RPointerEvent } from 'react';
import type { Stroke } from '@/data/types';
import { clamp, NOTE_INK, simplify, strokePath } from './model';

/** Points closer than this (in screen pixels) are dropped while drawing; RDP then removes the rest of the noise. */
const MIN_STEP_PX = 2;
const SIMPLIFY_PX = 0.75;

export const DrawingLayer = memo(function DrawingLayer({ shown, draft, active, onStroke, onTap }: {
  /** strokes of notes that are visible right now */
  shown: { id: string; strokes: Stroke[] }[];
  /** strokes attached to the note being written */
  draft: Stroke[];
  active: boolean;
  onStroke: (s: Stroke) => void;
  /** given, a press that does not move is a click (play, pause) and leaves no dot */
  onTap?: () => void;
}) {
  const liveRef = useRef<SVGPathElement | null>(null);
  const pts = useRef<[number, number][] | null>(null);
  const rect = useRef<DOMRect | null>(null);
  const pid = useRef<number | null>(null);
  const raf = useRef(0);

  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);
  // leaving draw mode mid-stroke drops the stroke cleanly
  useEffect(() => {
    if (active) return;
    pid.current = null;
    pts.current = null;
    liveRef.current?.setAttribute('d', '');
  }, [active]);

  const paint = () => {
    raf.current = 0;
    const p = pts.current, r = rect.current, el = liveRef.current;
    if (!p || !r || !el) return;
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    el.setAttribute('d', strokePath(p.map(([x, y]) => [x / w, y / h])));
  };
  const schedule = () => { if (!raf.current) raf.current = requestAnimationFrame(paint); };
  const local = (cx: number, cy: number): [number, number] => {
    const r = rect.current!;
    return [clamp(cx - r.left, 0, r.width), clamp(cy - r.top, 0, r.height)];
  };

  const down = (e: RPointerEvent<SVGSVGElement>) => {
    if (!active || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.stopPropagation();
    if (pid.current !== null) return; // one finger draws; a second one is ignored
    e.currentTarget.setPointerCapture(e.pointerId);
    pid.current = e.pointerId;
    rect.current = e.currentTarget.getBoundingClientRect();
    pts.current = [local(e.clientX, e.clientY)];
    schedule();
  };
  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const list = pts.current;
    if (!list || e.pointerId !== pid.current) return;
    const native = e.nativeEvent;
    const batch = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    for (const ev of batch.length ? batch : [native]) {
      const p = local(ev.clientX, ev.clientY);
      const last = list[list.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) >= MIN_STEP_PX) list.push(p);
    }
    schedule();
  };
  const end = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== pid.current) return;
    const list = pts.current, r = rect.current;
    pid.current = null;
    pts.current = null;
    if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; }
    liveRef.current?.setAttribute('d', '');
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!list || !r || (e.type === 'pointercancel' && list.length < 2)) return;
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    if (onTap && list.length < 2) { onTap(); return; }
    const simple = simplify(list, SIMPLIFY_PX);
    // a tap leaves a dot, which is still a useful mark
    const out: [number, number][] = simple.length > 1 ? simple : [simple[0], [simple[0][0] + 1.5, simple[0][1] + 1.5]];
    onStroke({ color: NOTE_INK, points: out.map(([x, y]) => [Math.round((x / w) * 10000) / 10000, Math.round((y / h) * 10000) / 10000]) });
  };

  if (!shown.length && !draft.length && !active) return null;

  return (
    <svg
      className={`vv-draw${active ? ' on' : ''}`}
      viewBox="0 0 1 1"
      preserveAspectRatio="none"
      role={active ? 'application' : undefined}
      aria-label={active ? 'Drawing surface. Drag on the frame to draw.' : undefined}
      aria-hidden={active ? undefined : true}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {shown.map((g) => (
        <g key={g.id} className="vv-draw-g" data-id={g.id}>
          {g.strokes.map((st, i) => <path key={i} d={strokePath(st.points)} stroke={st.color || NOTE_INK} />)}
        </g>
      ))}
      {draft.length ? (
        <g className="vv-draw-g draft">
          {draft.map((st, i) => <path key={i} d={strokePath(st.points)} stroke={st.color || NOTE_INK} />)}
        </g>
      ) : null}
      {active ? <path ref={liveRef} stroke={NOTE_INK} /> : null}
    </svg>
  );
});
