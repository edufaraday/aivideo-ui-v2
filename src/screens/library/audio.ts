/* One <audio> element for the whole Library, so only one voice or take plays at a time.
   Anything that plays is addressed by a key: the item id for a voice sample, `${itemId}:${takeId}` for a take. */
import { useSyncExternalStore } from 'react';
import { toast } from '@/ui/toast';

type Snap = { key: string | null; src: string; playing: boolean; t: number; d: number };

let snap: Snap = { key: null, src: '', playing: false, t: 0, d: 0 };
const subs = new Set<() => void>();
let el: HTMLAudioElement | null = null;
let raf = 0;
let pendingSeek: number | null = null;

const emit = () => subs.forEach((f) => f());
const set = (p: Partial<Snap>) => { snap = { ...snap, ...p }; emit(); };

function tick() {
  if (!el) return;
  set({ t: el.currentTime, d: isFinite(el.duration) ? el.duration : snap.d });
  raf = requestAnimationFrame(tick);
}
function stopTick() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
}

function audio(): HTMLAudioElement {
  if (el) return el;
  const a = new Audio();
  a.preload = 'metadata';
  a.addEventListener('play', () => { stopTick(); set({ playing: true }); raf = requestAnimationFrame(tick); });
  a.addEventListener('pause', () => { stopTick(); set({ playing: false, t: a.currentTime }); });
  a.addEventListener('ended', () => { stopTick(); set({ playing: false, t: 0 }); });
  a.addEventListener('loadedmetadata', () => {
    set({ d: isFinite(a.duration) ? a.duration : 0 });
    if (pendingSeek !== null && isFinite(a.duration) && a.duration > 0) a.currentTime = pendingSeek * a.duration;
    pendingSeek = null;
  });
  a.addEventListener('error', () => {
    if (!snap.key) return;
    stopTick();
    set({ playing: false });
    toast('This sample didn’t load.');
  });
  el = a;
  return a;
}

/** Play `src` under `key`, optionally from a fraction (0..1) of its length. */
export function playAudio(key: string, src: string, from?: number) {
  if (!src) { toast('There’s no sample for this voice yet.'); return; }
  const a = audio();
  if (snap.key !== key || snap.src !== src) {
    a.pause();
    pendingSeek = from ?? null;
    a.src = src;
    set({ key, src, t: 0, d: 0, playing: false });
  } else if (from !== undefined && isFinite(a.duration) && a.duration > 0) {
    a.currentTime = from * a.duration;
    set({ t: a.currentTime });
  }
  a.play().catch(() => { /* interrupted by another play() or blocked: the UI already shows it stopped */ });
}

export function toggleAudio(key: string, src: string) {
  if (snap.key === key && snap.playing) el?.pause();
  else playAudio(key, src);
}

/** Stop whatever plays (or only keys that start with `prefix`). */
export function stopAudio(prefix?: string) {
  if (!snap.key) return;
  if (prefix && !snap.key.startsWith(prefix)) return;
  el?.pause();
  stopTick();
  set({ key: null, src: '', playing: false, t: 0, d: 0 });
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function useAudioPlaying(key: string): boolean {
  const get = () => snap.key === key && snap.playing;
  return useSyncExternalStore(subscribe, get, get);
}
/** 0..1 while `key` is loaded, otherwise 0 */
export function useAudioProgress(key: string): number {
  const get = () => (snap.key === key && snap.d > 0 ? Math.min(1, snap.t / snap.d) : 0);
  return useSyncExternalStore(subscribe, get, get);
}
/** [seconds played, total seconds] for `key`, tenths precision so it re-renders ten times a second at most */
export function useAudioClock(key: string): [number, number] {
  const getT = () => (snap.key === key ? Math.floor(snap.t * 10) / 10 : 0);
  const getD = () => (snap.key === key ? Math.round(snap.d * 10) / 10 : 0);
  const t = useSyncExternalStore(subscribe, getT, getT);
  const d = useSyncExternalStore(subscribe, getD, getD);
  return [t, d];
}

/* ---------- deterministic waveform: the same id always draws the same shape ---------- */
const cache = new Map<string, number[]>();

export function waveBars(seed: string, n: number): number[] {
  const k = `${seed}|${n}`;
  const hit = cache.get(k);
  if (hit) return hit;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const phrases = 2 + Math.floor(rnd() * 3);
  const raw = Array.from({ length: n }, (_, i) => {
    const env = 0.5 + 0.5 * Math.abs(Math.sin(((i + 0.5) / n) * Math.PI * phrases));
    const r = rnd();
    return r < 0.06 ? 0.1 : 0.18 + 0.82 * r * env;
  });
  const out = raw.map((v, i) => Math.min(1, ((raw[i - 1] ?? v) + v * 2 + (raw[i + 1] ?? v)) / 4));
  cache.set(k, out);
  return out;
}
