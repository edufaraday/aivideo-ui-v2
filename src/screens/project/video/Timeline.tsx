/* The timeline, revealed under the player for the studio. Feedback first: notes ride on their own lane above the
   cut, so a note and the shot it is about line up on one ruler. Under them sit the cut (a real filmstrip), captions,
   voice and sound effects. Blade, trim and lift are a local sketch with undo; the render itself never changes here.
   The media panel adds to it through TIMELINE_ADD (src/shell/events.ts): clips, text, a caption style, transitions,
   effects, voice and sound land at the playhead in their lane, selected, in the same undo history.
   Performance: everything that doesn't move with the playhead is memoised; the playhead, the played part of the
   waveforms and the minimap marker are transforms; pointer moves only write refs and schedule one frame. */
import {
  memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore,
  type CSSProperties, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtTime, getState, sel, useAppState } from '@/data/store';
import type { Aspect, Note, Person, Project, State, Version } from '@/data/types';
import { TIMELINE_ADD, type TimelineAdd } from '@/shell/events';
import { Icon } from '@/ui/Icon';
import { Avatar, OrgLabel } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { aspectRatio, baseClips, captionsFor, clamp, isOpen, prefersReducedMotion, voiceName, waveSamples, type Caption } from './model';
import { ASSET_MIME, type AssetRef } from '../media/assets';
import './timeline.css';

/** What a drop carries, as timeline items: a media panel tile, or files from the computer (clips and pictures on the
    video lane, other sound on the Sound lane; TIMELINE_ADD still calls that lane 'music'). */
export function itemsFromDrop(dt: DataTransfer): TimelineAdd[] {
  const raw = dt.getData(ASSET_MIME);
  if (raw) {
    try {
      const a = JSON.parse(raw) as AssetRef;
      if (a.kind === 'audio') return [{ lane: 'music', label: a.name, src: a.src }];
      return [{ lane: 'video', label: a.name, src: a.src, poster: a.poster ?? (a.kind === 'image' ? a.src : undefined), duration: a.kind === 'image' ? 5 : undefined }];
    } catch { return []; }
  }
  const out: TimelineAdd[] = [];
  for (const f of Array.from(dt.files ?? [])) {
    const src = URL.createObjectURL(f);
    const label = f.name.replace(/\.[^.]+$/, '') || f.name;
    if (f.type.startsWith('audio/')) out.push({ lane: 'music', label, src });
    else if (f.type.startsWith('image/')) out.push({ lane: 'video', label, src, poster: src, duration: 5 });
    else if (f.type.startsWith('video/')) out.push({ lane: 'video', label, src });
  }
  return out;
}

/* ---------- geometry: seconds and pixels ---------- */
const FPS = 30;
const LANE_PAD = 12; // px of bed before 0:00
const END_PAD = 24; // px of bed after the end
const RULER_H = 22; // matches --tl-ruler-h in timeline.css
const CLIP_H = 38; // video clip height (the video row is 44px)
const PIN_R = 10; // half the avatar on a note pin: a ranged note's bar starts behind it
const SNAP_PX = 8;
const MIN_CLIP = 0.2; // seconds
const MAX_LANE_PX = 16000;
const RULER_STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
const BAR_RATES = [2.5, 5, 10, 20, 40, 80]; // waveform bars per second, picked by zoom
const SAMPLE_RATE = 20; // resolution of waveSamples()

type Tool = 'select' | 'blade';
type Edge = 'start' | 'end';
type TClip = { id: string; root: string; start: number; end: number };
/** Something the media panel put on the timeline. Captions restyle the whole Text lane; a transition sits on a join;
    an effect rides on the clip under its moment. */
type Add = { id: string; lane: TimelineAdd['lane']; label: string; start: number; end: number; src?: string; poster?: string; style?: string };
type Snap = { clips: TClip[]; adds: Add[] };
type Hist = { stack: Snap[]; i: number };
type Span = { start: number; end: number };
type Film = { kind: 'strip'; src: string; frames: number; fw: number } | { kind: 'poster'; src: string };
type Press = { kind: 'press'; id: number; x: number; y: number; clip: string | null; note: string | null; add: string | null; mouse: boolean };
type Gesture =
  | { kind: 'scrub'; id: number }
  | Press
  | { kind: 'trim'; id: number; clip: string; edge: Edge; lo: number; hi: number; from: number }
  | { kind: 'mini'; id: number; off: number };
type Live = {
  pps: number; dur: number; zz: number; zMax: number; vw: number; miniW: number; tool: Tool; snap: boolean;
  committed: TClip[]; adds: Add[]; joins: number[]; edits: number[]; targets: number[]; now: number; notes: Note[]; selId: string | null;
  onSeek: (t: number) => void; onSelectNote: (id: string) => void;
};

/* Sketch edits (keyed by version + duration) and muted tracks (keyed by project) outlive closing the timeline,
   not a reload. The sketches live here, outside React, so a toast's Undo still works after the timeline closes. */
type Mute = { voice: boolean; music: boolean };
const sketches = new Map<string, Hist>();
const sketchSubs = new Set<() => void>();
let sketchVer = 0;
const subscribeSketches = (f: () => void) => { sketchSubs.add(f); return () => { sketchSubs.delete(f); }; };
const sketchVersion = () => sketchVer;
function setSketch(key: string, fn: (h: Hist | undefined) => Hist | undefined) {
  const cur = sketches.get(key);
  const next = fn(cur);
  if (next === cur) return;
  if (next) sketches.set(key, next); else sketches.delete(key);
  sketchVer++;
  sketchSubs.forEach((f) => f());
}
const mutedBy = new Map<string, Mute>();
const NO_MUTE: Mute = { voice: false, music: false };
let seq = 0;

/* ---------- the media panel's inbox ----------
   The Editor listens for TIMELINE_ADD while it shows a cut; the timeline may still be closed (and unmounted), so
   items wait here until it has opened and can place them at the playhead. */
const inbox: TimelineAdd[] = [];
let drainInbox: (() => void) | null = null;

/** Used by the Editor: hears the media panel, opens the timeline if it's closed, and hands the item over. */
export function useTimelineAdds(enabled: boolean, onRefuse?: (item: TimelineAdd) => void) {
  const refuse = useRef(onRefuse);
  refuse.current = onRefuse;
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    const h = (e: Event) => {
      const item = (e as CustomEvent<TimelineAdd>).detail;
      if (!item) return;
      if (!on.current) { refuse.current?.(item); return; }
      inbox.push(item);
      if (!getState().timelineOpen) actions.setTimelineOpen(true);
      drainInbox?.();
    };
    window.addEventListener(TIMELINE_ADD, h);
    return () => {
      window.removeEventListener(TIMELINE_ADD, h);
      // leaving this cut (another timeline, another project): what never got placed must not land on the next one
      inbox.length = 0;
    };
  }, []);
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const UNDO_KEYS = IS_MAC ? '⌘Z' : 'Ctrl+Z';
const REDO_KEYS = IS_MAC ? '⇧⌘Z' : 'Ctrl+Shift+Z';

const frameRound = (t: number) => Math.round(t * FPS) / FPS;
const fmtLen = (sec: number) => (sec < 10 ? `${sec.toFixed(1)} s` : `${Math.round(sec)} s`);

/** "0:42.1": the frame under the playhead, to the tenth. It floors, so 0:59.97 reads 0:59.9, never 0:60.0. */
function fmtTc(t: number): string {
  const f = Math.max(0, Math.floor((isFinite(t) ? t : 0) * FPS + 1e-4)) / FPS;
  const m = Math.floor(f / 60);
  const s = Math.floor((f - m * 60) * 10 + 1e-6) / 10;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

/** Keyboard focus only: a mouse press also focuses a pin, and that shouldn't open its card. */
function focusVisible(el: Element) {
  try { return el.matches(':focus-visible'); } catch { return true; }
}

/** Pins closer than this many px stack; past MAX_STACK deep they sit under a "+N" chip. */
const STACK_PX = 10;
const MAX_STACK = 3;

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function noise(k: number) {
  return (Math.imul((k | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) / 4294967296;
}

function useImageSize(src?: string) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    setSize(null);
    if (!src) return;
    let alive = true;
    const img = new Image();
    img.onload = () => { if (alive && img.naturalWidth) setSize({ w: img.naturalWidth, h: img.naturalHeight }); };
    img.src = src;
    return () => { alive = false; img.onload = null; };
  }, [src]);
  return size;
}

/* ---------- edit helpers ---------- */
function snapTime(t: number, pps: number, list: number[], extra?: number): { t: number; hit: boolean } {
  let best = t;
  let bd = SNAP_PX / pps;
  let hit = false;
  for (const x of list) {
    const d = Math.abs(x - t);
    if (d < bd) { bd = d; best = x; hit = true; }
  }
  if (extra !== undefined && Math.abs(extra - t) < bd) { best = extra; hit = true; }
  return { t: best, hit };
}

const cuttable = (list: TClip[], t: number) => list.find((c) => t >= c.start + MIN_CLIP - 1e-6 && t <= c.end - MIN_CLIP + 1e-6);

function withTrim(list: TClip[], clip: string, edge: Edge, t: number): TClip[] {
  return list.map((c) => (c.id !== clip ? c : edge === 'start' ? { ...c, start: t } : { ...c, end: t }));
}

function sameClips(a: TClip[], b: TClip[]) {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x.start - y.start);
  const sb = [...b].sort((x, y) => x.start - y.start);
  return sa.every((c, i) => c.root === sb[i].root && Math.abs(c.start - sb[i].start) < 1e-6 && Math.abs(c.end - sb[i].end) < 1e-6);
}

/** A split clip keeps its name; later pieces get a counter so each stays findable ("Hook · 2"). */
function clipNames(list: TClip[], roots: Record<string, string>): Record<string, string> {
  const by: Record<string, TClip[]> = {};
  for (const c of list) (by[c.root] ??= []).push(c);
  const out: Record<string, string> = {};
  for (const [root, arr] of Object.entries(by)) {
    const name = roots[root] ?? 'Clip';
    arr.sort((a, b) => a.start - b.start).forEach((c, i) => { out[c.id] = i ? `${name} · ${i + 1}` : name; });
  }
  return out;
}

function gapsOf(list: TClip[], dur: number): Span[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  let cur = 0;
  for (const c of sorted) {
    if (c.start - cur > 0.02) out.push({ start: cur, end: c.start });
    cur = Math.max(cur, c.end);
  }
  if (dur - cur > 0.02) out.push({ start: cur, end: dur });
  return out;
}

function noteStatus(s: State, n: Note): string {
  const vis = n.visibility === 'studio' ? ' · Studio only' : '';
  if (n.status === 'fixed') {
    const v = sel.version(s, n.fixedInVersionId);
    return (v ? `Fixed in v${v.n}` : 'Fixed') + vis;
  }
  if (n.status === 'resolved') return 'Resolved' + vis;
  if (n.status === 'claude') return 'With Claude' + vis;
  const r = n.replies.length;
  return (r ? `${r} ${r === 1 ? 'reply' : 'replies'}` : 'Open') + vis;
}

/* ---------- audio ---------- */
/** Voice lines: runs of speech split where the voice rests for more than about half a second. */
function speechSpans(samples: number[], dur: number): Span[] {
  const QUIET = 0.085, GAP = 11, MIN = 8;
  const n = samples.length;
  const out: Span[] = [];
  let i = 0;
  while (i < n) {
    while (i < n && samples[i] < QUIET) i++;
    if (i >= n) break;
    const s0 = i;
    let last = i;
    let j = i;
    while (j < n) {
      if (samples[j] >= QUIET) { last = j; j++; continue; }
      let k = j;
      while (k < n && samples[k] < QUIET) k++;
      if (k - j >= GAP || k >= n) break;
      j = k;
    }
    if (last - s0 + 1 >= MIN) {
      out.push({ start: Math.max(0, s0 / SAMPLE_RATE - 0.04), end: Math.min(dur, (last + 1) / SAMPLE_RATE + 0.04) });
    }
    i = Math.max(j, last + 1);
  }
  return out;
}

function barAmp(samples: number[], k: number, rate: number): number {
  const n = samples.length;
  if (!n) return 0;
  if (rate <= SAMPLE_RATE) {
    const a = Math.floor((k / rate) * SAMPLE_RATE);
    const b = Math.max(a + 1, Math.floor(((k + 1) / rate) * SAMPLE_RATE));
    let m = 0;
    for (let i = Math.max(0, a); i < Math.min(n, b); i++) if (samples[i] > m) m = samples[i];
    return m;
  }
  const x = ((k + 0.5) / rate) * SAMPLE_RATE - 0.5;
  const i = clamp(Math.floor(x), 0, n - 1);
  const f = clamp(x - i, 0, 1);
  const v = samples[i] * (1 - f) + samples[Math.min(n - 1, i + 1)] * f;
  return v * (0.72 + 0.28 * noise(k * 31 + rate));
}

/** Mirrored bars for one clip: x in clip-local seconds, y in 0–100. Bars sit on a global grid, so the shape is
    the same on every render and in every clip. */
function wavePath(samples: number[], span: Span, rate: number): string {
  let d = '';
  const k0 = Math.ceil(span.start * rate - 0.5);
  const k1 = Math.floor(span.end * rate - 0.5);
  for (let k = k0; k <= k1; k++) {
    const x = (k + 0.5) / rate - span.start;
    const h = 2.5 + clamp(barAmp(samples, k, rate), 0, 1) * 40;
    d += `M${x.toFixed(3)} ${(50 - h).toFixed(1)}V${(50 + h).toFixed(1)}`;
  }
  return d;
}

/* =====================================================================================================
   Timeline
   ===================================================================================================== */
export function Timeline({ project, version, aspect, duration, time, playing, notes, selected, onSeek, onSelectNote, blank }: {
  project: Project;
  version: Version;
  /** nothing rendered yet: empty lanes over the default length, ready for whatever is dropped on them */
  blank?: boolean;
  /** the shape of this timeline's video (a project's timelines can differ); the project's when not given */
  aspect?: Aspect;
  duration: number;
  time: number;
  playing: boolean;
  notes: Note[];
  selected?: Note;
  onSeek: (t: number) => void;
  onSelectNote: (id: string) => void;
}) {
  const s = useAppState();
  const dur = Math.max(0.5, duration);
  const now = clamp(time, 0, dur);

  const [tool, setTool] = useState<Tool>('select');
  const [snap, setSnap] = useState(true);
  const [z, setZ] = useState(1);
  const [vw, setVw] = useState(0);
  const [miniW, setMiniW] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [trim, setTrim] = useState<{ clip: string; edge: Edge; t: number } | null>(null);
  const [card, setCard] = useState<{ id: string; x: number; y: number } | null>(null);
  const [, setMuteTick] = useState(0);
  const mute = mutedBy.get(project.id) ?? NO_MUTE;
  const toggleMute = useCallback((k: keyof Mute) => {
    const cur = mutedBy.get(project.id) ?? NO_MUTE;
    mutedBy.set(project.id, { ...cur, [k]: !cur[k] });
    setMuteTick((x) => x + 1);
  }, [project.id]);
  useSyncExternalStore(subscribeSketches, sketchVersion, sketchVersion);
  const [pickedAdd, setPickedAdd] = useState<string | null>(null);
  const keysId = useId();

  const viewRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const headsRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const ghostLabelRef = useRef<HTMLSpanElement | null>(null);
  const bladeRef = useRef<HTMLDivElement | null>(null);
  const guideRef = useRef<HTMLDivElement | null>(null);
  const miniRef = useRef<HTMLDivElement | null>(null);
  const winRef = useRef<HTMLSpanElement | null>(null);
  const scrollX = useRef(0);
  const userScrollAt = useRef(0);
  /** where the timeline last scrolled itself, so a scroll event can tell that from a person scrolling */
  const autoSl = useRef<number | null>(null);
  const lastNow = useRef(0);
  const anchor = useRef<{ t: number; ox: number } | null>(null);
  const zRef = useRef(1);

  /* ---- zoom: pixels per second, from "the whole cut fits" to a few px per frame ---- */
  const viewW = vw || 720;
  const fitPps = Math.max(0.5, (viewW - LANE_PAD - END_PAD - 1) / dur);
  const maxPps = Math.max(fitPps * 2, Math.min(200, MAX_LANE_PX / dur));
  const zMax = maxPps / fitPps;
  const zz = clamp(z, 1, zMax);
  const pps = fitPps * zz;
  const contentW = Math.ceil(LANE_PAD + dur * pps + END_PAD);
  const atFit = zz <= 1.0001;

  /* ---- the cut, as a local sketch with history ---- */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => (blank ? [] : baseClips(project, version, dur)), [project.id, project.kind, version.id, version.n, dur, blank]);
  const roots = useMemo(() => Object.fromEntries(base.map((c, i) => [`c${i}`, c.name])) as Record<string, string>, [base]);
  const baseT = useMemo<TClip[]>(() => base.map((c, i) => ({ id: `c${i}`, root: `c${i}`, start: c.start, end: c.end })), [base]);
  const baseJoins = useMemo(() => base.slice(1).map((c) => c.start), [base]);
  const key = `${version.id}@${dur.toFixed(1)}`;
  const baseSnap = useMemo<Snap>(() => ({ clips: baseT, adds: [] }), [baseT]);
  const hist = sketches.get(key);
  const shown = hist ? hist.stack[hist.i] : baseSnap;
  const committed = shown.clips;
  const adds = shown.adds;
  const clips = useMemo(() => (trim ? withTrim(committed, trim.clip, trim.edge, trim.t) : committed), [committed, trim]);
  const names = useMemo(() => clipNames(clips, roots), [clips, roots]);
  const gaps = useMemo(() => (blank ? [] : gapsOf(clips, dur)), [clips, dur, blank]);
  const joins = useMemo(
    () => baseJoins.filter((j) => clips.some((c) => Math.abs(c.end - j) < 1e-4) && clips.some((c) => Math.abs(c.start - j) < 1e-4)),
    [baseJoins, clips],
  );
  const changed = useMemo(() => adds.length > 0 || !sameClips(committed, baseT), [committed, adds, baseT]);
  const canUndo = !!hist && hist.i > 0;
  const canRedo = !!hist && hist.i < hist.stack.length - 1;
  const targets = useMemo(() => {
    const out = [0, dur];
    for (const c of committed) out.push(c.start, c.end);
    for (const a of adds) if (a.lane !== 'captions') out.push(a.start, a.end);
    for (const n of notes) { out.push(n.t); if (n.tEnd !== undefined) out.push(n.tEnd); }
    return out;
  }, [committed, adds, notes, dur]);
  const edits = useMemo(
    () => [...new Set([0, dur, ...committed.flatMap((c) => [c.start, c.end])].map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b),
    [committed, dur],
  );

  /** One history for the cut and what was added to it: undo walks back through both. */
  const commitSnap = useCallback((fn: (cur: Snap) => Snap) => {
    setSketch(key, (h) => {
      const base = h ?? { stack: [baseSnap], i: 0 };
      const cur = base.stack[base.i];
      const next = fn(cur);
      if (next === cur) return h;
      const stack = [...base.stack.slice(0, base.i + 1), next].slice(-100);
      return { stack, i: stack.length - 1 };
    });
  }, [key, baseSnap]);
  const commit = useCallback((next: TClip[]) => commitSnap((cur) => ({ clips: next, adds: cur.adds })), [commitSnap]);
  const commitAdds = useCallback((fn: (cur: Add[]) => Add[]) => commitSnap((cur) => {
    const next = fn(cur.adds);
    return next === cur.adds ? cur : { clips: cur.clips, adds: next };
  }), [commitSnap]);
  const removeAdd = useCallback((id: string) => commitAdds((cur) => (cur.some((a) => a.id === id) ? cur.filter((a) => a.id !== id) : cur)), [commitAdds]);
  const undo = useCallback(() => setSketch(key, (h) => (h && h.i > 0 ? { ...h, i: h.i - 1 } : h)), [key]);
  const redo = useCallback(() => setSketch(key, (h) => (h && h.i < h.stack.length - 1 ? { ...h, i: h.i + 1 } : h)), [key]);

  useEffect(() => { setPicked(null); setPickedAdd(null); setTrim(null); }, [key]);
  // a selection that undo took away goes with it
  useEffect(() => { if (picked && !committed.some((c) => c.id === picked)) setPicked(null); }, [committed, picked]);
  useEffect(() => { if (pickedAdd && !adds.some((a) => a.id === pickedAdd)) setPickedAdd(null); }, [adds, pickedAdd]);

  /* ---- what the lanes draw ---- */
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const captions = useMemo(() => (blank ? [] : captionsFor(project, version, dur)), [project.id, version.n, dur, blank]);
  // the parent re-renders every frame while playing: keep store lookups out of that path
  const voice = useMemo(() => voiceName(s, project, version.timelineId), [s, project, version.timelineId]);
  const people = useCallback((id: string) => sel.person(s, id), [s]);
  const openCount = useMemo(() => notes.filter(isOpen).length, [notes]);
  const seed = useMemo(() => hash(project.id), [project.id]);
  const voiceSamples = useMemo(() => waveSamples('voice', dur, seed + version.n), [dur, seed, version.n]);
  const voiceSpans = useMemo(() => (blank ? [] : speechSpans(voiceSamples, dur)), [voiceSamples, dur, blank]);
  const rate = BAR_RATES.filter((r) => pps / r >= 3.4).pop() ?? BAR_RATES[0];
  const barW = clamp((pps / rate) * 0.5, 1.4, 3);
  const voicePaths = useMemo(() => voiceSpans.map((sp) => wavePath(voiceSamples, sp, rate)), [voiceSpans, voiceSamples, rate]);
  const voiceEl = useMemo(() => <Waves spans={voiceSpans} paths={voicePaths} pps={pps} label={voice} kind="voice" />, [voiceSpans, voicePaths, pps, voice]);

  const stripSize = useImageSize(version.strip);
  const ar = aspectRatio(aspect ?? project.aspect);
  const film = useMemo<Film>(() => {
    if (version.strip && stripSize) {
      const frames = Math.max(1, Math.round(stripSize.w / (stripSize.h * ar)));
      return { kind: 'strip', src: version.strip, frames, fw: CLIP_H * (stripSize.w / frames / stripSize.h) };
    }
    return { kind: 'poster', src: version.poster };
  }, [version.strip, version.poster, stripSize, ar]);

  /* ---- latest values for rAF callbacks and stable handlers ---- */
  const live = useRef<Live>(null as unknown as Live);
  live.current = { pps, dur, zz, zMax, vw: viewW, miniW, tool, snap, committed, adds, joins, edits, targets, now, notes, selId: selected?.id ?? null, onSeek, onSelectNote };

  /* ---- measure the bed and the overview bar ---- */
  useLayoutEffect(() => {
    const view = viewRef.current;
    const mini = miniRef.current;
    if (!view) return;
    const measure = () => {
      setVw(view.clientWidth);
      if (mini) setMiniW(mini.clientWidth);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(view);
    if (mini) ro.observe(mini);
    return () => ro.disconnect();
  }, []);

  /** Mirror the scroll position into the minimap window (and the track headers, if the bed scrolls vertically). */
  const syncScroll = useCallback(() => {
    const v = viewRef.current;
    if (!v) return;
    const L = live.current;
    scrollX.current = v.scrollLeft;
    const win = winRef.current;
    if (win && L.miniW) {
      const a = clamp((v.scrollLeft - LANE_PAD) / L.pps, 0, L.dur);
      const b = clamp((v.scrollLeft + L.vw - LANE_PAD) / L.pps, 0, L.dur);
      win.style.transform = `translate3d(${((a / L.dur) * L.miniW).toFixed(1)}px,0,0)`;
      win.style.width = `${Math.max(8, ((b - a) / L.dur) * L.miniW).toFixed(1)}px`;
    }
    const heads = headsRef.current;
    if (heads) heads.style.transform = v.scrollTop ? `translate3d(0,${-v.scrollTop}px,0)` : '';
  }, []);

  // keep the zoom anchor (pointer, playhead or centre) where it was on screen
  useLayoutEffect(() => {
    const v = viewRef.current;
    const a = anchor.current;
    if (v && a) {
      anchor.current = null;
      v.scrollLeft = LANE_PAD + a.t * pps - a.ox;
    }
    syncScroll();
  }, [pps, viewW, miniW, dur, syncScroll]);

  const zoomTo = useCallback((next: number, clientX?: number) => {
    const L = live.current;
    const v = viewRef.current;
    const target = clamp(next, 1, L.zMax);
    if (Math.abs(target - clamp(zRef.current, 1, L.zMax)) < 1e-4) return;
    if (v) {
      let ox: number;
      if (clientX !== undefined) ox = clientX - v.getBoundingClientRect().left;
      else {
        const ph = LANE_PAD + L.now * L.pps - v.scrollLeft;
        ox = ph >= 0 && ph <= L.vw ? ph : L.vw / 2;
      }
      anchor.current = { t: (v.scrollLeft + ox - LANE_PAD) / L.pps, ox };
    }
    zRef.current = target;
    setZ(target);
  }, []);
  const zoomStep = useCallback((f: number) => zoomTo(clamp(zRef.current, 1, live.current.zMax) * f), [zoomTo]);

  // ⌘/Ctrl + wheel (and trackpad pinch) zooms around the pointer; a plain wheel scrolls time when zoomed in
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const onWheel = (e: WheelEvent) => {
      userScrollAt.current = performance.now();
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const dy = clamp(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, -60, 60);
        zoomTo(clamp(zRef.current, 1, live.current.zMax) * Math.exp(-dy * 0.012), e.clientX);
        return;
      }
      if (e.shiftKey || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (view.scrollWidth <= view.clientWidth + 1 || view.scrollHeight > view.clientHeight + 1) return;
      e.preventDefault();
      view.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    };
    view.addEventListener('wheel', onWheel, { passive: false });
    return () => view.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  /* ---- pointer: handlers write refs, one frame does the work ---- */
  const ptr = useRef({ x: 0, y: 0, zone: null as string | null, inside: false });
  const gesture = useRef<Gesture | null>(null);
  const raf = useRef(0);
  const frameRef = useRef<() => void>(() => {});
  const schedule = useCallback(() => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => { raf.current = 0; frameRef.current(); });
  }, []);
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; }, []);

  const timeAt = (clientX: number) => {
    const r = contentRef.current?.getBoundingClientRect();
    const L = live.current;
    return r ? clamp((clientX - r.left - LANE_PAD) / L.pps, 0, L.dur) : 0;
  };
  /** Where a cut or a trim lands: snapped to cuts, notes and the playhead, or else to the nearest frame. */
  const toolTime = (raw: number) => {
    const L = live.current;
    if (L.snap) {
      const r = snapTime(raw, L.pps, L.targets, L.now);
      if (r.hit) return r;
    }
    return { t: clamp(frameRound(raw), 0, L.dur), hit: false };
  };

  frameRef.current = () => {
    const view = viewRef.current;
    const content = contentRef.current;
    if (!view || !content) return;
    const L = live.current;
    const p = ptr.current;
    const g = gesture.current;
    // reads first
    const cr = content.getBoundingClientRect();
    const vr = g && g.kind !== 'mini' ? view.getBoundingClientRect() : null;
    const mr = g?.kind === 'mini' ? miniRef.current?.getBoundingClientRect() ?? null : null;
    const sl = view.scrollLeft;
    const maxSl = view.scrollWidth - view.clientWidth;
    const raw = clamp((p.x - cr.left - LANE_PAD) / L.pps, 0, L.dur);
    let guide: number | null = null;
    let edgeDir = 0;

    if (g?.kind === 'scrub') {
      const r = L.snap ? snapTime(raw, L.pps, L.targets) : { t: raw, hit: false };
      if (r.hit) guide = r.t;
      if (Math.abs(r.t - L.now) > 1e-4) L.onSeek(r.t);
    } else if (g?.kind === 'trim') {
      const r = toolTime(raw);
      const t = clamp(r.t, g.lo, g.hi);
      if (r.hit && t === r.t) guide = t;
      setTrim((cur) => (cur && cur.clip === g.clip && cur.edge === g.edge && Math.abs(cur.t - t) < 1e-5 ? cur : { clip: g.clip, edge: g.edge, t }));
    } else if (g?.kind === 'mini' && mr && mr.width) {
      const tp = clamp((p.x - mr.left) / mr.width, 0, 1) * L.dur;
      view.scrollLeft = LANE_PAD + (tp - g.off) * L.pps;
      userScrollAt.current = performance.now();
    }
    // dragging the playhead or a trim handle past an edge scrolls time, until there is no more time that way
    if (vr && (g?.kind === 'scrub' || g?.kind === 'trim')) {
      edgeDir = p.x < vr.left + 28 ? -1 : p.x > vr.right - 28 ? 1 : 0;
      const next = clamp(sl + edgeDir * 12, 0, Math.max(0, maxSl));
      if (edgeDir && Math.abs(next - sl) >= 0.5) {
        view.scrollLeft = next;
        userScrollAt.current = performance.now();
      } else edgeDir = 0;
    }

    const hovering = !g && p.inside;
    const ghost = ghostRef.current;
    if (ghost) {
      const on = hovering && p.zone === 'ruler';
      ghost.style.opacity = on ? '1' : '0';
      if (on) {
        const gx = LANE_PAD + raw * L.pps;
        ghost.style.transform = `translate3d(${gx.toFixed(1)}px,0,0)`;
        // near either end the label leans inwards so the bed's rounded edge never clips it
        ghost.dataset.edge = gx < 34 ? 'start' : gx > L.dur * L.pps + LANE_PAD + END_PAD - 34 ? 'end' : '';
        if (ghostLabelRef.current) ghostLabelRef.current.textContent = fmtTc(raw);
      }
    }
    const blade = bladeRef.current;
    if (blade) {
      const on = hovering && L.tool === 'blade' && p.zone === 'video';
      blade.style.opacity = on ? '1' : '0';
      if (on) {
        const r = toolTime(raw);
        if (r.hit) guide = r.t;
        blade.dataset.ok = cuttable(L.committed, r.t) ? 'true' : 'false';
        blade.style.transform = `translate3d(${(LANE_PAD + r.t * L.pps).toFixed(1)}px,0,0)`;
      }
    }
    const sg = guideRef.current;
    if (sg) {
      sg.style.opacity = guide !== null ? '1' : '0';
      if (guide !== null) sg.style.transform = `translate3d(${(LANE_PAD + guide * L.pps).toFixed(1)}px,0,0)`;
    }
    if (edgeDir) schedule();
  };

  // the hover visuals follow tool and zoom changes too
  useEffect(() => { schedule(); }, [tool, pps, snap, schedule]);
  useEffect(() => { setCard(null); }, [pps]);

  /* ---- edits ---- */
  const cutAt = (t: number): boolean => {
    const list = live.current.committed;
    const c = cuttable(list, t);
    if (!c) return false;
    const right: TClip = { id: `${c.root}.${++seq}`, root: c.root, start: t, end: c.end };
    commit(list.flatMap((x) => (x === c ? [{ ...c, end: t }, right] : [x])));
    return true;
  };
  const lift = (id: string) => {
    const list = live.current.committed;
    if (!list.some((c) => c.id === id)) return;
    commit(list.filter((c) => c.id !== id));
    setPicked(null);
  };
  const reset = useCallback(() => { commitSnap((cur) => (cur.adds.length || !sameClips(cur.clips, baseT) ? baseSnap : cur)); setPicked(null); setPickedAdd(null); }, [commitSnap, baseT, baseSnap]);

  /* ---- the media panel puts things on the timeline, at the playhead ---- */
  const insert = (item: TimelineAdd, at?: number) => {
    const L = live.current;
    const t = clamp(frameRound(at ?? L.now), 0, L.dur);
    const id = `a${++seq}`;
    const span = (want: number) => {
      const d = clamp(want, MIN_CLIP, L.dur);
      const a = Math.min(t, Math.max(0, L.dur - d));
      return { start: a, end: Math.min(L.dur, a + d) };
    };
    let add: Add;
    let msg: string;
    switch (item.lane) {
      case 'video':
        add = { id, lane: 'video', label: item.label, ...span(item.duration ?? 3), src: item.src, poster: item.poster };
        msg = `Added ${item.label} at ${fmtTime(add.start)}`;
        break;
      case 'text':
        add = { id, lane: 'text', label: item.label, ...span(item.duration ?? 3), style: item.style };
        msg = `Added ${item.label} at ${fmtTime(add.start)}`;
        break;
      case 'voice':
      case 'music':
        add = { id, lane: item.lane, label: item.label, ...span(item.duration ?? 4), src: item.src };
        msg = `Added ${item.label} at ${fmtTime(add.start)}`;
        break;
      case 'captions':
        add = { id, lane: 'captions', label: item.label, style: item.style, start: 0, end: L.dur };
        msg = `Captions now in ${item.label}`;
        break;
      case 'transition': {
        const cuts = L.joins.length ? L.joins : L.edits.filter((x) => x > 0.01 && x < L.dur - 0.01);
        const j = cuts.length ? cuts.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), cuts[0]) : t;
        add = { id, lane: 'transition', label: item.label, start: j, end: j };
        msg = `Added ${item.label} at the cut at ${fmtTime(j)}`;
        break;
      }
      case 'effect': {
        const host = L.committed.find((c) => t >= c.start - 1e-4 && t < c.end - 1e-4);
        add = { id, lane: 'effect', label: item.label, start: t, end: t, src: item.src };
        msg = host ? `Added ${item.label} to ${names[host.id] ?? 'the clip'} at ${fmtTime(t)}` : `Added ${item.label} at ${fmtTime(t)}`;
        break;
      }
    }
    commitAdds((cur) => {
      let next = [...cur, add];
      // one transition per cut, one caption style per cut: the newest wins
      if (add.lane === 'transition') next = next.filter((a) => a.id === id || !(a.lane === 'transition' && Math.abs(a.start - add.start) < 1e-3));
      if (add.lane === 'captions') next = next.filter((a) => a.id === id || a.lane !== 'captions');
      return next;
    });
    setPicked(null);
    setPickedAdd(add.lane === 'captions' ? null : id);
    if (add.lane !== 'captions' && add.lane !== 'transition' && add.lane !== 'effect' && Math.abs(add.start - t) > 0.05) L.onSeek(add.start);
    // several at once (the panel can add a set) say so in one toast, with one Undo for all of them
    const b = (said.current ??= { ids: [], msgs: [], t });
    b.ids.push(id);
    b.msgs.push(msg);
    if (b.ids.length === 1) {
      window.setTimeout(() => {
        const done = said.current;
        said.current = null;
        if (!done) return;
        const text = done.ids.length === 1 ? done.msgs[0] : `Added ${done.ids.length} items at ${fmtTime(done.t)}`;
        toast(text, { action: { label: 'Undo', run: () => done.ids.forEach((x) => removeAdd(x)) } });
      }, 0);
    }
  };
  const said = useRef<{ ids: string[]; msgs: string[]; t: number } | null>(null);
  const insertRef = useRef(insert);
  insertRef.current = insert;
  useEffect(() => {
    const drain = () => { while (inbox.length) insertRef.current(inbox.shift()!); };
    drainInbox = drain;
    // items that arrived while the timeline was opening
    drain();
    return () => { if (drainInbox === drain) drainInbox = null; };
  }, []);

  const tap = (g: Press, clientX: number) => {
    const L = live.current;
    const raw = timeAt(clientX);
    const note = g.note ? L.notes.find((n) => n.id === g.note) : undefined;
    if (note) { setPicked(null); setPickedAdd(null); L.onSelectNote(note.id); L.onSeek(note.t); return; }
    if (g.add && L.adds.some((a) => a.id === g.add)) { setPicked(null); setPickedAdd(g.add); return; }
    setPickedAdd(null);
    if (g.clip && L.tool === 'blade') { cutAt(toolTime(raw).t); return; }
    if (g.clip) { setPicked(g.clip); return; }
    setPicked(null);
    L.onSeek(L.snap ? snapTime(raw, L.pps, L.targets).t : raw);
  };

  const zoneOf = (el: EventTarget | null) => (el instanceof Element ? el.closest('[data-lane]')?.getAttribute('data-lane') ?? null : null);

  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || gesture.current) return;
    const el = e.target as Element;
    const view = e.currentTarget;
    ptr.current = { x: e.clientX, y: e.clientY, zone: zoneOf(el), inside: true };
    setCard(null);
    if (el.closest('.tl-pin, .tl-more')) return; // their own clicks select the note or open the crowd
    const mouse = e.pointerType === 'mouse';
    if (mouse) view.focus({ preventScroll: true });
    const L = live.current;

    const handle = el.closest<HTMLElement>('.tl-handle');
    if (handle) {
      const id = handle.closest<HTMLElement>('[data-clip]')?.dataset.clip;
      const sorted = [...L.committed].sort((a, b) => a.start - b.start);
      const i = sorted.findIndex((c) => c.id === id);
      if (!id || i < 0) return;
      const c = sorted[i];
      const edge: Edge = handle.dataset.edge === 'start' ? 'start' : 'end';
      const lo = edge === 'start' ? (sorted[i - 1]?.end ?? 0) : c.start + MIN_CLIP;
      const hi = edge === 'start' ? c.end - MIN_CLIP : (sorted[i + 1]?.start ?? L.dur);
      const from = edge === 'start' ? c.start : c.end;
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'trim', id: e.pointerId, clip: id, edge, lo, hi, from };
      setTrim({ clip: id, edge, t: from });
      return;
    }
    if (ptr.current.zone === 'ruler' || el.closest('.tl-ph-head')) {
      e.preventDefault();
      view.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'scrub', id: e.pointerId };
      schedule();
      return;
    }
    if (!ptr.current.zone) return;
    const add = el.closest<HTMLElement>('[data-add]')?.dataset.add ?? null;
    const clip = add ? null : el.closest<HTMLElement>('[data-clip]')?.dataset.clip ?? null;
    const note = el.closest<HTMLElement>('.tl-range')?.dataset.note ?? null;
    gesture.current = { kind: 'press', id: e.pointerId, x: e.clientX, y: e.clientY, clip, note, add, mouse };
    // a mouse drag from anywhere scrubs; on touch the bed pans natively and a tap seeks
    if (mouse) { e.preventDefault(); view.setPointerCapture(e.pointerId); }
  };

  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const p = ptr.current;
    const g = gesture.current;
    p.x = e.clientX;
    p.y = e.clientY;
    p.inside = true;
    if (!g) p.zone = zoneOf(e.target);
    if (g?.kind === 'press' && g.id === e.pointerId) {
      const d = Math.hypot(e.clientX - g.x, e.clientY - g.y);
      if (g.mouse && d > 3) gesture.current = { kind: 'scrub', id: e.pointerId };
      else if (!g.mouse && d > 10) gesture.current = null;
    }
    schedule();
  };

  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const view = e.currentTarget;
    const g = gesture.current;
    const mine = !!g && g.id === e.pointerId && g.kind !== 'mini';
    if (mine) gesture.current = null; // before the release, so the lost-capture handler finds nothing to cancel
    if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
    if (!mine || !g) return;
    const cancel = e.type === 'pointercancel';
    if (g.kind === 'trim') {
      setTrim(null);
      if (!cancel) {
        const t = clamp(toolTime(timeAt(e.clientX)).t, g.lo, g.hi);
        if (Math.abs(t - g.from) > 1e-4) commit(withTrim(live.current.committed, g.clip, g.edge, t));
      }
    } else if (g.kind === 'press' && !cancel) {
      tap(g, e.clientX);
    }
    ptr.current.zone = null;
    schedule();
  };
  /** The view lost its capture without a pointerup (the window lost focus mid-drag): end the gesture, keep nothing.
      Only the view's own capture counts; a touch's implicit capture on a child moving to the view is not a loss. */
  const onLost = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const g = gesture.current;
    if (!g || g.id !== e.pointerId || g.kind === 'mini') return;
    gesture.current = null;
    if (g.kind === 'trim') setTrim(null);
    ptr.current.zone = null;
    schedule();
  };
  const onLeave = () => { ptr.current.inside = false; schedule(); };

  const onScroll = () => {
    const v = viewRef.current;
    if (v) {
      // a finger pan, a trackpad or the scrollbar: playback stops following for a moment
      const a = autoSl.current;
      if ((a === null || Math.abs(v.scrollLeft - a) > 1) && !gesture.current) userScrollAt.current = performance.now();
      autoSl.current = null;
    }
    syncScroll();
    setCard((c) => (c ? null : c));
  };

  /* ---- minimap: drag the window, or click outside it to jump there ---- */
  const onMiniDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || gesture.current) return;
    const v = viewRef.current;
    const L = live.current;
    const r = e.currentTarget.getBoundingClientRect();
    if (!v || !r.width || L.zz <= 1.0001) return;
    e.preventDefault();
    const tp = clamp((e.clientX - r.left) / r.width, 0, 1) * L.dur;
    const a = (v.scrollLeft - LANE_PAD) / L.pps;
    const b = (v.scrollLeft + L.vw - LANE_PAD) / L.pps;
    const inside = tp >= a && tp <= b;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { kind: 'mini', id: e.pointerId, off: inside ? tp - a : (b - a) / 2 };
    ptr.current.x = e.clientX;
    schedule();
  };
  const onMiniMove = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (g?.kind !== 'mini' || g.id !== e.pointerId) return;
    ptr.current.x = e.clientX;
    schedule();
  };
  const onMiniUp = (e: RPointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (g?.kind === 'mini' && g.id === e.pointerId) gesture.current = null;
    const el = e.currentTarget;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
  };

  /* ---- keep the playhead in view ---- */
  useEffect(() => {
    const moved = Math.abs(now - lastNow.current) > 1e-4;
    lastNow.current = now;
    const v = viewRef.current;
    const L = live.current;
    if (!v || gesture.current || L.zz <= 1.0001) return;
    if (!playing && !moved) return; // pausing never pulls the view back to the playhead
    const x = LANE_PAD + now * L.pps;
    const sl = scrollX.current;
    if (x >= sl + 6 && x <= sl + L.vw - 40) return;
    if (playing) {
      if (performance.now() - userScrollAt.current < 1500) return; // someone is looking elsewhere
      v.scrollLeft = x - L.vw * 0.15; // turn the page
    } else {
      v.scrollLeft = x - L.vw / 2;
    }
    scrollX.current = v.scrollLeft;
    autoSl.current = v.scrollLeft;
  }, [now, playing]);

  // a note picked elsewhere (the notes panel, a link) comes into view
  useEffect(() => {
    const v = viewRef.current;
    const L = live.current;
    if (!selected || !v || L.zz <= 1.0001) return;
    const x = LANE_PAD + selected.t * L.pps;
    const sl = scrollX.current;
    if (x >= sl + 24 && x <= sl + L.vw - 60) return;
    v.scrollTo({ left: x - L.vw / 3, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  /* ---- notes on the lane ---- */
  const pinEnter = useCallback((n: Note, el: HTMLElement, pointerType?: string) => {
    if (pointerType && pointerType !== 'mouse') return;
    if (live.current.selId === n.id) return; // its own card is open already
    const r = el.getBoundingClientRect();
    setCard({ id: n.id, x: r.left + r.width / 2, y: r.top });
  }, []);
  const pinLeave = useCallback(() => setCard(null), []);
  // Esc closes the card wherever focus is, and only the card (capture phase, before the view's own keys)
  const cardOpen = !!card;
  useEffect(() => {
    if (!cardOpen) return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      setCard(null);
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [cardOpen]);
  const pinPick = useCallback((n: Note) => {
    setCard(null);
    live.current.onSelectNote(n.id);
    live.current.onSeek(n.t);
  }, []);
  /** "+N" on a crowded moment: zoom in around it until its pins stand apart; at full zoom, step through the
      notes hidden under the chip. */
  const pinMore = useCallback((group: Note[]) => {
    const L = live.current;
    const v = viewRef.current;
    setCard(null);
    const ts = group.map((n) => n.t).sort((a, b) => a - b);
    let gap = Infinity;
    for (let i = 1; i < ts.length; i++) {
      const d = ts[i] - ts[i - 1];
      if (d > 1e-3 && d < gap) gap = d;
    }
    const fit = L.pps / L.zz;
    // notes on the very same frame never stand apart: step through them instead of zooming
    const want = gap === Infinity ? 0 : 26 / gap / fit;
    if (v && L.zz < L.zMax - 1e-3 && want > L.zz * 1.05) {
      // keep the middle of the crowd where it is on screen
      const mid = (ts[0] + ts[ts.length - 1]) / 2;
      const cx = v.getBoundingClientRect().left + LANE_PAD + mid * L.pps - v.scrollLeft;
      zoomTo(Math.min(L.zMax, Math.max(want, L.zz * 1.5)), cx);
      return;
    }
    const hidden = group.slice(MAX_STACK);
    const i = hidden.findIndex((n) => n.id === L.selId);
    pinPick(hidden[(i + 1) % hidden.length]);
  }, [zoomTo, pinPick]);

  /* ---- keys, while the timeline has focus ---- */
  const onKey = (e: RKeyboardEvent<HTMLElement>) => {
    if (e.defaultPrevented) return;
    const tgt = e.target as HTMLElement;
    if (tgt.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    const L = live.current;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (mod && !e.altKey && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && !e.altKey && k === 'y') { e.preventDefault(); redo(); return; }
    if (mod || e.altKey) return;
    const onSlider = !!tgt.closest('[role="slider"]');
    switch (k) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (onSlider) return;
        e.preventDefault();
        const dir = k === 'ArrowLeft' ? -1 : 1;
        const t = e.shiftKey ? L.now + dir : (Math.round(L.now * FPS) + dir) / FPS;
        L.onSeek(clamp(t, 0, L.dur));
        break;
      }
      case 'ArrowUp':
      case 'ArrowDown': {
        if (onSlider) return;
        e.preventDefault();
        const t = k === 'ArrowUp' ? [...edits].reverse().find((x) => x < L.now - 1e-3) : edits.find((x) => x > L.now + 1e-3);
        if (t !== undefined) L.onSeek(t);
        break;
      }
      case 'Home':
      case 'End':
        if (onSlider) return;
        e.preventDefault();
        L.onSeek(k === 'Home' ? 0 : L.dur);
        break;
      case 'b': e.preventDefault(); setTool('blade'); break;
      case 'v': e.preventDefault(); setTool('select'); break;
      case 's': e.preventDefault(); setSnap((x) => !x); break;
      case 'z': if (e.shiftKey) { e.preventDefault(); zoomTo(1); } break;
      case '+':
      case '=': e.preventDefault(); zoomStep(1.5); break;
      case '-':
      case '_': e.preventDefault(); zoomStep(1 / 1.5); break;
      case 'Enter':
        if (L.tool !== 'blade' || tgt.closest('button')) return;
        e.preventDefault();
        cutAt(frameRound(L.now));
        break;
      case 'Delete':
      case 'Backspace':
        if (pickedAdd) { e.preventDefault(); removeAdd(pickedAdd); setPickedAdd(null); return; }
        if (!picked) return;
        e.preventDefault();
        lift(picked);
        break;
      case 'Escape':
        if (card) { e.preventDefault(); setCard(null); }
        else if (pickedAdd) { e.preventDefault(); setPickedAdd(null); }
        else if (picked) { e.preventDefault(); setPicked(null); }
        else if (L.tool === 'blade') { e.preventDefault(); setTool('select'); }
        break;
    }
  };

  /* ---- render ---- */
  // The parent re-renders every frame while playing. Only the playhead, the timecode, the played part of the
  // waves and the minimap marker change then; everything below is memoised so a frame reconciles a handful of nodes.
  const zoomValue = zMax > 1.0001 ? Math.log(zz) / Math.log(zMax) : 0;
  const pickedName = picked ? names[picked] : undefined;
  const pickedAddName = pickedAdd ? adds.find((a) => a.id === pickedAdd)?.label : undefined;
  const hint = pickedAddName ? `${pickedAddName}: Delete removes it` : tool === 'blade' ? 'Click a clip to cut it' : pickedName ? `${pickedName}: drag an end to trim` : changed ? 'Sketch only, not rendered' : '';
  const canZoom = zz < zMax - 1e-3;

  const captionStyle = useMemo(() => [...adds].reverse().find((a) => a.lane === 'captions')?.label, [adds]);
  const toolsEl = useMemo(() => (
    <div className="tl-bar-l">
      <div className="tl-seg" role="group" aria-label="Tool">
        <button type="button" aria-pressed={tool === 'select'} aria-label="Select" title="Select and trim clips  V" onClick={() => setTool('select')}>
          <Icon name="cursor" size={15} /><span className="tl-seg-t">Select</span>
        </button>
        <button type="button" aria-pressed={tool === 'blade'} aria-label="Blade" title="Blade: click a clip to cut it  B" onClick={() => setTool('blade')}>
          <Icon name="scissors" size={15} /><span className="tl-seg-t">Blade</span>
        </button>
      </div>
      <span className="tl-div" aria-hidden="true" />
      <button type="button" className="ib sm" aria-label="Undo" title={`Undo  ${UNDO_KEYS}`} disabled={!canUndo} onClick={undo}><Icon name="undo" /></button>
      <button type="button" className="ib sm" aria-label="Redo" title={`Redo  ${REDO_KEYS}`} disabled={!canRedo} onClick={redo}><Icon name="redo" /></button>
      <span className="tl-div" aria-hidden="true" />
      <button type="button" className="tl-tog" aria-pressed={snap} aria-label="Snap" title="Snap to cuts, notes and the playhead  S" onClick={() => setSnap((x) => !x)}>
        <MagnetGlyph /><span className="tl-tog-t">Snap</span>
      </button>
      {hint ? (
        <span className="tl-hint" title={changed ? 'Blade, trim and lift stay on this screen. Leave a note to ask for them in the next version.' : undefined}>{hint}</span>
      ) : null}
      {changed ? <button type="button" className="tl-reset" title="Back to the clips as rendered" onClick={reset}>Reset</button> : null}
    </div>
  ), [tool, canUndo, canRedo, snap, hint, changed, undo, redo, reset]);

  const onZoomSlide = useCallback((v: number) => zoomTo(Math.pow(live.current.zMax, v)), [zoomTo]);
  const zoomEl = useMemo(() => (
    <div className="tl-bar-r">
      <button type="button" className="ib sm tl-zbtn" aria-label="Zoom out" title="Zoom out  −" disabled={atFit} onClick={() => zoomStep(1 / 1.5)}><Icon name="minus" /></button>
      <ZoomSlider value={zoomValue} text={atFit ? 'Whole cut' : `${zz.toFixed(1)} times`} disabled={zMax <= 1.0001} onChange={onZoomSlide} />
      <button type="button" className="ib sm tl-zbtn" aria-label="Zoom in" title="Zoom in  +" disabled={!canZoom} onClick={() => zoomStep(1.5)}><Icon name="plus" /></button>
      <button type="button" className="tl-fit" disabled={atFit} title="Fit the whole cut  ⇧Z" onClick={() => zoomTo(1)}>Fit</button>
    </div>
  ), [zoomValue, atFit, zz, zMax, canZoom, zoomStep, zoomTo, onZoomSlide]);

  const headsEl = useMemo(() => (
    <div className="tl-heads">
      <div className="tl-heads-in" ref={headsRef}>
        <div className="tl-corner">{blank ? null : <span className="mono" title={`Version ${version.n}`}>v{version.n}</span>}</div>
        <div className="tl-head tl-head-notes">
          <Icon name="note" /><span className="tl-head-name">Notes</span>
          {openCount ? <span className="tl-head-n" title={`${openCount} open`}>{openCount}</span> : null}
        </div>
        <div className="tl-head"><Icon name="film" /><span className="tl-head-name">Video</span></div>
        <div className="tl-head" title={captionStyle ? `Text · captions in ${captionStyle}` : undefined}>
          <Icon name="text" /><span className="tl-head-name">{captionStyle ? <>Text <span className="tl-head-style">· {captionStyle}</span></> : 'Text'}</span>
        </div>
        <div className={`tl-head${mute.voice ? ' tl-off' : ''}`}>
          <Icon name="mic" /><span className="tl-head-name">Voice</span>
          <MuteButton on={mute.voice} label="voice" onToggle={() => toggleMute('voice')} />
        </div>
        <div className={`tl-head${mute.music ? ' tl-off' : ''}`}>
          <Icon name="volume" /><span className="tl-head-name">Sound</span>
          <MuteButton on={mute.music} label="sound effects" onToggle={() => toggleMute('music')} />
        </div>
      </div>
    </div>
  ), [version.n, openCount, mute.voice, mute.music, toggleMute, captionStyle]);

  const selId = selected?.id ?? null;
  const addedVoice = useMemo(() => <AddedBlocks adds={adds} lane="voice" pps={pps} picked={pickedAdd} />, [adds, pps, pickedAdd]);
  // the Sound lane holds only what was laid in here (sound effects, dropped audio); no bed is drawn under it
  const hasSound = adds.some((a) => a.lane === 'music');
  const addedSound = useMemo(() => <AddedBlocks adds={adds} lane="music" pps={pps} picked={pickedAdd} />, [adds, pps, pickedAdd]);
  const lanesEl = useMemo(() => (
    <>
      <div className="tl-row tl-ruler" data-lane="ruler">
        <Ruler pps={pps} dur={dur} width={contentW} />
      </div>
      <div className="tl-row tl-notes" data-lane="notes">
        <NotesLane notes={notes} pps={pps} dur={dur} selectedId={selId} people={people} canZoom={canZoom} onEnter={pinEnter} onLeave={pinLeave} onPick={pinPick} onMore={pinMore} />
      </div>
      <div className="tl-row tl-video" data-lane="video">
        <VideoLane clips={clips} names={names} gaps={gaps} joins={joins} pps={pps} dur={dur} film={film} picked={tool === 'select' ? picked : null} />
        <AddedVideo adds={adds} clips={clips} pps={pps} picked={pickedAdd} />
        <div className="tl-blade" ref={bladeRef} aria-hidden="true" />
      </div>
      <div className="tl-row tl-text" data-lane="text">
        <TextLane captions={captions} pps={pps} styled={!!captionStyle} />
        <AddedBlocks adds={adds} lane="text" pps={pps} picked={pickedAdd} />
      </div>
    </>
  ), [pps, dur, contentW, notes, selId, people, canZoom, pinEnter, pinLeave, pinPick, pinMore, clips, names, gaps, joins, film, tool, picked, captions, adds, pickedAdd, captionStyle]);

  const selColEl = useMemo(() => {
    if (!selected) return null;
    const a = clamp(selected.t, 0, dur);
    const b = clamp(selected.tEnd ?? selected.t, a, dur);
    const point = selected.tEnd === undefined || b - a < 0.05;
    return (
      <div
        className={`tl-selcol${point ? ' tl-pt' : ''}${isOpen(selected) ? '' : ' tl-done'}`}
        style={{ left: LANE_PAD + a * pps, width: point ? 2 : Math.max(2, (b - a) * pps) }}
        aria-hidden="true"
      />
    );
  }, [selected, dur, pps]);

  /* ---- drops: media panel tiles and files from the computer land where they're dropped ---- */
  const [dropOn, setDropOn] = useState(false);
  const canTake = (e: RDragEvent<HTMLDivElement>) => e.dataTransfer.types.includes(ASSET_MIME) || e.dataTransfer.types.includes('Files');
  const onDragOver = (e: RDragEvent<HTMLDivElement>) => {
    if (!canTake(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropOn) setDropOn(true);
  };
  const onDragLeave = (e: RDragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOn(false);
  };
  const onDrop = (e: RDragEvent<HTMLDivElement>) => {
    if (!canTake(e)) return;
    e.preventDefault();
    setDropOn(false);
    const view = viewRef.current;
    const x = view ? e.clientX - view.getBoundingClientRect().left + view.scrollLeft : 0;
    const t = clamp((x - LANE_PAD) / pps, 0, dur);
    const items = itemsFromDrop(e.dataTransfer);
    if (!items.length) { toast('That can’t go on the timeline. Try a clip, a picture or a sound.'); return; }
    items.forEach((it, i) => insertRef.current(it, i ? undefined : t));
  };

  const phX = LANE_PAD + now * pps;
  const cardNote = card ? notes.find((n) => n.id === card.id) : undefined;

  return (
    <section className="tl-dock" id="vv-timeline" aria-label="Timeline" onKeyDown={onKey}>
      <div className={`tl-panel${tool === 'blade' ? ' tl-blading' : ''}`}>
        <header className="tl-bar">
          {toolsEl}
          <div className="tl-tc" role="group" aria-label={`Playhead ${fmtTc(now)} of ${fmtTc(dur)}`}>
            <span className="tl-tc-now mono" aria-hidden="true">{fmtTc(now)}</span>
            <span className="tl-tc-dur mono" aria-hidden="true">/ {fmtTc(dur)}</span>
          </div>
          {zoomEl}
        </header>

        <div className="tl-body">
          {headsEl}
          <div
            className="tl-view"
            ref={viewRef}
            tabIndex={0}
            role="group"
            aria-roledescription="timeline"
            aria-label={`Tracks of v${version.n}`}
            aria-describedby={keysId}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onLostPointerCapture={onLost}
            onPointerLeave={onLeave}
            onScroll={onScroll}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            data-drop={dropOn ? '' : undefined}
          >
            <div className="tl-content" ref={contentRef} style={{ width: contentW, '--tl-barw': `${barW.toFixed(2)}px` } as CSSProperties}>
              {lanesEl}
              <div className={`tl-row tl-audio${mute.voice ? ' tl-muted' : ''}`} data-lane="voice">
                {voiceEl}
                <Played x={phX} w={contentW}>{voiceEl}</Played>
                {addedVoice}
              </div>
              <div className={`tl-row tl-audio${mute.music ? ' tl-muted' : ''}`} data-lane="sound">
                {hasSound ? null : <span className="tl-empty">No sound effects yet</span>}
                {addedSound}
              </div>

              {selColEl}
              <div className="tl-guide" ref={guideRef} aria-hidden="true" />
              <div className="tl-ghost" ref={ghostRef} aria-hidden="true"><span className="tl-ghost-l mono" ref={ghostLabelRef} /></div>
              <div className="tl-ph" style={{ transform: `translate3d(${phX.toFixed(2)}px,0,0)` }} aria-hidden="true">
                <span className="tl-ph-head" title="Drag to scrub" />
              </div>
            </div>
          </div>
          <span className="tl-frame" aria-hidden="true" />
        </div>

        <div className="tl-minirow">
          <span aria-hidden="true" />
          <div
            className={`tl-mini${atFit ? ' tl-all' : ''}`}
            ref={miniRef}
            aria-hidden="true"
            title={atFit ? undefined : 'Drag to move through the cut'}
            onPointerDown={onMiniDown}
            onPointerMove={onMiniMove}
            onPointerUp={onMiniUp}
            onPointerCancel={onMiniUp}
            onLostPointerCapture={(e) => { if (e.target === e.currentTarget) onMiniUp(e); }}
          >
            <MiniMarks clips={committed} notes={notes} dur={dur} />
            <span className="tl-mini-ph" style={{ transform: `translate3d(${((now / dur) * miniW).toFixed(1)}px,0,0)` }} />
            <span className="tl-mini-win" ref={winRef} />
          </div>
        </div>

        <span className="vh" id={keysId}>
          Left and right arrows move one frame, with Shift one second. Up and down jump between cuts. V selects, B blades,
          S turns snapping on or off, plus and minus zoom, Shift Z fits the whole cut. In Blade, Enter cuts at the playhead.
          Delete lifts the selected clip. {IS_MAC ? 'Command' : 'Control'} Z undoes.
        </span>
      </div>

      {card && cardNote
        ? createPortal(<NoteCard note={cardNote} person={people(cardNote.authorId)} status={noteStatus(s, cardNote)} x={card.x} y={card.y} />, document.body)
        : null}
    </section>
  );
}

/* =====================================================================================================
   Parts
   ===================================================================================================== */

function MagnetGlyph() {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" style={{ width: 15, height: 15 }}>
      <path d="M5.5 4.5h4.5v7.2a2 2 0 0 0 4 0V4.5h4.5v7.2a6.5 6.5 0 0 1-13 0zM5.5 8.5H10M14 8.5h4.5" />
    </svg>
  );
}

function MuteButton({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" className="tl-mute" aria-pressed={on} aria-label={`Mute ${label}`} title={on ? `Unmute ${label}` : `Mute ${label}`} onClick={onToggle}>
      <Icon name={on ? 'mute' : 'volume'} size={14} />
    </button>
  );
}

/** The played part of a lane: the same waves, a touch brighter, revealed up to the playhead with two transforms. */
function Played({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  return (
    <div className="tl-played" style={{ width: w, transform: `translate3d(${(x - w).toFixed(2)}px,0,0)` }} aria-hidden="true">
      <div className="tl-played-in" style={{ width: w, transform: `translate3d(${(w - x).toFixed(2)}px,0,0)` }}>{children}</div>
    </div>
  );
}

function ZoomSlider({ value, text, disabled, onChange }: { value: number; text: string; disabled: boolean; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const drag = useRef<number | null>(null);
  const want = useRef(0);
  const raf = useRef(0);
  const change = useRef(onChange);
  change.current = onChange;
  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; }, []);

  const at = (x: number) => {
    const r = ref.current?.getBoundingClientRect();
    return r && r.width > 14 ? clamp((x - r.left - 7) / (r.width - 14), 0, 1) : value;
  };
  const push = (v: number) => {
    want.current = v;
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; change.current(want.current); });
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = e.pointerId;
    push(at(e.clientX));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag.current === e.pointerId) push(at(e.clientX)); };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (drag.current !== e.pointerId) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const key = (e: RKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let v: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') v = value + 0.05;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') v = value - 0.05;
    else if (e.key === 'PageUp') v = value + 0.2;
    else if (e.key === 'PageDown') v = value - 0.2;
    else if (e.key === 'Home') v = 0;
    else if (e.key === 'End') v = 1;
    if (v === null) return;
    e.preventDefault();
    onChange(clamp(v, 0, 1));
  };

  return (
    <div
      ref={ref}
      className="tl-zs"
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label="Zoom"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={text}
      aria-disabled={disabled || undefined}
      title="Zoom"
      style={{ '--v': value.toFixed(4) } as CSSProperties}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <span className="tl-zs-track"><span className="tl-zs-fill" /></span>
      <span className="tl-zs-thumb" />
    </div>
  );
}

/* Ticks adapt to zoom: a labelled major every 72px or more, minors at least 7px apart. */
const Ruler = memo(function Ruler({ pps, dur, width }: { pps: number; dur: number; width: number }) {
  const step = RULER_STEPS.find((x) => x * pps >= 72) ?? RULER_STEPS[RULER_STEPS.length - 1];
  const minor = [step / 10, step / 5, step / 4, step / 2].find((m) => m * pps >= 7) ?? step;
  let mi = '';
  let ma = '';
  const labels: number[] = [];
  const n = Math.floor(dur / minor + 1e-6);
  for (let i = 0; i <= n; i++) {
    const t = i * minor;
    const x = (Math.round(LANE_PAD + t * pps) + 0.5).toFixed(1);
    const q = t / step;
    if (Math.abs(q - Math.round(q)) < 1e-6) {
      ma += `M${x} ${RULER_H - 8}V${RULER_H}`;
      labels.push(Math.round(q) * step);
    } else {
      mi += `M${x} ${RULER_H - 4}V${RULER_H}`;
    }
  }
  return (
    <>
      <svg className="tl-ticks" width={width} height={RULER_H} viewBox={`0 0 ${width} ${RULER_H}`} aria-hidden="true">
        <path className="tl-mi" d={mi} />
        <path className="tl-ma" d={ma} />
      </svg>
      {labels.map((t) => (
        <span key={t} className="tl-tick-l mono" style={{ left: LANE_PAD + t * pps }} aria-hidden="true">{step < 1 ? fmtTc(t) : fmtTime(t)}</span>
      ))}
    </>
  );
});

/* Each note is a pin with its author at its moment; a ranged note's avatar sits at the start of a translucent
   capsule that runs to the end of its span. Pins that crowd stack with an offset (the stem under each one still
   marks the exact time); a crowd deeper than MAX_STACK tucks the rest under a "+N" chip that zooms in on it. */
const NotesLane = memo(function NotesLane({ notes, pps, dur, selectedId, people, canZoom, onEnter, onLeave, onPick, onMore }: {
  notes: Note[];
  pps: number;
  dur: number;
  selectedId: string | null;
  people: (id: string) => Person;
  canZoom: boolean;
  onEnter: (n: Note, el: HTMLElement, pointerType?: string) => void;
  onLeave: () => void;
  onPick: (n: Note) => void;
  onMore: (group: Note[]) => void;
}) {
  if (!notes.length) return <span className="tl-empty">No notes on this version</span>;
  const sorted = [...notes].sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  type Pin = { n: Note; x: number; hx: number; depth: number; group: Note[] };
  const pins: Pin[] = [];
  const crowds: { group: Note[]; x: number }[] = [];
  let group: Note[] = [];
  let last = -Infinity;
  let anchor = 0;
  let depth = 0;
  for (const n of sorted) {
    const x = LANE_PAD + clamp(n.t, 0, dur) * pps;
    if (x - last < STACK_PX) depth++;
    else { depth = 0; group = []; anchor = x; }
    group.push(n);
    const hx = depth ? Math.min(last + STACK_PX, anchor + STACK_PX * MAX_STACK) : x;
    last = hx;
    pins.push({ n, x, hx, depth, group });
  }
  for (const p of pins) {
    if (p.depth === MAX_STACK && p.group.length > MAX_STACK + 1) crowds.push({ group: p.group, x: p.hx });
  }
  return (
    <>
      {sorted.filter((n) => n.tEnd !== undefined && n.tEnd > n.t).map((n) => {
        const a = clamp(n.t, 0, dur);
        const b = clamp(n.tEnd ?? n.t, a, dur);
        return (
          <span
            key={`r-${n.id}`}
            className={`tl-range${isOpen(n) ? '' : ' tl-done'}${n.id === selectedId ? ' tl-sel' : ''}`}
            data-note={n.id}
            style={{ left: LANE_PAD + a * pps - PIN_R, width: PIN_R * 2 + Math.max(0, (b - a) * pps - PIN_R) }}
            aria-hidden="true"
          />
        );
      })}
      {pins.map(({ n, x }) => (
        <span key={`t-${n.id}`} className={`tl-ptick${isOpen(n) ? '' : ' tl-done'}`} style={{ left: x }} aria-hidden="true" />
      ))}
      {pins.map(({ n, hx, depth, group: g }) => {
        const p = people(n.authorId);
        const first = n.body.split('\n')[0];
        const on = n.id === selectedId;
        const under = depth >= MAX_STACK && g.length > MAX_STACK + 1;
        return (
          <button
            key={n.id}
            type="button"
            data-id={n.id}
            className={`tl-pin${isOpen(n) ? '' : ' tl-done'}${on ? ' tl-sel' : ''}${under ? ' tl-under' : ''}`}
            style={{ left: hx }}
            aria-label={`${p.name} at ${fmtTime(n.t)}: ${first}`}
            aria-current={on ? 'true' : undefined}
            onPointerEnter={(e) => onEnter(n, e.currentTarget, e.pointerType)}
            onPointerLeave={onLeave}
            onFocus={(e) => { if (focusVisible(e.currentTarget)) onEnter(n, e.currentTarget); }}
            onBlur={onLeave}
            onClick={() => onPick(n)}
          >
            <Avatar person={p} size="xs" title="" />
          </button>
        );
      })}
      {crowds.map(({ group: g, x }) => {
        const more = g.length - MAX_STACK;
        const zoom = canZoom && g.some((n) => Math.abs(n.t - g[0].t) > 1e-3);
        return (
          <button
            key={`m-${g[0].id}`}
            type="button"
            className={`tl-more${zoom ? '' : ' tl-step'}`}
            style={{ left: x }}
            aria-label={`${more} more notes here. ${zoom ? 'Zoom in to see them' : 'Show the next one'}`}
            title={zoom ? 'Zoom in to see them' : 'Show the next one'}
            onClick={() => onMore(g)}
          >
            +{more}
          </button>
        );
      })}
    </>
  );
});

/** The hover card for a pin: who, when, and the first line of what they said. */
function NoteCard({ note, person, status, x, y }: { note: Note; person: Person; status: string; x: number; y: number }) {
  const left = clamp(x, 148, Math.max(148, window.innerWidth - 148));
  const below = y < 132;
  return (
    <div className={`tl-card${below ? ' tl-below' : ''}`} style={{ left, top: below ? y + 34 : y - 8 }} aria-hidden="true">
      <div className="tl-card-h">
        <Avatar person={person} size="xs" title="" />
        <span className="tl-card-n">{person.short}</span>
        <OrgLabel person={person} />
        <span className="tl-card-tc">{fmtTime(note.t)}{note.tEnd !== undefined ? `–${fmtTime(note.tEnd)}` : ''}</span>
      </div>
      <p className="tl-card-b">{note.body.split('\n')[0]}</p>
      <div className="tl-card-s">{status}</div>
    </div>
  );
}

/* The cut: rounded clips with a real filmstrip, joins marked with a diamond, gaps left by a lift or a trim. */
const VideoLane = memo(function VideoLane({ clips, names, gaps, joins, pps, dur, film, picked }: {
  clips: TClip[];
  names: Record<string, string>;
  gaps: Span[];
  joins: number[];
  pps: number;
  dur: number;
  film: Film;
  picked: string | null;
}) {
  return (
    <>
      {gaps.map((g) => {
        const w = (g.end - g.start) * pps - 2;
        if (w < 3) return null;
        return (
          <span key={`g${g.start.toFixed(3)}`} className="tl-gap" style={{ left: LANE_PAD + g.start * pps + 1, width: w }} aria-hidden="true">
            {w > 64 ? `Gap ${fmtLen(g.end - g.start)}` : null}
          </span>
        );
      })}
      {clips.map((c) => (
        <ClipBox key={c.id} c={c} name={names[c.id] ?? 'Clip'} on={c.id === picked} pps={pps} dur={dur} film={film} />
      ))}
      {joins.map((j) => (
        <span key={`j${j}`} className="tl-join" style={{ left: LANE_PAD + j * pps }} aria-hidden="true" />
      ))}
    </>
  );
});

/** One clip. Memoised on its own, so a trim drag or a selection redraws one clip's filmstrip, not the lane's. */
const ClipBox = memo(function ClipBox({ c, name, on, pps, dur, film }: { c: TClip; name: string; on: boolean; pps: number; dur: number; film: Film }) {
  const w = Math.max(2, (c.end - c.start) * pps - 2);
  return (
    <div
      className={`tl-clip${on ? ' tl-on' : ''}`}
      data-clip={c.id}
      style={{ left: LANE_PAD + c.start * pps + 1, width: w }}
      title={`${name} · ${fmtTc(c.start)}–${fmtTc(c.end)}`}
    >
      <FilmTiles c={c} w={w} pps={pps} dur={dur} film={film} />
      {w > 34 ? (
        <span className="tl-clip-name">
          <span className="tl-clip-t">{name}</span>
          {w > 130 || on ? <span className="tl-clip-d">{fmtLen(c.end - c.start)}</span> : null}
        </span>
      ) : null}
      {on ? (
        <>
          <span className="tl-handle tl-l" data-edge="start" />
          <span className="tl-handle tl-r" data-edge="end" />
        </>
      ) : null}
    </div>
  );
});

/** Tiles sit on one grid for the whole lane, so a cut never shifts the frames either side of it. */
function FilmTiles({ c, w, pps, dur, film }: { c: TClip; w: number; pps: number; dur: number; film: Film }) {
  const x0 = c.start * pps + 1; // lane px of the clip box's left edge (0 = 0:00)
  if (film.kind === 'poster') {
    return film.src ? <span className="tl-film tl-fill" style={{ backgroundImage: `url("${film.src}")`, backgroundPosition: `${(-x0).toFixed(1)}px 0` }} /> : null;
  }
  const { fw, frames, src } = film;
  const bg = `url("${src}")`;
  const size = `${(frames * fw).toFixed(1)}px ${CLIP_H}px`;
  const k0 = Math.floor(x0 / fw);
  const k1 = Math.ceil((x0 + w) / fw);
  const out: ReactNode[] = [];
  for (let k = k0; k < k1; k++) {
    const idx = clamp(Math.floor((((k + 0.5) * fw) / pps / dur) * frames), 0, frames - 1);
    out.push(
      <span
        key={k}
        className="tl-film"
        style={{ left: k * fw - x0, width: fw + 0.5, backgroundImage: bg, backgroundSize: size, backgroundPosition: `${(-idx * fw).toFixed(1)}px 0` }}
      />,
    );
  }
  return <>{out}</>;
}

const TextLane = memo(function TextLane({ captions, pps, styled }: { captions: Caption[]; pps: number; styled: boolean }) {
  if (!captions.length) return <span className="tl-empty">No captions in this cut</span>;
  return (
    <>
      {captions.map((c) => {
        const w = Math.max(4, (c.end - c.start) * pps - 2);
        return (
          <span key={c.start} className={`tl-cap${styled ? ' tl-styled' : ''}`} style={{ left: LANE_PAD + c.start * pps + 1, width: w }} title={`${fmtTime(c.start)} · ${c.text}`}>
            {w > 18 ? <span>{c.text}</span> : null}
          </span>
        );
      })}
    </>
  );
});

const Waves = memo(function Waves({ spans, paths, pps, label, kind }: { spans: Span[]; paths: string[]; pps: number; label: string; kind: 'voice' }) {
  if (!spans.length) return <span className="tl-empty">No voice in this cut</span>;
  return (
    <>
      {spans.map((sp, i) => {
        const w = Math.max(2, (sp.end - sp.start) * pps - 2);
        return (
          <div
            key={`${sp.start.toFixed(3)}`}
            className={`tl-aclip tl-${kind}-c`}
            style={{ left: LANE_PAD + sp.start * pps + 1, width: w }}
            title={`${label} · ${fmtTc(sp.start)}–${fmtTc(sp.end)}`}
          >
            <svg viewBox={`0 0 ${(sp.end - sp.start).toFixed(3)} 100`} preserveAspectRatio="none" aria-hidden="true">
              <path d={paths[i]} />
            </svg>
            {i === 0 && w > 60 ? <span className="tl-aclip-n">{label}</span> : null}
          </div>
        );
      })}
    </>
  );
});

const MiniMarks = memo(function MiniMarks({ clips, notes, dur }: { clips: TClip[]; notes: Note[]; dur: number }) {
  return (
    <>
      {clips.map((c) => (
        <span key={c.id} className="tl-mini-clip" style={{ left: `${(c.start / dur) * 100}%`, width: `max(1px, calc(${((c.end - c.start) / dur) * 100}% - 1px))` }} />
      ))}
      {notes.map((n) => (
        <span key={n.id} className={`tl-mini-note${isOpen(n) ? '' : ' tl-done'}`} style={{ left: `${clamp(n.t / dur, 0, 1) * 100}%` }} />
      ))}
    </>
  );
});

/* ---------- what the media panel added ---------- */

/** Clips laid over the cut, transitions on its joins, and effect badges on the clip under their moment. */
const AddedVideo = memo(function AddedVideo({ adds, clips, pps, picked }: { adds: Add[]; clips: TClip[]; pps: number; picked: string | null }) {
  const vids = adds.filter((a) => a.lane === 'video');
  const trans = adds.filter((a) => a.lane === 'transition');
  const fx = adds.filter((a) => a.lane === 'effect');
  if (!vids.length && !trans.length && !fx.length) return null;
  // effects group on their clip; the badge sits at the clip's top right and names the newest
  const byHost = new Map<string, { x: number; list: Add[] }>();
  for (const a of fx) {
    const host = clips.find((c) => a.start >= c.start - 1e-4 && a.start < c.end - 1e-4);
    const k = host ? host.id : `t${a.start.toFixed(3)}`;
    const x = host ? LANE_PAD + host.end * pps - 4 : LANE_PAD + a.start * pps;
    const g = byHost.get(k) ?? { x, list: [] };
    g.list.push(a);
    byHost.set(k, g);
  }
  return (
    <>
      {vids.map((a) => {
        const w = Math.max(4, (a.end - a.start) * pps - 2);
        return (
          <div
            key={a.id}
            className={`tl-clip tl-xclip${a.id === picked ? ' tl-on' : ''}`}
            data-add={a.id}
            style={{ left: LANE_PAD + a.start * pps + 1, width: w }}
            title={`${a.label} · ${fmtTc(a.start)}–${fmtTc(a.end)} · added`}
          >
            {a.poster ? <span className="tl-film tl-fill" style={{ backgroundImage: `url("${a.poster}")` }} /> : null}
            {w > 30 ? (
              <span className="tl-clip-name"><Icon name="plus" size={10} /><span className="tl-clip-t">{a.label}</span></span>
            ) : null}
          </div>
        );
      })}
      {trans.map((a) => (
        <span
          key={a.id}
          className={`tl-xtr${a.id === picked ? ' tl-on' : ''}`}
          data-add={a.id}
          style={{ left: LANE_PAD + a.start * pps }}
          title={`${a.label} · at ${fmtTc(a.start)}`}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3.5 8 8l-5 4.5zM13 3.5 8 8l5 4.5z" /></svg>
        </span>
      ))}
      {[...byHost.entries()].map(([k, g]) => {
        const last = g.list[g.list.length - 1];
        const on = g.list.some((a) => a.id === picked);
        return (
          <span
            key={k}
            className={`tl-xfx${on ? ' tl-on' : ''}`}
            data-add={on ? picked ?? last.id : last.id}
            style={{ left: g.x }}
            title={g.list.map((a) => a.label).join(', ')}
          >
            <Icon name="wand" size={11} />
            <span className="tl-xfx-t">{last.label}</span>
            {g.list.length > 1 ? <span className="tl-xfx-n">+{g.list.length - 1}</span> : null}
          </span>
        );
      })}
    </>
  );
});

/** Text blocks on the Text lane; voice and sound clips (with their own waveform) on theirs. */
const AddedBlocks = memo(function AddedBlocks({ adds, lane, pps, picked }: { adds: Add[]; lane: 'text' | 'voice' | 'music'; pps: number; picked: string | null }) {
  const list = adds.filter((a) => a.lane === lane);
  if (!list.length) return null;
  if (lane === 'text') {
    return (
      <>
        {list.map((a) => {
          const w = Math.max(6, (a.end - a.start) * pps - 2);
          return (
            <span key={a.id} className={`tl-cap tl-xtext${a.id === picked ? ' tl-on' : ''}`} data-add={a.id} style={{ left: LANE_PAD + a.start * pps + 1, width: w }} title={`${a.label} · ${fmtTc(a.start)}–${fmtTc(a.end)} · added`}>
              {w > 22 ? <span>{a.label}</span> : null}
            </span>
          );
        })}
      </>
    );
  }
  return (
    <>
      {list.map((a) => <AddedAudio key={a.id} a={a} lane={lane} pps={pps} on={a.id === picked} />)}
    </>
  );
});

function AddedAudio({ a, lane, pps, on }: { a: Add; lane: 'voice' | 'music'; pps: number; on: boolean }) {
  const len = Math.max(0.2, a.end - a.start);
  const w = Math.max(4, len * pps - 2);
  const rate = BAR_RATES.filter((r) => pps / r >= 3.4).pop() ?? BAR_RATES[0];
  const path = useMemo(() => {
    const samples = waveSamples(lane === 'voice' ? 'voice' : 'sound', len, hash(a.id + a.label));
    return wavePath(samples, { start: 0, end: len }, rate);
  }, [lane, len, a.id, a.label, rate]);
  return (
    <div
      className={`tl-aclip tl-${lane === 'voice' ? 'voice' : 'sound'}-c tl-xaud${on ? ' tl-on' : ''}`}
      data-add={a.id}
      style={{ left: LANE_PAD + a.start * pps + 1, width: w }}
      title={`${a.label} · ${fmtTc(a.start)}–${fmtTc(a.end)} · added`}
    >
      <svg viewBox={`0 0 ${len.toFixed(3)} 100`} preserveAspectRatio="none" aria-hidden="true"><path d={path} /></svg>
      {w > 48 ? <span className="tl-aclip-n">{a.label}</span> : null}
    </div>
  );
}
