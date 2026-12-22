/* The board document: what people draw and drop on a canvas themselves (shapes, frames, text, sticky notes,
   images, comments and stamps). It belongs to one canvas (a storageKey), lives in this browser, and every change
   can be undone. The host's own content (directions, library sections) is never stored here. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '@/ui/toast';

/* ---------- geometry ---------- */

export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };
/** screen = world * z + (x, y), relative to the viewport's top-left corner */
export type Cam = { x: number; y: number; z: number };
export type Insets = { t: number; r: number; b: number; l: number };

export const Z_MIN = 0.1;
export const Z_MAX = 2;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function union(rs: (Rect | null | undefined)[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  rs.forEach((r) => {
    if (!r) return;
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  });
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export const grow = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + d * 2, h: r.h + d * 2 });

export const intersects = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

/** the camera that shows r whole inside the viewport, minus the room the floating chrome takes */
export function fitCam(r: Rect, vw: number, vh: number, ins: Insets, zMax = 1, zMin = Z_MIN): Cam {
  const aw = Math.max(120, vw - ins.l - ins.r), ah = Math.max(120, vh - ins.t - ins.b);
  const bw = Math.max(1, r.w), bh = Math.max(1, r.h);
  const z = clamp(Math.min(aw / bw, ah / bh, zMax), Math.max(Z_MIN, zMin), Z_MAX);
  return { z, x: ins.l + (aw - bw * z) / 2 - r.x * z, y: ins.t + (ah - bh * z) / 2 - r.y * z };
}

/* ---------- objects ---------- */

export type ShapeKind = 'rect' | 'ellipse' | 'triangle';
export type LineKind = 'arrow' | 'line';
export type StampKind = 'like' | 'love' | 'approved' | 'question' | 'star' | 'plusone';
/** a quiet palette: greys, ink and the notes yellow (the product keeps colour for meaning) */
export type ColorKey = 'none' | 'grey' | 'stone' | 'ink' | 'yellow';

type Base = {
  id: string;
  x: number;
  y: number;
  hidden?: boolean;
  locked?: boolean;
  /** who made it (a person id) and when */
  by?: string;
  at?: string;
};
export type ShapeObj = Base & { kind: ShapeKind; w: number; h: number; color?: ColorKey };
/** x, y is where the line starts; x2, y2 where it ends (the arrowhead) */
export type LineObj = Base & { kind: LineKind; x2: number; y2: number; color?: ColorKey };
export type FrameObj = Base & { kind: 'frame'; w: number; h: number; title: string; color?: ColorKey };
export type TextObj = Base & { kind: 'text'; w: number; text: string; color?: ColorKey };
export type StickyObj = Base & { kind: 'sticky'; w: number; text: string; color?: ColorKey };
/** images keep their proportions: ratio is height / width, once known */
/** `video`: the picture is the still of a clip, which can play where it lies */
export type ImageObj = Base & { kind: 'image'; w: number; src: string; name: string; ratio?: number; video?: string };
export type CommentMsg = { id: string; by: string; text: string; at: string };
/** a pin at x, y; its thread is the conversation */
export type CommentObj = Base & { kind: 'comment'; by: string; thread: CommentMsg[]; resolved?: boolean };
export type StampObj = Base & { kind: 'stamp'; stamp: StampKind; by: string };

export type BoardObject = ShapeObj | LineObj | FrameObj | TextObj | StickyObj | ImageObj | CommentObj | StampObj;
export type ObjKind = BoardObject['kind'];

export const isShape = (o: BoardObject): o is ShapeObj => o.kind === 'rect' || o.kind === 'ellipse' || o.kind === 'triangle';
export const isLine = (o: BoardObject): o is LineObj => o.kind === 'arrow' || o.kind === 'line';
/** comments and stamps are reactions: they sit on top of everything and anyone who can see the board can add them */
export const isMark = (o: BoardObject): o is CommentObj | StampObj => o.kind === 'comment' || o.kind === 'stamp';

export const KIND_NAME: Record<ObjKind, string> = {
  rect: 'Rectangle', ellipse: 'Ellipse', triangle: 'Triangle', arrow: 'Arrow', line: 'Line', frame: 'Frame',
  text: 'Text', sticky: 'Sticky note', image: 'Image', comment: 'Comment', stamp: 'Stamp',
};

export const SHAPES: { kind: ShapeKind | LineKind; label: string; key?: string }[] = [
  { kind: 'rect', label: 'Rectangle', key: 'R' },
  { kind: 'ellipse', label: 'Ellipse', key: 'O' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'arrow', label: 'Arrow' },
  { kind: 'line', label: 'Line' },
];

export const STAMPS: { kind: StampKind; label: string }[] = [
  { kind: 'like', label: 'Like' },
  { kind: 'love', label: 'Love' },
  { kind: 'approved', label: 'Approved' },
  { kind: 'question', label: 'Question' },
  { kind: 'star', label: 'Star' },
  { kind: 'plusone', label: '+1' },
];
export const stampLabel = (k: StampKind) => STAMPS.find((s) => s.kind === k)?.label ?? 'Stamp';

export const COLORS: { key: ColorKey; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'grey', label: 'Light grey' },
  { key: 'stone', label: 'Grey' },
  { key: 'ink', label: 'Ink' },
  { key: 'yellow', label: 'Yellow' },
];
export const hasColor = (o: BoardObject) => !isMark(o) && o.kind !== 'image';

/** sizes things get when they are added with a click instead of drawn */
export const DEFAULT_SIZE: Record<'shape' | 'frame' | 'text' | 'sticky' | 'image' | 'line', number[]> = {
  shape: [200, 200], frame: [640, 400], text: [420, 40], sticky: [240, 168], image: [320, 240], line: [200, 0],
};

export const uid = () => `ck_${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 7)}`;

/** one line that names an object, for the Layers panel and screen readers */
export function objLabel(o: BoardObject, name: (personId: string) => string): string {
  const first = (t: string) => t.trim().split('\n')[0].slice(0, 48);
  switch (o.kind) {
    case 'frame': return o.title.trim() || 'Frame';
    case 'text': return first(o.text) || 'Text';
    case 'sticky': return first(o.text) || 'Sticky note';
    case 'image': return o.name || 'Image';
    case 'comment': return `${name(o.by)}: ${first(o.thread[0]?.text ?? '') || 'Comment'}`;
    case 'stamp': return `${stampLabel(o.stamp)} · ${name(o.by)}`;
    default: return KIND_NAME[o.kind];
  }
}

/** the box an object takes, from its data alone (text and sticky heights are estimates; the stage measures the DOM
    when it can) */
export function roughRect(o: BoardObject): Rect {
  switch (o.kind) {
    case 'arrow': case 'line': {
      const x = Math.min(o.x, o.x2), y = Math.min(o.y, o.y2);
      return { x, y, w: Math.max(1, Math.abs(o.x2 - o.x)), h: Math.max(1, Math.abs(o.y2 - o.y)) };
    }
    case 'text': return { x: o.x, y: o.y, w: o.w, h: 40 };
    case 'sticky': return { x: o.x, y: o.y, w: o.w, h: 168 };
    case 'image': return { x: o.x, y: o.y, w: o.w, h: o.w * (o.ratio ?? 0.75) };
    case 'comment': return { x: o.x, y: o.y - 32, w: 32, h: 32 };
    case 'stamp': return { x: o.x - 24, y: o.y - 24, w: 48, h: 48 };
    default: return { x: o.x, y: o.y, w: o.w, h: o.h };
  }
}

/** move an object by dx, dy (lines move both ends) */
export function shifted(o: BoardObject, dx: number, dy: number): BoardObject {
  if (isLine(o)) return { ...o, x: o.x + dx, y: o.y + dy, x2: o.x2 + dx, y2: o.y2 + dy };
  return { ...o, x: o.x + dx, y: o.y + dy };
}

/* ---------- storage ---------- */

const BOARD_KEY = (k: string) => `aivideo.ck.board.${k}`;
export const CAM_KEY = (k: string) => `aivideo.ck.camera.${k}`;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, d = ''): string => (typeof v === 'string' ? v : d);
const COLOR_KEYS = new Set(COLORS.map((c) => c.key));
const STAMP_KEYS = new Set(STAMPS.map((s) => s.kind));
const color = (v: unknown): ColorKey | undefined => (typeof v === 'string' && COLOR_KEYS.has(v as ColorKey) ? (v as ColorKey) : undefined);

/** check one stored object; anything malformed is dropped rather than breaking the board */
function clean(raw: unknown): BoardObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !num(o.x) || !num(o.y)) return null;
  const base = {
    id: o.id, x: o.x, y: o.y,
    ...(o.hidden ? { hidden: true } : {}), ...(o.locked ? { locked: true } : {}),
    ...(typeof o.by === 'string' ? { by: o.by } : {}), ...(typeof o.at === 'string' ? { at: o.at } : {}),
  };
  const w = num(o.w) && o.w > 4 ? o.w : undefined, h = num(o.h) && o.h > 4 ? o.h : undefined;
  switch (o.kind) {
    case 'rect': case 'ellipse': case 'triangle':
      return { ...base, kind: o.kind, w: w ?? 200, h: h ?? 200, color: color(o.color) };
    case 'arrow': case 'line':
      return num(o.x2) && num(o.y2) ? { ...base, kind: o.kind, x2: o.x2, y2: o.y2, color: color(o.color) } : null;
    case 'frame':
      return { ...base, kind: 'frame', w: w ?? 640, h: h ?? 400, title: str(o.title, 'Frame'), color: color(o.color) };
    case 'text':
      return { ...base, kind: 'text', w: w ?? 420, text: str(o.text), color: color(o.color) };
    case 'sticky':
      return { ...base, kind: 'sticky', w: w ?? 240, text: str(o.text), color: color(o.color) };
    case 'image': {
      const src = str(o.src);
      // object URLs die with the page that made them
      if (!src || src.startsWith('blob:')) return null;
      const video = str(o.video);
      return { ...base, kind: 'image', w: w ?? 320, src, name: str(o.name, 'Image'), ...(num(o.ratio) && o.ratio > 0 ? { ratio: o.ratio } : {}), ...(video && !video.startsWith('blob:') ? { video } : {}) };
    }
    case 'comment': {
      const thread = (Array.isArray(o.thread) ? o.thread : [])
        .filter((m): m is CommentMsg => !!m && typeof m === 'object' && typeof (m as CommentMsg).text === 'string' && typeof (m as CommentMsg).by === 'string')
        .map((m) => ({ id: str(m.id, uid()), by: m.by, text: m.text, at: str(m.at, new Date().toISOString()) }));
      if (!thread.length) return null;
      return { ...base, kind: 'comment', by: str(o.by, thread[0].by), thread, ...(o.resolved ? { resolved: true } : {}) };
    }
    case 'stamp':
      return STAMP_KEYS.has(o.stamp as StampKind) ? { ...base, kind: 'stamp', stamp: o.stamp as StampKind, by: str(o.by, 'guest') } : null;
    default:
      return null;
  }
}

/** The stored board, or null when this canvas has never stored one (a host may then seed it, once). */
export function readBoard(key: string): BoardObject[] | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(BOARD_KEY(key)); } catch { return null; }
  if (raw === null) return null;
  try {
    const d = JSON.parse(raw) as { objects?: unknown };
    return (Array.isArray(d?.objects) ? d.objects : []).map(clean).filter((o): o is BoardObject => !!o);
  } catch {
    return [];
  }
}

export function writeBoard(key: string, objects: BoardObject[]): boolean {
  try {
    const keep = objects.filter((o) => o.kind !== 'image' || !o.src.startsWith('blob:'));
    localStorage.setItem(BOARD_KEY(key), JSON.stringify({ v: 1, objects: keep }));
    return true;
  } catch {
    return false;
  }
}

export function readCam(key: string): Cam | null {
  try {
    const raw = localStorage.getItem(CAM_KEY(key));
    if (!raw) return null;
    const c = JSON.parse(raw) as Cam;
    return num(c.x) && num(c.y) && num(c.z) && c.z >= Z_MIN && c.z <= Z_MAX ? c : null;
  } catch { return null; }
}
export function writeCam(key: string, c: Cam) {
  try { localStorage.setItem(CAM_KEY(key), JSON.stringify({ x: Math.round(c.x), y: Math.round(c.y), z: +c.z.toFixed(3) })); } catch { /* storage blocked */ }
}

/* ---------- the board, with undo ---------- */

export type Board = {
  objects: BoardObject[];
  /** latest objects, for handlers that live outside render */
  live: { readonly current: BoardObject[] };
  /** change the board. 'push' records an undo step; 'live' doesn't (use it inside begin/end) */
  update: (fn: (cur: BoardObject[]) => BoardObject[], mode?: 'push' | 'live') => void;
  /** open a transaction (typing, resizing): many live updates become one undo step at end() */
  begin: () => void;
  end: () => void;
  /** close the transaction and put the board back as it was when it opened (no undo step) */
  discard: () => void;
  undo: () => boolean;
  redo: () => boolean;
};

const warned = new Set<string>();

export function useBoard(key: string, seed?: () => BoardObject[]): Board {
  const [objects, setObjects] = useState<BoardObject[]>(() => {
    const stored = readBoard(key);
    if (stored) return stored;
    const seeded = seed?.() ?? [];
    // converted once: from now on the board is the source
    if (seeded.length) writeBoard(key, seeded);
    return seeded;
  });
  const live = useRef(objects);
  const past = useRef<BoardObject[][]>([]);
  const future = useRef<BoardObject[][]>([]);
  const base = useRef<BoardObject[] | null>(null);

  const set = useCallback((next: BoardObject[]) => { live.current = next; setObjects(next); }, []);

  const update = useCallback((fn: (cur: BoardObject[]) => BoardObject[], mode: 'push' | 'live' = 'push') => {
    const next = fn(live.current);
    if (next === live.current) return;
    if (mode === 'push' && !base.current) {
      past.current.push(live.current);
      if (past.current.length > 100) past.current.shift();
      future.current = [];
    }
    set(next);
  }, [set]);

  const begin = useCallback(() => { if (!base.current) base.current = live.current; }, []);
  const end = useCallback(() => {
    const b = base.current;
    base.current = null;
    if (b && b !== live.current) {
      past.current.push(b);
      if (past.current.length > 100) past.current.shift();
      future.current = [];
    }
  }, []);
  const discard = useCallback(() => {
    const b = base.current;
    base.current = null;
    if (b && b !== live.current) set(b);
  }, [set]);
  const undo = useCallback(() => {
    end();
    const prev = past.current.pop();
    if (!prev) return false;
    future.current.push(live.current);
    set(prev);
    return true;
  }, [end, set]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return false;
    past.current.push(live.current);
    set(next);
    return true;
  }, [set]);

  // keep it in this browser: shortly after a change, when the page hides, and when the canvas closes
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (!writeBoard(key, objects) && !warned.has(key)) {
        warned.add(key);
        toast('This board is too big to keep in this browser. Remove a large image to keep your changes.');
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [key, objects]);
  useEffect(() => {
    const flush = () => { writeBoard(key, live.current); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [key]);

  return { objects, live, update, begin, end, discard, undo, redo };
}

/* ---------- files ---------- */

const MAX_DATA_URL = 4 * 1024 * 1024;

/** An image file as something the board can keep: a data URL up to 4 MB (it survives a reload), or an object URL
    for anything bigger (it lasts until the page closes). Resolves with its natural proportions. */
export function readImage(file: File): Promise<{ src: string; ratio: number; temp: boolean } | null> {
  return new Promise((resolve) => {
    const measure = (src: string, temp: boolean) => {
      const img = new Image();
      img.onload = () => resolve({ src, temp, ratio: img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.75 });
      img.onerror = () => { if (temp) URL.revokeObjectURL(src); resolve(null); };
      img.src = src;
    };
    if (file.size > MAX_DATA_URL) { measure(URL.createObjectURL(file), true); return; }
    const fr = new FileReader();
    fr.onload = () => (typeof fr.result === 'string' ? measure(fr.result, false) : resolve(null));
    fr.onerror = () => resolve(null);
    fr.readAsDataURL(file);
  });
}

/** proportions of an image at a URL (for things dropped from elsewhere in the app) */
export function measureImage(src: string): Promise<number | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth ? img.naturalHeight / img.naturalWidth : undefined);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}
