/* What a person sets about the canvas itself: the four switches behind the gear at the bottom right. They are the
   person's, not a board's, so they are kept on this device and hold for every canvas. */
import { useSyncExternalStore } from 'react';

export type CanvasSettings = {
  /** things line up with their neighbours while they are moved */
  guides: boolean;
  /** the dots behind the work */
  grid: boolean;
  /** where the others on the board are pointing */
  cursors: boolean;
  /** clips on the board play, silently, where they lie; off, a clip plays under the pointer */
  autoplay: boolean;
};

export const SETTING_ROWS: { key: keyof CanvasSettings; label: string }[] = [
  { key: 'guides', label: 'Smart guides' },
  { key: 'grid', label: 'Dot grid' },
  { key: 'cursors', label: 'Collaborator cursors' },
  { key: 'autoplay', label: 'Autoplay videos' },
];

const KEY = 'aivideo.ck.settings';
const FIRST: CanvasSettings = { guides: true, grid: true, cursors: true, autoplay: false };

function read(): CanvasSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CanvasSettings> | null;
    if (!raw || typeof raw !== 'object') return FIRST;
    const out = { ...FIRST };
    (Object.keys(FIRST) as (keyof CanvasSettings)[]).forEach((k) => { if (typeof raw[k] === 'boolean') out[k] = raw[k]; });
    return out;
  } catch { return FIRST; }
}

let cur = read();
const subs = new Set<() => void>();

export const canvasSettings = {
  get: (): CanvasSettings => cur,
  set(patch: Partial<CanvasSettings>) {
    cur = { ...cur, ...patch };
    try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* blocked */ }
    subs.forEach((f) => f());
  },
  sub(f: () => void) { subs.add(f); return () => { subs.delete(f); }; },
};

export function useCanvasSettings(): CanvasSettings {
  return useSyncExternalStore(canvasSettings.sub, canvasSettings.get, canvasSettings.get);
}
