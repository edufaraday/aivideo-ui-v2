/* Takes land on the board.

   The Playground is gone. What the prompt box (or AVA) makes while a project's board is open lands on that board
   as well as in the media panel. Each take gets a place the moment it is asked for (a row in the free part of the
   board that is on screen), holds it as a quiet tile while it is being made, and becomes an ordinary board picture
   when it is ready: movable, deletable, like anything dropped by hand. The places are kept for the session, so
   leaving the Canvas and coming back does not lose a take that was on its way. Sound has no place on a board. */
import { useSyncExternalStore } from 'react';
import type { Aspect, Generation } from '@/data/types';
import { grow, intersects, type Rect } from '@/canvaskit';
import { GUTTER, across } from './boardPort';

/** where a take that is being made will land (id: the generation's) */
export type Spot = Rect & { id: string };

const spots = new Map<string, Spot[]>();
const subs = new Set<() => void>();
const NONE: Spot[] = [];
const tell = () => subs.forEach((f) => f());

export const spotsOf = (projectId: string): Spot[] => spots.get(projectId) ?? NONE;

export function useSpots(projectId: string): Spot[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => spotsOf(projectId), () => NONE);
}

export function reserve(projectId: string, list: Spot[]) {
  if (!list.length) return;
  spots.set(projectId, [...spotsOf(projectId), ...list]);
  tell();
}

export function release(projectId: string, ids: string[]) {
  const cur = spotsOf(projectId);
  const next = cur.filter((x) => !ids.includes(x.id));
  if (next.length === cur.length) return;
  if (next.length) spots.set(projectId, next); else spots.delete(projectId);
  tell();
}

/** height over width */
const RATIO: Record<Aspect, number> = { '9:16': 16 / 9, '16:9': 9 / 16, '1:1': 1, '4:5': 5 / 4, '4:3': 3 / 4, '3:4': 4 / 3, '21:9': 9 / 21 };

/** How big a take is on the board, in world units. Takes sit on the board's own measure (boardPort): tall ones come
    four across a half, wide ones two, the rest three, so a row of them is as wide as a frame and lines up with it. */
export function takeSize(g: Pick<Generation, 'kind' | 'aspect'>): { w: number; h: number } {
  const r = g.kind === 'image' ? 1 : RATIO[g.aspect] ?? 16 / 9;
  const w = r > 1.5 ? across(4) : r < 0.7 ? across(2) : across(3);
  return { w, h: Math.round(w * r) };
}

const GAP = GUTTER;
/** room under a picture for its name */
export const CAPTION = 28;

/** where the last row of takes was put on a project's board this session: the next one goes under it */
const lastRow = new Map<string, Rect>();
export const lastRowOf = (projectId: string): Rect | undefined => lastRow.get(projectId);
export const setLastRow = (projectId: string, r: Rect) => { lastRow.set(projectId, r); };

/** A row of tiles, clear of everything in `taken`.
    - `beside`: the picture the takes follow (it was selected, or it is their reference). They go to its right, on
      its line, so a picture and its variations read as one family; when that is taken, under it.
    - `under`: the row before this one. The new row goes right below it, on its left edge: each prompt adds a row,
      like a contact sheet.
    - neither: the middle of `free` (the part of the board that is on screen, in world units).
    When its place is taken the row moves down until there is room, past the screen if it must (the caller brings
    the camera). */
export function findRow(sizes: { w: number; h: number }[], free: Rect, taken: Rect[], near?: { beside?: Rect | null; under?: Rect | null }): Rect[] {
  const w = sizes.reduce((a, x) => a + x.w, 0) + GAP * (sizes.length - 1);
  const h = Math.max(...sizes.map((x) => x.h)) + CAPTION;
  const clear = (x: number, y: number) => {
    const r = grow({ x, y, w, h }, GAP - 1);
    return !taken.some((t) => intersects(r, t));
  };
  const row = (x: number, y: number) => {
    let at = x;
    return sizes.map((sz) => {
      const r = { x: at, y, w: sz.w, h: sz.h };
      at += sz.w + GAP;
      return r;
    });
  };
  const beside = near?.beside;
  if (beside) {
    // to its right, on its line: past whatever already sits there, but not far from it
    let x = Math.round(beside.x + beside.w + GAP);
    const y = Math.round(beside.y);
    for (let n = 0; n < 40 && !clear(x, y); n++) x += 24;
    if (clear(x, y) && x - (beside.x + beside.w) < Math.max(900, beside.w * 4)) return row(x, y);
  }
  const under = beside ?? near?.under;
  const x = Math.round(under ? under.x : free.x + Math.max(0, (free.w - w) / 2));
  let y = Math.round(under ? under.y + under.h + GAP * 2 : free.y + Math.max(0, (free.h - h) / 2));
  if (!clear(x, y)) {
    if (!under) y = Math.round(free.y);
    for (let n = 0; n < 160 && !clear(x, y); n++) y += 32;
  }
  return row(x, y);
}

/** Pictures in reading order: rows from the top, each from the left (things on about the same line are one row). */
export function readingOrder<T extends Rect>(list: T[]): T[] {
  if (list.length < 2) return list;
  const tol = Math.max(24, Math.min(...list.map((r) => r.h)) / 2);
  const rows: T[][] = [];
  [...list].sort((a, b) => a.y - b.y).forEach((r) => {
    const row = rows.find((q) => Math.abs(q[0].y - r.y) <= tol);
    if (row) row.push(r); else rows.push([r]);
  });
  return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
}
