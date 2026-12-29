/* What the media panel keeps for itself, per project: uploads from this session (object URLs, gone on reload),
   the folders you made, where you filed things that aren't generations, the caption lines and the caption style.
   Everything but the uploads survives a reload. A tiny external store, so every tab reads the same thing. */
import { useSyncExternalStore } from 'react';
import type { Aspect } from '@/data/types';

export type MediaKind = 'video' | 'image' | 'audio';
export type Upload = {
  id: string;
  kind: MediaKind;
  name: string;
  src: string;
  /** a small still (data URL) so a drag onto the canvas outlives the session */
  poster?: string;
  duration?: number;
  aspect?: Aspect;
  folder: string;
  createdAt: string;
  size: number;
};
export type Line = { start: number; end: number; text: string };

type Saved = {
  folders: string[];
  /** asset id → folder, for things that aren't generations (those keep their folder in the store) */
  placed: Record<string, string>;
  lines?: Line[];
  /** where the lines came from: 'transcript' or a file name */
  linesFrom?: string;
  captionStyle?: string;
  /** how many lines went on the timeline last time */
  captionsAdded?: number;
};
export type Local = Saved & { uploads: Upload[] };

export const UPLOADS = 'Uploads';
const KEY = (pid: string) => `aivideo.media.local.${pid}`;
const byProject = new Map<string, Local>();
const subs = new Set<() => void>();

function isLine(x: unknown): x is Line {
  const l = x as Line;
  return !!l && typeof l.start === 'number' && typeof l.end === 'number' && typeof l.text === 'string';
}

function load(pid: string): Local {
  const hit = byProject.get(pid);
  if (hit) return hit;
  let raw: Partial<Saved> = {};
  try { raw = (JSON.parse(localStorage.getItem(KEY(pid)) ?? '{}') as Partial<Saved>) ?? {}; } catch { /* blocked or bad JSON */ }
  const x: Local = {
    folders: Array.isArray(raw.folders) ? raw.folders.filter((f): f is string => typeof f === 'string' && !!f.trim()) : [],
    placed: raw.placed && typeof raw.placed === 'object' ? raw.placed : {},
    lines: Array.isArray(raw.lines) ? raw.lines.filter(isLine) : undefined,
    linesFrom: typeof raw.linesFrom === 'string' ? raw.linesFrom : undefined,
    captionStyle: typeof raw.captionStyle === 'string' ? raw.captionStyle : undefined,
    captionsAdded: typeof raw.captionsAdded === 'number' ? raw.captionsAdded : undefined,
    uploads: [],
  };
  byProject.set(pid, x);
  return x;
}

export function getLocal(pid: string): Local { return load(pid); }

export function patchLocal(pid: string, fn: (x: Local) => Partial<Local>) {
  const cur = load(pid);
  const next: Local = { ...cur, ...fn(cur) };
  byProject.set(pid, next);
  try {
    const { uploads: _u, ...rest } = next;
    void _u;
    localStorage.setItem(KEY(pid), JSON.stringify(rest));
  } catch { /* private mode */ }
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export function useLocal(pid: string): Local {
  return useSyncExternalStore(subscribe, () => load(pid), () => load(pid));
}

/* ---------- reading files ---------- */
const ASPECTS: [Aspect, number][] = [['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]];
export function nearestAspect(w: number, h: number): Aspect {
  if (!w || !h) return '1:1';
  const r = w / h;
  return ASPECTS.reduce((best, cur) => (Math.abs(cur[1] - r) < Math.abs(best[1] - r) ? cur : best))[0];
}

function still(source: CanvasImageSource, w: number, h: number, max = 480, type = 'image/jpeg'): string | undefined {
  try {
    const k = Math.min(1, max / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d')?.drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL(type, 0.74);
  } catch { return undefined; }
}

type Meta = Partial<Pick<Upload, 'poster' | 'duration' | 'aspect'>>;

function videoMeta(src: string): Promise<Meta> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    let done = false;
    let partial: Meta = {};
    const finish = (m: Meta) => { if (done) return; done = true; window.clearTimeout(t); v.removeAttribute('src'); v.load(); resolve(m); };
    const t = window.setTimeout(() => finish(partial), 8000);
    v.muted = true; v.preload = 'auto'; v.playsInline = true;
    v.onloadedmetadata = () => {
      const d = isFinite(v.duration) ? v.duration : undefined;
      partial = { duration: d, aspect: nearestAspect(v.videoWidth, v.videoHeight) };
      v.onseeked = () => finish({ ...partial, poster: still(v, v.videoWidth, v.videoHeight) });
      v.currentTime = d ? Math.min(0.2, d / 2) : 0.01;
    };
    v.onerror = () => finish(partial);
    v.src = src;
  });
}
function imageMeta(src: string, mime: string): Promise<Meta> {
  // logos and cut-outs keep their transparency; photos become a light JPEG
  const alpha = /png|gif|svg/.test(mime);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({
      aspect: nearestAspect(img.naturalWidth, img.naturalHeight),
      poster: still(img, img.naturalWidth || 480, img.naturalHeight || 480, alpha ? 400 : 640, alpha ? 'image/png' : 'image/jpeg'),
    });
    img.onerror = () => resolve({});
    img.src = src;
  });
}
function audioMeta(src: string): Promise<Meta> {
  return new Promise((resolve) => {
    const a = document.createElement('audio');
    const t = window.setTimeout(() => resolve({}), 6000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => { window.clearTimeout(t); resolve({ duration: isFinite(a.duration) ? a.duration : undefined }); };
    a.onerror = () => { window.clearTimeout(t); resolve({}); };
    a.src = src;
  });
}

export const kindOfFile = (f: File): MediaKind | null =>
  f.type.startsWith('video/') ? 'video' : f.type.startsWith('image/') ? 'image' : f.type.startsWith('audio/') ? 'audio' : null;

/** Add files to the panel. Returns how many were taken and how many skipped. Thumbnails and lengths fill in after;
    `onMeta` hears about each file once its length and shape are known. */
export function ingest(pid: string, files: File[], folder: string, onMeta?: (u: Upload, m: Meta) => void): { added: Upload[]; skipped: number } {
  const added: Upload[] = [];
  const mimes = new Map<string, string>();
  let skipped = 0;
  for (const f of files) {
    const kind = kindOfFile(f);
    if (!kind) { skipped++; continue; }
    const id = `upl_${Math.random().toString(36).slice(2, 9)}`;
    mimes.set(id, f.type);
    added.push({
      id,
      kind, name: f.name.replace(/\.[^.]+$/, '') || f.name, src: URL.createObjectURL(f), folder, createdAt: new Date().toISOString(), size: f.size,
    });
  }
  if (!added.length) return { added, skipped };
  patchLocal(pid, (x) => ({ uploads: [...added, ...x.uploads] }));
  added.forEach((u) => {
    const read = u.kind === 'video' ? videoMeta(u.src) : u.kind === 'image' ? imageMeta(u.src, mimes.get(u.id) ?? '') : audioMeta(u.src);
    read.then((m) => {
      if (!Object.keys(m).length) return;
      patchLocal(pid, (x) => ({ uploads: x.uploads.map((y) => (y.id === u.id ? { ...y, ...m } : y)) }));
      onMeta?.(u, m);
    });
  });
  return { added, skipped };
}

export function removeUploads(pid: string, ids: string[]): Upload[] {
  const gone = getLocal(pid).uploads.filter((u) => ids.includes(u.id));
  patchLocal(pid, (x) => ({ uploads: x.uploads.filter((u) => !ids.includes(u.id)) }));
  return gone;
}
/** undo for removeUploads (the object URLs stay alive for the session, so nothing has to load again) */
export function restoreUploads(pid: string, items: Upload[]) {
  patchLocal(pid, (x) => ({ uploads: [...items.filter((u) => !x.uploads.some((y) => y.id === u.id)), ...x.uploads] }));
}
