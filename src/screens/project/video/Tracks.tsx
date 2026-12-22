/* The timeline: the floor of the Editor. It runs across the whole window, under the frame and the chat alike.

   Folded, it is one row and a line. The row holds, always in the same places, Timeline (unfold it, fold it) and
   which timeline this is on the left, Play in the middle and Render on the right. The line under it is the cut
   itself, folded: one segment per clip, a dot where someone said something, and the playhead.
   Unfolded, the line becomes the ruler and the tracks, and the row gains what editing needs: the two tools, Undo
   and Redo and the magnet on the left; how close you are looking on the right.

   Tracks are bands, each with a head that names it (V1, A1, T1) and holds what can be done to the whole track.
   Three kinds, always in the same order: text on top, pictures in the middle, sound under them, and every kind has
   its band before it has content. A track is never "created": dragging something to the dashed band above (text,
   pictures) or below (sound) the tracks of its kind puts it on a new one, and a track left empty goes away.

   What can be done to a clip is on the clip: drag it, drag its edges, double-click its words, right-click it.
   A gap between two clips is something you can point at: one click closes it. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { fmtTime } from '@/data/store';
import type { Clip, Composition, Note, Track, TrackKind } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Menu, type MenuItem } from '@/ui/parts';
import { isAssetDrag, isFileDrag, dragged } from '../media/assets';
import { Clock, useClock } from './clock';
import {
  KIND_NAME, clipAt, closeGap, closeGaps, cutGaps, dupClip, endOf, findClip, gapsOf, landing, lenOf, mainTrack, moveClip, patchClip, patchTrack, removeClip, snapTo, snaps,
  splitClip, trackKind, tracksOf, trimClip, type Gap, type Target,
} from './comp';
import { clamp, isOpen, wavePath, waveSamples } from './model';
import { NOT_OURS } from './keys';
import './tracks.css';

const HEAD = 60; // the column of track heads: 12 of air, the tile, 4 before the lane
const EDGE = 12; // air after the lanes
const TAIL = 120; // room after the last clip while looking closely, to drop things
const BAR = 44, RULER = 28, FOLD = 18;
const ROW: Record<TrackKind, number> = { text: 30, media: 56, audio: 40 };
const SNAP_PX = 7;
const ZMAX = 14;
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
const ICON: Record<TrackKind, string> = { text: 'text', media: 'film', audio: 'wave' };
const LETTER: Record<TrackKind, string> = { text: 'T', media: 'V', audio: 'A' };

/** what the person dragged the timeline's top edge to, kept while the page lives */
let HEIGHT: number | null = null;

export type Tool = 'select' | 'split';
/** what a clip's own menu asks of the Editor (the rest it does itself) */
export type ClipAsk = 'media' | 'continue' | 'frame' | 'audio' | 'ava';

/** what is being dragged in from outside (the Media Panel, the desktop): its kind and how long it would run */
type Incoming = { kind: TrackKind; dur: number; name: string };
function incoming(e: RDragEvent<HTMLElement>): Incoming | null {
  if (isAssetDrag(e)) {
    const a = dragged();
    if (!a) return { kind: 'media', dur: 5, name: '' };
    return { kind: a.kind === 'audio' ? 'audio' : 'media', dur: a.duration ?? (a.kind === 'image' ? 4 : 5), name: a.label ?? a.name };
  }
  if (isFileDrag(e)) {
    const type = e.dataTransfer.items?.[0]?.type ?? '';
    return { kind: type.startsWith('audio/') ? 'audio' : 'media', dur: type.startsWith('image/') ? 4 : 5, name: '' };
  }
  return null;
}

type Ghost = { target: Target; kind: TrackKind; start: number; dur: number; label: string };
const sameTarget = (a: Target, b: Target) => ('track' in a ? 'track' in b && a.track === b.track : 'fresh' in b && a.fresh === b.fresh);
type Ctx = { x: number; y: number } & ({ clip: string } | { gap: Gap });

export const Tracks = memo(function Tracks({ open, onToggle, lead, tail, transport, comp, clock, picked, onPick, onCommit, onUndo, onRedo, canUndo, canRedo, onDropAsset, marks, seen, onMark, onAsk }: {
  /** unfolded: the ruler and the tracks show under the row */
  open: boolean;
  onToggle: () => void;
  /** in the row, after Timeline: which timeline this is */
  lead?: ReactNode;
  /** in the middle of the row: Play, the time */
  transport?: ReactNode;
  /** at the end of the row: Render */
  tail?: ReactNode;
  comp: Composition;
  clock: Clock;
  picked: string | null;
  onPick: (id: string | null) => void;
  /** a finished change (one step of Undo) */
  onCommit: (next: Composition) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** something from the Media Panel or the desktop was dropped on a track */
  onDropAsset: (dt: DataTransfer, target: Target, at: number) => void;
  /** what was said about this cut: a dot on the ruler, and on the folded line */
  marks?: Note[];
  seen?: string | null;
  onMark?: (id: string) => void;
  onAsk: (what: ClipAsk, clip: Clip) => void;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 900 : window.innerWidth));
  const [zoom, setZoom] = useState(1);
  const [tool, setTool] = useState<Tool>('select');
  const [snap, setSnap] = useState(true);
  /** a trim in progress: the composition as it would be */
  const [draft, setDraft] = useState<Composition | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** the kind being dragged (a clip of the timeline, or something from outside): its dashed "new track" band shows */
  const [carry, setCarry] = useState<TrackKind | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  /** the split tool is over a clip: where it would cut */
  const [cut, setCut] = useState<{ track: string; t: number } | null>(null);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  /** a text clip whose words are being written */
  const [writing, setWriting] = useState<string | null>(null);
  const [height, setHeight] = useState<number | null>(HEIGHT);
  const [sizing, setSizing] = useState(false);
  const shown = draft ?? comp;
  const len = lenOf(shown);

  /* ---------- folding: the tracks stay in the page while they fold away ---------- */
  const [unfolded, setUnfolded] = useState(open);
  const [phase, setPhase] = useState<'in' | 'out' | null>(null);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (open) {
      setUnfolded(true); setPhase('in');
      const t = window.setTimeout(() => setPhase(null), 460);
      return () => window.clearTimeout(t);
    }
    setPhase('out'); setCtx(null); setWriting(null); setCut(null);
    const t = window.setTimeout(() => { setUnfolded(false); setPhase(null); }, 300);
    return () => window.clearTimeout(t);
  }, [open]);

  useLayoutEffect(() => {
    const el = body.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [unfolded]);

  // fitted: the whole timeline is in view, with a little room after it. Looking closer, the tracks scroll sideways.
  const fit = Math.max(4, (w - HEAD - EDGE - 16) / Math.max(8, len * 1.08));
  const pps = fit * zoom;
  // fitted, the lane is exactly its room; closer, it runs on past the end
  const laneW = Math.max(w - HEAD - EDGE, Math.ceil(len * pps) + (zoom > 1.01 ? TAIL : 0));
  const step = STEPS.find((x) => x * pps >= 72) ?? 300;
  const ticks = useMemo(() => { const out: number[] = []; for (let t = 0; t * pps < laneW - 8; t += step) out.push(t); return out; }, [pps, laneW, step]);

  const live = useRef({ comp, pps, picked, snap, tool, zoom });
  live.current = { comp, pps, picked, snap, tool, zoom };

  /** the moment under a pointer, measured on the lanes (they share one left edge) */
  const timeAt = useCallback((clientX: number): number => {
    const el = body.current?.querySelector<HTMLElement>('.tk-ruler-lane');
    if (!el) return 0;
    return Math.max(0, (clientX - el.getBoundingClientRect().left) / live.current.pps);
  }, []);
  /** the track (or "new track" band) under a pointer, if it takes this kind */
  const targetAt = useCallback((x: number, y: number, kind: TrackKind): Target | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-track], [data-fresh]');
    if (!el || el.dataset.kind !== kind || el.dataset.locked) return null;
    return el.dataset.track ? { track: el.dataset.track } : { fresh: kind };
  }, []);
  const within = () => (live.current.snap ? SNAP_PX / live.current.pps : 0);

  /* ---------- how close: the slider, the two glasses, ⌘ and the wheel. What you are looking at stays put. ---------- */
  const anchor = useRef<{ t: number; x: number } | null>(null);
  const zoomTo = useCallback((z: number, clientX?: number) => {
    const el = body.current;
    const next = clamp(z, 1, ZMAX);
    if (!el || next === live.current.zoom) return;
    const view = el.getBoundingClientRect();
    const lane = el.querySelector<HTMLElement>('.tk-ruler-lane')?.getBoundingClientRect();
    if (lane) {
      const head = lane.left + clock.t * live.current.pps;
      const seen = head >= view.left + HEAD - 1 && head < view.right - 8;
      const x = clientX ?? (seen ? head : view.left + HEAD + (view.width - HEAD) / 2);
      anchor.current = { t: Math.max(0, (x - lane.left) / live.current.pps), x: x - view.left };
    }
    setZoom(next);
  }, [clock]);
  useLayoutEffect(() => {
    const a = anchor.current, el = body.current;
    if (!a || !el) return;
    anchor.current = null;
    el.scrollLeft = Math.max(0, HEAD + a.t * pps - a.x);
  }, [pps]);
  useEffect(() => {
    const el = body.current; if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(live.current.zoom * Math.exp(-e.deltaY * 0.01), e.clientX);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [unfolded, zoomTo]);

  /* ---------- the two tools and the magnet have keys while the tracks are up ---------- */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.(NOT_OURS) || document.querySelector('.scrim, .rv') || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); setTool('split'); }
      else if (k === 'v') { e.preventDefault(); setTool('select'); }
      else if (k === 'n') { e.preventDefault(); setSnap((x) => !x); }
      else if (k === 'escape' && live.current.tool === 'split') { e.stopImmediatePropagation(); setTool('select'); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);
  useEffect(() => { if (tool !== 'split') setCut(null); }, [tool]);

  /* ---------- the playhead: click or drag on the ruler, or on empty track ---------- */
  const scrub = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const was = clock.playing;
    clock.pause();
    onPick(null);
    const points = snaps(live.current.comp, null, -1);
    const to = (x: number) => clock.seek(snapTo(timeAt(x), points, within()));
    to(e.clientX);
    const move = (ev: PointerEvent) => to(ev.clientX);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (was) clock.play(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  /** where the split tool would cut a clip under the pointer: at the playhead when that is close */
  const cutAt = (clientX: number, clip: Clip): number | null => {
    const t = snapTo(timeAt(clientX), [clock.t], within());
    return t > clip.start + 0.15 && t < endOf(clip) - 0.15 ? t : null;
  };

  /* ---------- a clip: pick it, move it (to another moment, another track, a new track), trim its edges ---------- */
  const grab = (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const base = live.current.comp;
    const from = findClip(base, clip.id);
    if (live.current.tool === 'split') {
      const t = from && !clip.locked && !from.track.locked ? cutAt(e.clientX, clip) : null;
      if (t !== null) { onCommit(splitClip(base, clip.id, t)); setCut(null); }
      return;
    }
    onPick(clip.id);
    if (!from || clip.locked || from.track.locked) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const kind = trackKind(clip.kind);
    const home = from.track.id;
    const offset = timeAt(x0) - clip.start;
    const points = snaps(base, clip.id, clock.t);
    let on = false;
    let last: Ghost | null = null;
    let next: Composition | null = null;
    const move = (ev: PointerEvent) => {
      if (!on && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
      on = true;
      const near = within();
      if (edge) {
        next = trimClip(base, clip.id, edge, snapTo(timeAt(ev.clientX), points, near));
        setDraft(next);
        return;
      }
      setMoving(clip.id); setCarry(kind);
      const target = targetAt(ev.clientX, ev.clientY, kind) ?? { track: home };
      // snap by the clip's start, or by its end when that is the closer edge
      const raw = Math.max(0, timeAt(ev.clientX) - offset);
      const a = snapTo(raw, points, near), b = snapTo(raw + clip.dur, points, near) - clip.dur;
      const at = Math.abs(a - raw) <= Math.abs(b - raw) || b < 0 ? a : b;
      last = { target, kind, start: landing(base, target, at, clip.id), dur: clip.dur, label: clip.label };
      setGhost(last);
    };
    const up = () => {
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
      setMoving(null); setCarry(null); setGhost(null); setDraft(null);
      if (edge && next) onCommit(next);
      else if (last && (!sameTarget(last.target, { track: home }) || Math.abs(last.start - clip.start) > 0.01)) onCommit(moveClip(base, clip.id, last.target, last.start));
    };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const hover = (e: RPointerEvent<HTMLElement>) => {
    if (live.current.tool !== 'split') return;
    const box = (e.target as HTMLElement).closest<HTMLElement>('[data-clip]');
    const hit = box ? findClip(live.current.comp, box.dataset.clip) : undefined;
    const t = hit && !hit.clip.locked && !hit.track.locked ? cutAt(e.clientX, hit.clip) : null;
    if (!hit || t === null) { if (cut) setCut(null); return; }
    if (!cut || cut.track !== hit.track.id || Math.abs(cut.t - t) > 0.004) setCut({ track: hit.track.id, t });
  };

  /* ---------- from the Media Panel or the desktop: over a track, or over the dashed band that makes a new one ---------- */
  const over = (e: RDragEvent<HTMLElement>) => {
    const inc = incoming(e);
    if (!inc) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
    if (carry !== inc.kind) setCarry(inc.kind);
    const target = targetAt(e.clientX, e.clientY, inc.kind);
    if (!target) { if (ghost) setGhost(null); return; }
    const start = landing(live.current.comp, target, timeAt(e.clientX));
    if (!ghost || !sameTarget(ghost.target, target) || Math.abs(ghost.start - start) > 0.01) setGhost({ target, kind: inc.kind, start, dur: inc.dur, label: inc.name });
  };
  const leave = (e: RDragEvent<HTMLElement>) => {
    // by where the pointer is, not by what it entered: Safari does not say what a drag moved on to
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) return;
    setCarry(null); setGhost(null);
  };
  const drop = (e: RDragEvent<HTMLElement>) => {
    const inc = incoming(e);
    if (!inc) return;
    e.preventDefault(); e.stopPropagation();
    const target = targetAt(e.clientX, e.clientY, inc.kind) ?? { fresh: inc.kind };
    const at = timeAt(e.clientX);
    setCarry(null); setGhost(null);
    onDropAsset(e.dataTransfer, target, at);
  };
  // a drag that ends somewhere else leaves no dashed band behind
  useEffect(() => {
    if (!carry || moving) return;
    const end = () => { setCarry(null); setGhost(null); };
    window.addEventListener('dragend', end); window.addEventListener('drop', end);
    return () => { window.removeEventListener('dragend', end); window.removeEventListener('drop', end); };
  }, [carry, moving]);

  /* ---------- the top edge: drag it to give the tracks more of the window, or less ---------- */
  const size = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY, h0 = root.current?.offsetHeight ?? 260;
    setSizing(true);
    const move = (ev: PointerEvent) => { HEIGHT = Math.round(clamp(h0 + (y0 - ev.clientY), 150, window.innerHeight * 0.68)); setHeight(HEIGHT); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); setSizing(false); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  /* ---------- what a right click offers ---------- */
  const menu = (e: RMouseEvent<HTMLElement>) => {
    const box = (e.target as HTMLElement).closest<HTMLElement>('[data-clip], [data-gap]');
    if (!box) return;
    e.preventDefault();
    if (box.dataset.clip) { onPick(box.dataset.clip); setCtx({ x: e.clientX, y: e.clientY, clip: box.dataset.clip }); return; }
    const [track, start, end] = (box.dataset.gap ?? '').split('|');
    setCtx({ x: e.clientX, y: e.clientY, gap: { track, start: Number(start), end: Number(end) } });
  };
  const hit = ctx && 'clip' in ctx ? findClip(comp, ctx.clip) : undefined;
  const ctxItems: MenuItem[] = (() => {
    if (!ctx) return [];
    if ('gap' in ctx) {
      const n = cutGaps(comp);
      return [
        { label: 'Close this gap', icon: 'tk-gaps', onSelect: () => onCommit(closeGap(comp, ctx.gap)) },
        ...(n > 1 ? [{ label: `Close all ${n} gaps`, hint: 'G', onSelect: () => onCommit(closeGaps(comp)) }] : []),
      ];
    }
    if (!hit) return [];
    const { clip: c, track } = hit;
    const fixed = !!c.locked || !!track.locked;
    const t = clock.t;
    const footage = c.kind === 'video' && !!c.src;
    const picture = c.kind === 'video' || c.kind === 'image';
    return [
      { label: 'Split at the playhead', icon: 'scissors', hint: 'S', disabled: fixed || !(t > c.start + 0.15 && t < endOf(c) - 0.15), onSelect: () => onCommit(splitClip(comp, c.id, t)) },
      { label: 'Duplicate', icon: 'dup', hint: '⌘D', disabled: fixed, onSelect: () => { const r = dupClip(comp, c.id); if (r) { onCommit(r.comp); onPick(r.id); } } },
      ...(c.kind === 'text' && !c.style?.startsWith('captions') ? [{ label: 'Edit the words', icon: 'edit', disabled: fixed, onSelect: () => setWriting(c.id) }] : []),
      { label: c.off ? 'Turn on' : 'Turn off', icon: c.off ? 'eye' : 'eyeOff', onSelect: () => onCommit(patchClip(comp, c.id, { off: !c.off })) },
      { label: c.locked ? 'Unlock' : 'Lock', icon: c.locked ? 'unlock' : 'lock', onSelect: () => onCommit(patchClip(comp, c.id, { locked: !c.locked })) },
      'sep',
      ...(picture && c.src ? [
        { label: 'Continue this shot', icon: 'sparkle', onSelect: () => onAsk('continue', c) },
        ...(footage ? [
          { label: 'Keep its last frame', icon: 'frame', onSelect: () => onAsk('frame', c) },
          { label: 'Move its sound to a track', icon: 'wave', disabled: fixed || !!c.mute, onSelect: () => onAsk('audio', c) },
        ] : []),
        { label: 'Show in Media', icon: 'assets', onSelect: () => onAsk('media', c) },
      ] : []),
      { label: 'Ask AVA about it', icon: 'chat', onSelect: () => onAsk('ava', c) },
      'sep',
      { label: 'Delete', icon: 'trash', hint: '⌫', danger: true, disabled: fixed, onSelect: () => { onCommit(removeClip(comp, c.id)); onPick(null); } },
    ];
  })();

  const rows: { kind: TrackKind; tracks: Track[] }[] = (['text', 'media', 'audio'] as const).map((kind) => ({ kind, tracks: tracksOf(shown, kind) }));
  /** unfolded, the floor is as tall as its bands need (and one more, to drop a new track): the room above keeps the rest */
  const need = BAR + RULER + rows.reduce((h, r) => h + Math.max(1, r.tracks.length) * (ROW[r.kind] + 4), 0) + 22;
  const tall = height ? `${height}px` : `clamp(196px, ${need}px, min(46dvh, 440px))`;
  const style = { '--tk-w': `${laneW}px`, '--tk-head': `${HEAD}px`, '--tk-h': open ? tall : `${BAR + FOLD}px`, '--tk-minor': `${(step * pps) / 5}px` } as CSSProperties;

  const fresh = (kind: TrackKind, base: boolean) => {
    const g = ghost && 'fresh' in ghost.target && ghost.kind === kind ? ghost : null;
    return (
      <div className={`tk-row is-fresh${base ? ' is-base' : ''}${g ? ' is-over' : ''}`} data-kind={kind} key={`fresh-${kind}`} style={{ height: base ? ROW[kind] : 24 }}>
        <div className="tk-head"><span className="tk-tile" aria-hidden="true">{base ? <>{kind === 'text' ? null : <Icon name={ICON[kind]} size={14} />}<b>{LETTER[kind]}1</b></> : <Icon name="plus" size={13} />}</span></div>
        <div className="tk-lane" data-fresh={kind} data-kind={kind} onPointerDown={scrub} aria-label={base ? `${KIND_NAME[kind]} track, empty` : `New ${KIND_NAME[kind].toLowerCase()} track`}>
          {g ? <div className="tk-ghost" style={{ left: g.start * pps, width: Math.max(8, g.dur * pps) }} /> : null}
        </div>
      </div>
    );
  };

  const slider = Math.round((Math.log(zoom) / Math.log(ZMAX)) * 100);
  return (
    <div
      ref={root} className={`tk${open ? ' is-open' : ''}${sizing ? ' is-sizing' : ''}`} style={style} data-phase={phase ?? undefined} data-tool={tool}
      onDragEnter={open ? over : undefined} onDragOver={open ? over : undefined} onDragLeave={open ? leave : undefined} onDrop={open ? drop : undefined}
    >
      {open ? <i className="tk-grip" onPointerDown={size} onDoubleClick={() => { HEIGHT = null; setHeight(null); }} title="Drag to resize" aria-hidden="true" /> : null}
      <div className="tk-bar" role="toolbar" aria-label="Timeline">
        <div className="tk-l">
          {/* one control: the timeline itself (unfold it, fold it), and after the slash which timeline this is */}
          <div className="tk-ctl">
            <button type="button" className="tk-toggle" aria-expanded={open} aria-controls={open ? 'vv-timeline' : undefined} onClick={onToggle} title={open ? 'Hide the timeline  T' : 'Show the timeline  T'}>
              <DockGlyph /><span>Timeline</span>
            </button>
            {lead ? <><i className="tk-ctl-sep" aria-hidden="true" />{lead}</> : null}
          </div>
          {unfolded ? (
            <div className="tk-edit">
              <div className="tk-tools" role="radiogroup" aria-label="Tool">
                <button type="button" role="radio" aria-checked={tool === 'select'} className="ib sm" onClick={() => setTool('select')} aria-label="Select" title="Select  V"><Icon name="cursor" /></button>
                <button type="button" role="radio" aria-checked={tool === 'split'} className="ib sm" onClick={() => setTool('split')} aria-label="Split" title="Split where you click  B"><Icon name="scissors" /></button>
              </div>
              <i className="tk-sep" aria-hidden="true" />
              <button type="button" className="ib sm" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo  ⌘Z"><Icon name="undo" /></button>
              <button type="button" className="ib sm" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo  ⇧⌘Z"><Icon name="redo" /></button>
              <i className="tk-sep" aria-hidden="true" />
              <button type="button" className="ib sm tk-snap" aria-pressed={snap} onClick={() => setSnap((x) => !x)} aria-label="Snap" title={snap ? 'Snapping is on  N' : 'Snapping is off  N'}><Icon name="magnet" /></button>
            </div>
          ) : null}
        </div>
        <div className="tk-c">{transport}</div>
        <div className="tk-r">
          {unfolded ? (
            <div className="tk-view">
              <button type="button" className="ib sm" onClick={() => zoomTo(zoom / 1.5)} disabled={zoom <= 1.001} aria-label="Zoom out" title="Zoom out"><Icon name="zoomOut" /></button>
              <input
                className="tk-zoom" type="range" min={0} max={100} value={slider} aria-label="Zoom" title="Zoom  ⌘ scroll"
                style={{ '--v': `${slider}%` } as CSSProperties} onChange={(e) => zoomTo(Math.pow(ZMAX, Number(e.currentTarget.value) / 100))}
              />
              <button type="button" className="ib sm" onClick={() => zoomTo(zoom * 1.5)} disabled={zoom >= ZMAX - 0.001} aria-label="Zoom in" title="Zoom in"><Icon name="zoomIn" /></button>
              <button type="button" className="ib sm" onClick={() => { setZoom(1); if (body.current) body.current.scrollLeft = 0; }} disabled={zoom <= 1.001} aria-label="Fit the whole timeline" title="Fit the whole timeline"><Icon name="fit" /></button>
              <i className="tk-sep" aria-hidden="true" />
            </div>
          ) : null}
          {tail}
        </div>
      </div>
      {unfolded ? (
        <div className={`tk-body${carry ? ' is-carrying' : ''}`} id="vv-timeline" ref={body} data-carry={carry ?? undefined} onContextMenu={menu} onPointerMove={tool === 'split' ? hover : undefined} onPointerLeave={cut ? () => setCut(null) : undefined}>
          <div className="tk-in">
            <div className="tk-ruler">
              <div className="tk-head tk-corner" />
              <div className="tk-ruler-lane" onPointerDown={scrub}>
                {ticks.map((x) => <span key={x} className="tk-tick mono" style={{ left: x * pps }}>{fmtTime(x)}</span>)}
                {marks?.map((n) => (
                  <button
                    key={n.id} type="button" className={`tk-mark${isOpen(n) ? ' is-open' : ''}${n.id === seen ? ' is-on' : ''}`} style={{ left: n.t * pps }}
                    aria-label={`Comment at ${fmtTime(n.t)}${n.body ? `: ${n.body}` : ''}`} title={`${fmtTime(n.t)}${n.body ? `  ${n.body}` : ''}`}
                    onPointerDown={(e) => e.stopPropagation()} onClick={() => onMark?.(n.id)}
                  />
                ))}
              </div>
            </div>
            {rows.map(({ kind, tracks }) => {
              const out = tracks.map((tr, i) => (
                <Row
                  key={tr.id} tr={tr} comp={shown} n={kind === 'audio' ? i + 1 : tracks.length - i} pps={pps} picked={picked} moving={moving} writing={writing}
                  ghost={ghost && 'track' in ghost.target && ghost.target.track === tr.id ? ghost : null} cut={cut && cut.track === tr.id ? cut.t : null}
                  onGrab={grab} onScrub={scrub} onCloseGap={(g) => onCommit(closeGap(comp, g))}
                  onTrack={(patch) => onCommit(patchTrack(comp, tr.id, patch))}
                  onWrite={setWriting} onWords={(id, words) => { setWriting(null); if (words && words !== findClip(comp, id)?.clip.label) onCommit(patchClip(comp, id, { label: words })); }}
                />
              ));
              if (!tracks.length) return fresh(kind, true);
              // the dashed band that makes a new track: above for what covers (text, pictures), below for sound
              if (carry === kind) return kind === 'audio' ? [...out, fresh(kind, false)] : [fresh(kind, false), ...out];
              return out;
            })}
            <Playhead clock={clock} pps={pps} />
          </div>
        </div>
      ) : <Folded comp={comp} clock={clock} marks={marks} seen={seen} onMark={onMark} />}
      <Menu at={ctx ? { x: ctx.x, y: ctx.y } : null} onClose={() => setCtx(null)} width={232} search={false} items={ctxItems} />
    </div>
  );
});

/** A small picture of the window: its frame, and the timeline at its foot. A line while the timeline is folded,
    a raised block while it is open (the block rises and settles with it: tracks.css, .tk-dock). */
function DockGlyph() {
  return (
    <svg className="ic tk-dock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.75" y="5" width="16.5" height="14" rx="3.4" />
      <rect className="tk-dock-s" x="6.9" y="10.9" width="10.2" height="5" rx="1.3" />
    </svg>
  );
}

/** The line that shows where the frame is, with the time on it. It moves on every frame, so it is a component of
    its own. */
function Playhead({ clock, pps }: { clock: Clock; pps: number }) {
  const t = useClock(clock, (c) => c.t);
  return (
    <div className="tk-playhead" style={{ transform: `translateX(${HEAD + t * pps}px)` }} aria-hidden="true">
      <b className="mono">{fmtTime(t)}</b><i />
    </div>
  );
}

/* ---------- folded: the cut as one line ---------- */
function Folded({ comp, clock, marks, seen, onMark }: { comp: Composition; clock: Clock; marks?: Note[]; seen?: string | null; onMark?: (id: string) => void }) {
  const len = lenOf(comp);
  const main = mainTrack(comp);
  const drag = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || len <= 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const was = clock.playing;
    clock.pause();
    const line = el.querySelector<HTMLElement>('.tk-fold-in') ?? el;
    const to = (x: number) => { const r = line.getBoundingClientRect(); clock.seek(((x - r.left) / Math.max(1, r.width)) * clock.len); };
    to(e.clientX);
    const move = (ev: PointerEvent) => to(ev.clientX);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (was) clock.play(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const pc = (x: number) => `${clamp((x / Math.max(0.01, len)) * 100, 0, 100)}%`;
  return (
    <div
      className="tk-fold" role="slider" tabIndex={len > 0 ? 0 : -1} aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(len)} aria-valuenow={Math.round(clock.t)} aria-valuetext={fmtTime(clock.t)}
      onPointerDown={drag}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); clock.seek(clock.t + (e.key === 'ArrowLeft' ? -1 : 1)); } }}
    >
      <div className="tk-fold-in">
        {len > 0 && main ? main.clips.map((c) => <i key={c.id} className="tk-seg" style={{ left: pc(c.start), width: `calc(${pc(c.dur)} - 2px)` }} />) : <i className="tk-seg is-none" style={{ left: 0, width: '100%' }} />}
        {len > 0 ? <FoldHead clock={clock} /> : null}
        {len > 0 ? marks?.map((n) => (
          <button
            key={n.id} type="button" className={`tk-mark${isOpen(n) ? ' is-open' : ''}${n.id === seen ? ' is-on' : ''}`} style={{ left: pc(n.t) }}
            aria-label={`Comment at ${fmtTime(n.t)}${n.body ? `: ${n.body}` : ''}`} title={`${fmtTime(n.t)}${n.body ? `  ${n.body}` : ''}`}
            onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onMark?.(n.id); }}
          />
        )) : null}
      </div>
    </div>
  );
}
function FoldHead({ clock }: { clock: Clock }) {
  const k = useClock(clock, (c) => (c.len > 0 ? c.t / c.len : 0));
  return <><i className="tk-fold-f" style={{ width: `${k * 100}%` }} /><i className="tk-fold-k" style={{ left: `${k * 100}%` }} /></>;
}

const Row = memo(function Row({ tr, comp, n, pps, picked, moving, writing, ghost, cut, onGrab, onScrub, onCloseGap, onTrack, onWrite, onWords }: {
  tr: Track; comp: Composition; n: number; pps: number; picked: string | null; moving: string | null; writing: string | null; ghost: Ghost | null; cut: number | null;
  onGrab: (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => void;
  onScrub: (e: RPointerEvent<HTMLElement>) => void;
  onCloseGap: (g: Gap) => void;
  onTrack: (patch: { hidden?: boolean; locked?: boolean }) => void;
  onWrite: (id: string | null) => void;
  onWords: (id: string, words: string) => void;
}) {
  const gaps = gapsOf(comp, tr);
  const name = `${LETTER[tr.kind]}${n}`;
  const sound = tr.kind === 'audio';
  const off = sound ? (tr.hidden ? 'Unmute' : 'Mute') : (tr.hidden ? 'Show' : 'Hide');
  return (
    <div className={`tk-row${tr.hidden ? ' is-hidden' : ''}${tr.locked ? ' is-locked' : ''}`} data-kind={tr.kind} style={{ height: ROW[tr.kind] }}>
      <div className="tk-head">
        <Menu
          width={196}
          items={[
            { header: `${KIND_NAME[tr.kind]} track ${n}` },
            { label: `${off} track`, icon: sound ? (tr.hidden ? 'volume' : 'mute') : (tr.hidden ? 'eye' : 'eyeOff'), onSelect: () => onTrack({ hidden: !tr.hidden }) },
            { label: tr.locked ? 'Unlock track' : 'Lock track', icon: tr.locked ? 'unlock' : 'lock', onSelect: () => onTrack({ locked: !tr.locked }) },
          ]}
          trigger={(m) => (
            <button type="button" className="tk-tile" {...m} aria-label={`${KIND_NAME[tr.kind]} track ${n}${tr.hidden ? (sound ? ', muted' : ', hidden') : ''}${tr.locked ? ', locked' : ''}`} title={`${KIND_NAME[tr.kind]} track ${n}`}>
              {tr.kind === 'text' && !tr.hidden ? null : <Icon name={tr.hidden ? (sound ? 'mute' : 'eyeOff') : ICON[tr.kind]} size={14} />}<b>{name}</b>
              {tr.locked ? <Icon name="lock" size={9} className="tk-tile-k" /> : null}
            </button>
          )}
        />
      </div>
      <div className={`tk-lane${ghost ? ' is-over' : ''}`} data-track={tr.id} data-kind={tr.kind} data-locked={tr.locked ? '' : undefined} onPointerDown={onScrub}>
        {gaps.map((g) => (
          <button
            key={`g${g.start}`} type="button" className="tk-gap" style={{ left: g.start * pps, width: (g.end - g.start) * pps }} data-gap={`${g.track}|${g.start}|${g.end}`}
            onPointerDown={(e) => e.stopPropagation()} onClick={() => onCloseGap(g)}
            aria-label={`Close the ${(g.end - g.start).toFixed(1)} second gap`} title={`Close gap · ${(g.end - g.start).toFixed(1)} s`}
          >
            <span><Icon name="tk-gaps" size={13} /></span>
          </button>
        ))}
        {tr.clips.map((c) => (
          <ClipBox key={c.id} clip={c} pps={pps} on={picked === c.id} away={moving === c.id} fixed={!!tr.locked || !!c.locked} writing={writing === c.id} onGrab={onGrab} onWrite={onWrite} onWords={onWords} />
        ))}
        {/* a transition sits on the cut it softens */}
        {tr.clips.map((c) => (c.tr ? <i key={`x${c.id}`} className="tk-x" style={{ left: c.start * pps }} title={`${c.tr} transition`} /> : null))}
        {ghost ? <div className="tk-ghost" style={{ left: ghost.start * pps, width: Math.max(8, ghost.dur * pps) }} /> : null}
        {cut !== null ? <i className="tk-cut" style={{ left: cut * pps }} aria-hidden="true" /> : null}
      </div>
    </div>
  );
});

/* ---------- the frame a clip starts on ----------
   One hidden <video> per file reads the frames, one at a time, and every frame is read once. */
const FRAMES = new Map<string, string>();
const WAITING = new Map<string, Set<(url: string) => void>>();
const QUEUE: { src: string; t: number; key: string }[] = [];
const READERS = new Map<string, HTMLVideoElement>();
let reading = false;
const frameKey = (src: string, t: number) => `${src}@${t.toFixed(2)}`;
function readNext() {
  if (reading) return;
  const job = QUEUE.shift();
  if (!job) return;
  reading = true;
  const done = (url?: string) => {
    if (url) { FRAMES.set(job.key, url); WAITING.get(job.key)?.forEach((f) => f(url)); }
    WAITING.delete(job.key);
    reading = false;
    readNext();
  };
  let v = READERS.get(job.src);
  if (!v) {
    v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true; v.src = job.src;
    READERS.set(job.src, v);
  }
  const video = v;
  const timer = window.setTimeout(() => { video.removeEventListener('seeked', grab); done(); }, 4000);
  function grab() {
    window.clearTimeout(timer);
    try {
      const h = 96, w = Math.max(1, Math.round(h * (video.videoWidth / (video.videoHeight || 1))));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d')?.drawImage(video, 0, 0, w, h);
      done(c.toDataURL('image/jpeg', 0.7));
    } catch { done(); }
  }
  video.addEventListener('seeked', grab, { once: true });
  const seek = () => { try { video.currentTime = Math.min(job.t + 0.05, Math.max(0, (video.duration || job.t + 1) - 0.05)); } catch { window.clearTimeout(timer); video.removeEventListener('seeked', grab); done(); } };
  if (video.readyState >= 1) seek(); else video.addEventListener('loadedmetadata', seek, { once: true });
}
function useFrame(src: string | undefined, t: number): string | undefined {
  const key = src ? frameKey(src, t) : '';
  const [url, setUrl] = useState<string | undefined>(() => (key ? FRAMES.get(key) : undefined));
  useEffect(() => {
    if (!src) { setUrl(undefined); return; }
    const have = FRAMES.get(key);
    if (have) { setUrl(have); return; }
    setUrl(undefined);
    let set = WAITING.get(key);
    if (!set) { set = new Set(); WAITING.set(key, set); QUEUE.push({ src, t, key }); }
    const f = (u: string) => setUrl(u);
    set.add(f);
    readNext();
    return () => { WAITING.get(key)?.delete(f); };
  }, [src, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

const ClipBox = memo(function ClipBox({ clip, pps, on, away, fixed, writing, onGrab, onWrite, onWords }: {
  clip: Clip; pps: number; on: boolean; away: boolean; fixed: boolean; writing: boolean;
  onGrab: (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => void;
  onWrite: (id: string | null) => void;
  onWords: (id: string, words: string) => void;
}) {
  const width = Math.max(6, clip.dur * pps - 1);
  const wave = useMemo(() => {
    if (clip.kind !== 'audio') return null;
    let seed = 0;
    for (let i = 0; i < clip.id.length; i++) seed = (seed * 31 + clip.id.charCodeAt(i)) | 0;
    return wavePath(waveSamples(clip.style === 'voice' ? 'voice' : 'sound', clip.dur, Math.abs(seed) % 997), clamp(pps / 3, 2.5, 20));
  }, [clip.kind, clip.id, clip.style, clip.dur, pps]);
  // a clip cut from a longer film shows the frame it starts on; anything else shows its own picture
  const frame = useFrame(clip.kind === 'video' && (clip.in ?? 0) > 0.05 ? clip.src : undefined, clip.in ?? 0);
  const still = clip.kind === 'image' ? clip.src : frame ?? clip.poster;
  const captions = !!clip.style?.startsWith('captions');
  const label = captions ? 'Captions' : clip.label;
  const words = clip.kind === 'text' && !captions;
  return (
    <div
      className={`tk-clip${on ? ' is-on' : ''}${away ? ' is-away' : ''}${clip.off ? ' is-off' : ''}${fixed ? ' is-fixed' : ''}`} data-kind={clip.kind} data-clip={clip.id}
      style={{ left: clip.start * pps, width, ...(still && clip.kind !== 'audio' && clip.kind !== 'text' ? { '--tk-still': `url("${still}")` } : null) } as CSSProperties}
      onPointerDown={(e) => onGrab(e, clip)} onDoubleClick={words && !fixed ? () => onWrite(clip.id) : undefined}
      role="button" tabIndex={-1} aria-label={`${label}, ${clip.dur.toFixed(1)} seconds${clip.off ? ', off' : ''}${clip.locked ? ', locked' : ''}`} aria-pressed={on}
    >
      {wave ? <svg className="tk-wave" viewBox={`0 0 ${clip.dur} 1`} preserveAspectRatio="none" aria-hidden="true"><path d={wave} /></svg> : null}
      {writing ? (
        <input
          className="tk-words" defaultValue={clip.label} autoFocus aria-label="Text" onFocus={(e) => e.currentTarget.select()}
          onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = clip.label; e.currentTarget.blur(); } }}
          onBlur={(e) => onWords(clip.id, e.currentTarget.value.trim())}
        />
      ) : width > 34 ? (
        <span className="tk-clip-l">
          <span className="ellipsis">{label}</span>
          {on && width > 120 ? <em className="mono">{clip.dur.toFixed(1)} s</em> : null}
        </span>
      ) : null}
      {clip.locked ? <Icon name="lock" size={11} className="tk-clip-k" /> : null}
      {fixed ? null : <><i className="tk-h l" onPointerDown={(e) => onGrab(e, clip, 'l')} aria-hidden="true" /><i className="tk-h r" onPointerDown={(e) => onGrab(e, clip, 'r')} aria-hidden="true" /></>}
    </div>
  );
});
