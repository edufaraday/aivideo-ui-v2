/* The open project canvas, for code outside React.

   The Flow (src/flow/arrive/canvas.ts) brings a new project in on its Canvas and has AVA lay a storyboard on the
   board. It needs three things from the canvas that is on screen: its stage (to place the camera and add objects
   through the kit, so they are ordinary board objects), a way to say "something is about to be laid here" (so the
   empty board's "Start this board" cards do not arrive just to be replaced), and where a project's own content
   starts on the board. Nothing here knows about the Flow. */
import type { CanvasStageHandle } from '@/canvaskit';

/** content sits below the title block from this line down (the title block is capped so it always ends above it) */
export const BOARD_Y = 248;

/* The board's layout system. Everything the product lays out by itself sits on it, so a board reads as one page
   whatever is on it: one measure, two halves, one gutter.
   - A frame (a direction, the storyboard, the empty board's ways in) is a half wide; the title block too.
   - Frames stand one gutter apart, across and down.
   - Pictures that land on the board come four, three or two across a half, by their shape. */
export const GUTTER = 32;
export const MEASURE = 1600;
export const HALF = (MEASURE - GUTTER) / 2;
/** the width of one of n equal things across a half, a gutter apart */
export const across = (n: number) => Math.floor((HALF - GUTTER * (n - 1)) / n);

/* ---------- the stage of the canvas that is open for a project ---------- */

const stages = new Map<string, () => CanvasStageHandle | null>();

/** the canvas for a project is on screen (call from an effect; returns its cleanup) */
export function openBoard(projectId: string, stage: () => CanvasStageHandle | null): () => void {
  stages.set(projectId, stage);
  return () => { if (stages.get(projectId) === stage) stages.delete(projectId); };
}

/** the stage of the project's canvas, when it is on screen as a board (not on phones, where it is a list) */
export function boardOf(projectId: string): CanvasStageHandle | null {
  return stages.get(projectId)?.() ?? null;
}

/* ---------- "the board changed from outside" ---------- */

const listeners = new Map<string, Set<() => void>>();

/** hear when something outside the canvas has finished putting things on a project's board */
export function onBoardLaid(projectId: string, fn: () => void): () => void {
  const set = listeners.get(projectId) ?? new Set<() => void>();
  set.add(fn);
  listeners.set(projectId, set);
  return () => {
    set.delete(fn);
    if (!set.size) listeners.delete(projectId);
  };
}

/** say so (whether anything was added or not: whoever was waiting stops waiting) */
export function boardLaid(projectId: string) {
  [...(listeners.get(projectId) ?? [])].forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
}
