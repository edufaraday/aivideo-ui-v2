/* The timeline under the player: the composition as tracks of clips.

   Three kinds of track, always in the same order: Text on top, Media in the middle, Audio under it. A kind that has
   nothing yet is a slim empty row that says what it is for, so the structure is there before the content.
   A track is never "created": dragging something to the dashed row above (media, text) or below (audio) the
   tracks of its kind puts it on a new track, and a track that is left empty goes away.

   The timeline is a drawer at the foot of the Editor. Its bar is always there: Timeline (open or close it) and the
   project's timelines on the left, Render on the right. Open, the same bar holds the editing controls, always in
   the same place: Undo, Redo, Split, Remove, Close gaps. They act on the clip that is picked, and are dimmed
   (never moved or hidden) when there is nothing for them to do.

   A gap between two clips is something you can point at: it shows "Close gap", and one click closes it. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as RDragEvent, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import { fmtTime } from '@/data/store';
import type { Clip, Composition, Track, TrackKind } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { isAssetDrag, isFileDrag, dragged } from '../media/assets';
import { Clock, useClock } from './clock';
import {
  KIND_NAME, clipAt, closeGap, closeGaps, cutGaps, endOf, findClip, gapsOf, landing, lenOf, mainTrack, moveClip, patchClip, removeClip, snapTo, snaps,
  splitClip, trackKind, tracksOf, trimClip, type Gap, type Target,
} from './comp';
import { clamp, wavePath, waveSamples } from './model';
import './tracks.css';

const HEAD = 44; // the column of track heads
const TAIL = 120; // room after the last clip, to drop things
const ROW: Record<TrackKind, number> = { text: 30, media: 54, audio: 40 };
const SNAP_PX = 7;
const ZOOMS = [1, 1.6, 2.5, 4, 6.5, 10];
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
const ICON: Record<TrackKind, string> = { text: 'text', media: 'film', audio: 'wave' };
const HINT: Record<TrackKind, string> = { text: 'Titles and captions go here', media: 'Drag clips and pictures here', audio: 'Voices, music and sound go here' };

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

export const Tracks = memo(function Tracks({ open, onToggle, lead, tail, comp, clock, picked, onPick, onCommit, onUndo, onRedo, canUndo, canRedo, onDropAsset, onOpenMedia }: {
  /** the drawer is open: the tracks show under the bar */
  open: boolean;
  onToggle: () => void;
  /** in the bar, after Timeline: which timeline this is */
  lead?: ReactNode;
  /** at the end of the bar: Render */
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
  onOpenMedia: () => void;
}) {
  const body = useRef<HTMLDivElement | null>(null);
  const [w, setW] = useState(900);
  const [zoom, setZoom] = useState(0);
  /** a trim in progress: the composition as it would be */
  const [draft, setDraft] = useState<Composition | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  /** the kind being dragged (a clip of the timeline, or something from outside): its dashed "new track" row shows */
  const [carry, setCarry] = useState<TrackKind | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const shown = draft ?? comp;
  const len = lenOf(shown);

  useLayoutEffect(() => {
    const el = body.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [open]);

  // fitted: the whole timeline is in view, with a little room after it. Zoomed in, the body scrolls sideways.
  const fit = Math.max(4, (w - HEAD - 28) / Math.max(8, len * 1.1));
  const pps = fit * ZOOMS[zoom];
  // fitted, the lane is exactly its room (the fit already leaves a tenth after the end); zoomed in, it runs on past the end
  const laneW = Math.max(w - HEAD, Math.ceil(len * pps) + (ZOOMS[zoom] > 1 ? TAIL : 0));
  const step = STEPS.find((x) => x * pps >= 64) ?? 300;
  const ticks = useMemo(() => { const out: number[] = []; for (let t = 0; t * pps < laneW; t += step) out.push(t); return out; }, [pps, laneW, step]);

  const live = useRef({ comp, pps, picked });
  live.current = { comp, pps, picked };

  /** the moment under a pointer, measured on the lanes (they share one left edge) */
  const timeAt = useCallback((clientX: number): number => {
    const el = body.current?.querySelector<HTMLElement>('.tk-ruler-lane');
    if (!el) return 0;
    return Math.max(0, (clientX - el.getBoundingClientRect().left) / live.current.pps);
  }, []);
  /** the track (or "new track" row) under a pointer, if it takes this kind */
  const targetAt = useCallback((x: number, y: number, kind: TrackKind): Target | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-track], [data-fresh]');
    if (!el || el.dataset.kind !== kind) return null;
    return el.dataset.track ? { track: el.dataset.track } : { fresh: kind };
  }, []);

  /* ---------- the playhead: click or drag on the ruler, or on empty track ---------- */
  const scrub = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const was = clock.playing;
    clock.pause();
    const points = snaps(live.current.comp, null, -1);
    const to = (x: number) => clock.seek(snapTo(timeAt(x), points, SNAP_PX / live.current.pps));
    to(e.clientX);
    const move = (ev: PointerEvent) => to(ev.clientX);
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (was) clock.play(); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };

  /* ---------- a clip: pick it, move it (to another moment, another track, a new track), trim its edges ---------- */
  const grab = (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onPick(clip.id);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX, y0 = e.clientY;
    const kind = trackKind(clip.kind);
    const base = live.current.comp;
    const home = findClip(base, clip.id)?.track.id ?? '';
    const offset = timeAt(x0) - clip.start;
    const points = snaps(base, clip.id, clock.t);
    let on = false;
    let last: Ghost | null = null;
    let next: Composition | null = null;
    const move = (ev: PointerEvent) => {
      if (!on && Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) < 4) return;
      on = true;
      const within = SNAP_PX / live.current.pps;
      if (edge) {
        next = trimClip(base, clip.id, edge, snapTo(timeAt(ev.clientX), points, within));
        setDraft(next);
        return;
      }
      setMoving(clip.id); setCarry(kind);
      const target = targetAt(ev.clientX, ev.clientY, kind) ?? { track: home };
      // snap by the clip's start, or by its end when that is the closer edge
      const raw = Math.max(0, timeAt(ev.clientX) - offset);
      const a = snapTo(raw, points, within), b = snapTo(raw + clip.dur, points, within) - clip.dur;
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

  /* ---------- from the Media Panel or the desktop: over a track, or over the dashed row that makes a new one ---------- */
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
  // a drag that ends somewhere else leaves no dashed row behind
  useEffect(() => {
    if (!carry || moving) return;
    const end = () => { setCarry(null); setGhost(null); };
    window.addEventListener('dragend', end); window.addEventListener('drop', end);
    return () => { window.removeEventListener('dragend', end); window.removeEventListener('drop', end); };
  }, [carry, moving]);

  /* ---------- the row of controls ---------- */
  const sel = findClip(comp, picked);
  const split = () => {
    const t = clock.t;
    const main = mainTrack(comp);
    const hit = sel && t > sel.clip.start && t < endOf(sel.clip) ? sel.clip : main ? clipAt(main, t) : undefined;
    if (hit) onCommit(splitClip(comp, hit.id, t));
  };
  const t = useClock(clock, (c) => Math.round(c.t * 10) / 10);
  const main = mainTrack(comp);
  const underHead = sel && t > sel.clip.start + 0.15 && t < endOf(sel.clip) - 0.15 ? sel.clip : main ? clipAt(main, t) : undefined;
  const canSplit = !!underHead && t > underHead.start + 0.15 && t < endOf(underHead) - 0.15;
  const gaps = cutGaps(comp);

  const rows: { kind: TrackKind; tracks: Track[] }[] = (['text', 'media', 'audio'] as const).map((kind) => ({ kind, tracks: tracksOf(shown, kind) }));
  /** the drawer is as tall as its rows need (and one more, to drop a new track): the frame keeps the rest */
  const need = 40 + 24 + 6 + rows.reduce((h, r) => h + (r.tracks.length ? r.tracks.reduce((x) => x + ROW[r.kind] + 4, 0) : 32), 0) + 28 + 14;
  const style = { '--tk-w': `${laneW}px`, '--tk-head': `${HEAD}px`, '--tk-need': `${need}px` } as CSSProperties;

  const fresh = (kind: TrackKind, always: boolean) => {
    const g = ghost && 'fresh' in ghost.target && ghost.kind === kind ? ghost : null;
    return (
      <div className={`tk-row is-fresh${always ? ' is-empty' : ''}${g ? ' is-over' : ''}`} data-kind={kind} key={`fresh-${kind}`} style={{ height: always ? 28 : 24 }}>
        <div className="tk-head" title={KIND_NAME[kind]}><Icon name={ICON[kind]} size={14} /></div>
        <div className="tk-lane" data-fresh={kind} data-kind={kind} onPointerDown={scrub}>
          <span className="tk-fresh-l">{always ? (g ? `New ${KIND_NAME[kind].toLowerCase()} track` : HINT[kind]) : `New ${KIND_NAME[kind].toLowerCase()} track`}</span>
          {g ? <div className="tk-ghost" style={{ left: g.start * pps, width: Math.max(8, g.dur * pps) }} /> : null}
        </div>
      </div>
    );
  };

  return (
    <div className={`tk${open ? '' : ' is-closed'}`} style={style} onDragEnter={open ? over : undefined} onDragOver={open ? over : undefined} onDragLeave={open ? leave : undefined} onDrop={open ? drop : undefined}>
      <div className="tk-bar" role="toolbar" aria-label="Timeline">
        {/* one control: the timeline itself (open it, put it away), and after the slash which timeline this is */}
        <div className="tk-ctl">
          <button type="button" className="tk-toggle" aria-expanded={open} aria-controls={open ? 'vv-timeline' : undefined} onClick={onToggle} title={open ? 'Hide the timeline  T' : 'Show the timeline  T'}>
            <DockGlyph /><span>Timeline</span>
          </button>
          {lead ? <><i className="tk-ctl-sep" aria-hidden="true" />{lead}</> : null}
        </div>
        {open ? (
          <>
            <i className="tk-sep" aria-hidden="true" />
            <button type="button" className="ib sm" onClick={onUndo} disabled={!canUndo} aria-label="Undo" title="Undo  ⌘Z"><Icon name="undo" /></button>
            <button type="button" className="ib sm" onClick={onRedo} disabled={!canRedo} aria-label="Redo" title="Redo  ⇧⌘Z"><Icon name="redo" /></button>
            <i className="tk-sep" aria-hidden="true" />
            <button type="button" className="tk-act" onClick={split} disabled={!canSplit} title="Split the clip at the playhead  S"><Icon name="scissors" />Split</button>
            <button type="button" className="tk-act" onClick={() => { if (sel) { onCommit(removeClip(comp, sel.clip.id)); onPick(null); } }} disabled={!sel} title="Remove the clip you picked  ⌫"><Icon name="trash" />Remove</button>
            <button type="button" className="tk-act" onClick={() => onCommit(closeGaps(comp))} disabled={!gaps} title="Close every gap between the clips of the cut  G"><Icon name="tk-gaps" />Close gaps{gaps ? <span className="tk-n">{gaps}</span> : null}</button>
            <Picked key={sel?.clip.id ?? 'none'} clip={sel?.clip} track={sel?.track} comp={comp} onCommit={onCommit} />
          </>
        ) : null}
        <span className="spacer" />
        {open ? (
          <>
            <span className="tk-len mono" aria-label="Length">{fmtTime(len)}</span>
            <button type="button" className="ib sm" onClick={() => setZoom((z) => Math.max(0, z - 1))} disabled={zoom === 0} aria-label="Zoom out" title="Zoom out"><Icon name="zoomOut" /></button>
            <button type="button" className="ib sm" onClick={() => setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in" title="Zoom in"><Icon name="zoomIn" /></button>
            <i className="tk-sep" aria-hidden="true" />
          </>
        ) : null}
        {tail}
      </div>
      {open ? (
      <div className={`tk-body${carry ? ' is-carrying' : ''}`} id="vv-timeline" ref={body} data-carry={carry ?? undefined}>
        <div className="tk-in">
          <div className="tk-ruler">
            <div className="tk-head tk-corner" />
            <div className="tk-ruler-lane" onPointerDown={scrub}>
              {ticks.map((x) => <span key={x} className="tk-tick mono" style={{ left: x * pps }}>{fmtTime(x)}</span>)}
            </div>
          </div>
          {rows.map(({ kind, tracks }) => {
            const out = tracks.map((tr, i) => (
              <Row
                key={tr.id} tr={tr} comp={shown} n={kind === 'media' ? tracks.length - i : i + 1} many={tracks.length > 1} pps={pps} picked={picked} moving={moving}
                ghost={ghost && 'track' in ghost.target && ghost.target.track === tr.id ? ghost : null}
                onGrab={grab} onScrub={scrub} onCloseGap={(g) => onCommit(closeGap(comp, g))}
              />
            ));
            if (!tracks.length) return fresh(kind, true);
            // the dashed row that makes a new track: above for what covers (text, media), below for sound
            if (carry === kind) return kind === 'audio' ? [...out, fresh(kind, false)] : [fresh(kind, false), ...out];
            return out;
          })}
          <Playhead clock={clock} pps={pps} />
        </div>
      </div>
      ) : null}
    </div>
  );
});

/** The line that shows where the frame is. It moves on every frame, so it is a component of its own. */
/** A small picture of the window: its frame, and the timeline at its foot. A line while the timeline is put away,
    a raised block while it is open (the block rises and settles with it: editor.css, .tk-dock). */
function DockGlyph() {
  return (
    <svg className="ic tk-dock" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3.75" y="5" width="16.5" height="14" rx="3.4" />
      <rect className="tk-dock-s" x="6.9" y="10.9" width="10.2" height="5" rx="1.3" />
    </svg>
  );
}

function Playhead({ clock, pps }: { clock: Clock; pps: number }) {
  const t = useClock(clock, (c) => c.t);
  return <div className="tk-playhead" style={{ transform: `translateX(${HEAD + t * pps}px)` }} aria-hidden="true"><i /></div>;
}

/** What is picked, said next to the controls. A text clip's words are edited here. */
function Picked({ clip, track, comp, onCommit }: { clip?: Clip; track?: Track; comp: Composition; onCommit: (c: Composition) => void }) {
  const [text, setText] = useState(clip?.label ?? '');
  if (!clip || !track) return null;
  const save = () => { const v = text.trim(); if (v && v !== clip.label) onCommit(patchClip(comp, clip.id, { label: v })); else setText(clip.label); };
  return (
    <span className="tk-picked">
      <i className="tk-sep" aria-hidden="true" />
      {clip.kind === 'text' && !clip.style?.startsWith('captions') ? (
        <input className="tk-words" value={text} aria-label="Text" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); e.stopPropagation(); }} />
      ) : <span className="ellipsis tk-picked-n">{clip.style?.startsWith('captions') ? 'Captions' : clip.label}</span>}
      <span className="tk-picked-m mono">{clip.dur.toFixed(1)} s</span>
    </span>
  );
}

const Row = memo(function Row({ tr, comp, n, many, pps, picked, moving, ghost, onGrab, onScrub, onCloseGap }: {
  tr: Track; comp: Composition; n: number; many: boolean; pps: number; picked: string | null; moving: string | null; ghost: Ghost | null;
  onGrab: (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => void;
  onScrub: (e: RPointerEvent<HTMLElement>) => void;
  onCloseGap: (g: Gap) => void;
}) {
  const gaps = gapsOf(comp, tr);
  return (
    <div className="tk-row" data-kind={tr.kind} style={{ height: ROW[tr.kind] }}>
      <div className="tk-head" title={many ? `${KIND_NAME[tr.kind]} ${n}` : KIND_NAME[tr.kind]}>
        <Icon name={ICON[tr.kind]} size={14} />{many ? <b>{n}</b> : null}
      </div>
      <div className={`tk-lane${ghost ? ' is-over' : ''}`} data-track={tr.id} data-kind={tr.kind} onPointerDown={onScrub}>
        {gaps.map((g) => (
          <button
            key={`g${g.start}`} type="button" className="tk-gap" style={{ left: g.start * pps, width: (g.end - g.start) * pps }}
            onPointerDown={(e) => e.stopPropagation()} onClick={() => onCloseGap(g)}
            aria-label={`Close the ${(g.end - g.start).toFixed(1)} second gap`} title={`Close gap · ${(g.end - g.start).toFixed(1)} s`}
          >
            <span><Icon name="tk-gaps" size={13} />{(g.end - g.start) * pps > 96 ? 'Close gap' : null}</span>
          </button>
        ))}
        {tr.clips.map((c) => <ClipBox key={c.id} clip={c} pps={pps} on={picked === c.id} away={moving === c.id} onGrab={onGrab} />)}
        {ghost ? <div className="tk-ghost" style={{ left: ghost.start * pps, width: Math.max(8, ghost.dur * pps) }} /> : null}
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

const ClipBox = memo(function ClipBox({ clip, pps, on, away, onGrab }: {
  clip: Clip; pps: number; on: boolean; away: boolean;
  onGrab: (e: RPointerEvent<HTMLElement>, clip: Clip, edge?: 'l' | 'r') => void;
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
  const label = clip.style?.startsWith('captions') ? 'Captions' : clip.label;
  return (
    <div
      className={`tk-clip${on ? ' is-on' : ''}${away ? ' is-away' : ''}`} data-kind={clip.kind} data-clip={clip.id}
      style={{ left: clip.start * pps, width, ...(still && clip.kind !== 'audio' && clip.kind !== 'text' ? { '--tk-still': `url("${still}")` } : null) } as CSSProperties}
      onPointerDown={(e) => onGrab(e, clip)} role="button" tabIndex={-1} aria-label={`${label}, ${clip.dur.toFixed(1)} seconds`} aria-pressed={on}
    >
      {wave ? <svg className="tk-wave" viewBox={`0 0 ${clip.dur} 1`} preserveAspectRatio="none" aria-hidden="true"><path d={wave} /></svg> : null}
      {width > 34 ? <span className="tk-clip-l ellipsis">{clip.tr ? <i className="tk-badge" title={`Transition: ${clip.tr}`}>{clip.tr}</i> : null}{label}</span> : null}
      <i className="tk-h l" onPointerDown={(e) => onGrab(e, clip, 'l')} aria-hidden="true" />
      <i className="tk-h r" onPointerDown={(e) => onGrab(e, clip, 'r')} aria-hidden="true" />
    </div>
  );
});
