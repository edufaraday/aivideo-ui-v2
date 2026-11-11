/* Where everything sits on a library canvas. Pure functions: a library and its items in, rectangles out.
   Sections are frames the studio places and sizes (the canvas's own frames, the same look as a project canvas's);
   inside a frame every item is the same square tile with its caption under it, so a section is always one even
   grid, whatever the kind. A frame grows to fit what it holds, into the free space under it; a frame below steps
   down only when the growth would come closer to it than a tight gap, so adding one item rarely moves anything. */
import type { Library, LibraryItem, LibraryKind, LibrarySection } from '@/data/types';
import { KIND_LABEL } from '@/data/store';

export type Rect = { x: number; y: number; w: number; h: number };
export type SectionKind = LibrarySection['kind'];

/** section chrome, in world units: 20 padding, a 36 header row, 16 to the grid (the project canvas's frame) */
export const HEAD = 72;
export const PAD = 20;
export const GAP = 16;
/** the name and one quiet line under a square tile */
export const CAPTION = 48;
/** the narrowest a square tile gets before the grid drops a column */
export const TILE_MIN = 150;
export const SEC_MIN_W = 360;
export const SEC_MIN_H = 220;
export const SEC_GAP = 80;
export const SNAP = 8;
const EMPTY_H = 120;

/** the title block sits above the board at the world origin, like a project canvas's */
export const TITLE: Rect = { x: 0, y: -236, w: 980, h: 176 };

/** the size a new section starts at */
export function defaultSize(kind: SectionKind): { w: number; h: number } {
  if (kind === 'custom') return { w: 1000, h: 440 };
  return { w: 760, h: 420 };
}

/** what a section is called when nobody named it */
export const defaultTitle = (kind: SectionKind) => (kind === 'custom' ? 'New section' : KIND_LABEL[kind].many);

export type SecLayout = Rect & {
  id: string;
  kind: SectionKind;
  title: string;
  /** where the studio put it (rendered y may be lower when a frame above grew) */
  stored: Rect;
  empty: boolean;
  /** the side of one square tile */
  tile: number;
};
/** an item's place: `x, y` relative to its section, `wx, wy` in the world */
export type Placed = Rect & { secId: string; kind: LibraryKind; wx: number; wy: number };
export type Layout = { sections: SecLayout[]; byId: Map<string, SecLayout>; items: Map<string, Placed>; bounds: Rect };

export type LayoutOpts = {
  /** a section being resized right now */
  resize?: { id: string; w: number; h: number } | null;
};

/** columns and tile side for an inner width: as many square tiles as fit at TILE_MIN, sharing the row evenly */
export function grid(inner: number): { cols: number; side: number } {
  const cols = Math.max(1, Math.floor((inner + GAP) / (TILE_MIN + GAP)));
  return { cols, side: (inner - GAP * (cols - 1)) / cols };
}

export function layoutLibrary(lib: Library, items: LibraryItem[], opts: LayoutOpts = {}): Layout {
  const bySec = new Map<string, LibraryItem[]>(lib.sections.map((s) => [s.id, []]));
  items.forEach((i) => { if (i.libraryId === lib.id && i.sectionId) bySec.get(i.sectionId)?.push(i); });

  const placedLocal = new Map<string, Placed>();
  const secs: SecLayout[] = lib.sections.map((sec) => {
    const rz = opts.resize?.id === sec.id ? opts.resize : null;
    const w = Math.max(SEC_MIN_W, rz?.w ?? sec.w);
    const storedH = Math.max(SEC_MIN_H, rz?.h ?? sec.h);
    const inner = w - PAD * 2;
    const list = bySec.get(sec.id) ?? [];
    const top = HEAD;
    const { cols, side } = grid(inner);
    const th = side + CAPTION;
    list.forEach((it, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      placedLocal.set(it.id, { secId: sec.id, kind: it.kind, x: PAD + c * (side + GAP), y: top + r * (th + GAP), w: side, h: th, wx: 0, wy: 0 });
    });
    const rows = Math.ceil(list.length / cols);
    const gridH = rows ? rows * th + (rows - 1) * GAP : 0;
    const body = list.length ? gridH : EMPTY_H;
    const need = HEAD + body + PAD;
    return {
      id: sec.id, kind: sec.kind, title: sec.title, x: sec.x, y: sec.y, w, h: Math.max(storedH, need),
      stored: { x: sec.x, y: sec.y, w, h: storedH }, empty: !list.length, tile: side,
    };
  });

  /* a frame that grew eats into the free space below it first; it pushes a frame that was below it only when
     it would come closer than a tight gap (or the gap there already was, if that was tighter) */
  const order = [...secs].sort((a, b) => a.stored.y - b.stored.y || a.stored.x - b.stored.x);
  order.forEach((s, i) => {
    for (let j = 0; j < i; j++) {
      const a = order[j];
      const wasBelow = s.stored.y >= a.stored.y + a.stored.h;
      const across = s.x < a.x + a.w && a.x < s.x + s.w;
      if (!wasBelow || !across) continue;
      const gap = Math.max(8, Math.min(24, s.stored.y - (a.stored.y + a.stored.h)));
      const need = a.y + a.h + gap;
      if (s.y < need) s.y = need;
    }
  });

  const byId = new Map(secs.map((s) => [s.id, s]));
  placedLocal.forEach((p) => { const s = byId.get(p.secId); if (s) { p.wx = s.x + p.x; p.wy = s.y + p.y; } });
  const bounds = union([TITLE, ...secs]) ?? TITLE;
  return { sections: secs, byId, items: placedLocal, bounds };
}

/* ---------- finding room for a new section ---------- */

const hits = (a: Rect, b: Rect, m: number) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
export const snap = (v: number, s = SNAP) => Math.round(v / s) * s;

/** The free spot nearest `near` (a world point) where a w × h frame fits without touching anything. The board
    starts under the title block, so a new frame never goes above it. */
export function freeSpot(occupied: Rect[], w: number, h: number, near: { x: number; y: number }): { x: number; y: number } {
  const x0 = snap(near.x - w / 2, 40), y0 = snap(near.y - h / 2, 40);
  const free = (x: number, y: number) => y >= 0 && !occupied.some((r) => hits({ x, y, w, h }, r, 40));
  if (free(x0, y0)) return { x: x0, y: y0 };
  const step = 80, R = 30;
  const cand: { x: number; y: number; d: number }[] = [];
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) cand.push({ x: x0 + i * step, y: Math.max(0, y0) + j * step, d: i * i + j * j * 1.4 + (i < 0 ? 0.5 : 0) + (j < 0 ? 0.5 : 0) });
  cand.sort((a, b) => a.d - b.d);
  for (const c of cand) if (free(c.x, c.y)) return { x: c.x, y: c.y };
  return belowAll(occupied);
}

/** below everything, at the left edge (used where there is no camera, e.g. on a phone) */
export function belowAll(occupied: Rect[]): { x: number; y: number } {
  const b = union(occupied);
  return b ? { x: snap(Math.min(0, b.x), 40), y: snap(b.y + b.h + SEC_GAP, 40) } : { x: 0, y: 0 };
}

/** the stored rectangles of a library's sections plus its title (no rendering needed) */
export const storedRects = (lib: Library): Rect[] => [TITLE, ...lib.sections.map((s) => ({ x: s.x, y: s.y, w: s.w, h: s.h }))];

/* ---------- small geometry ---------- */

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function union(rects: (Rect | null | undefined)[]): Rect | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  rects.forEach((r) => {
    if (!r) return;
    x0 = Math.min(x0, r.x); y0 = Math.min(y0, r.y); x1 = Math.max(x1, r.x + r.w); y1 = Math.max(y1, r.y + r.h);
  });
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
