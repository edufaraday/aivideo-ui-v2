/* One <audio> element for the Playground and the assets drawer, so only one take plays at a time.
   React only hears about play / pause / which take; progress is read on demand (callers draw it in rAF). */
import { useSyncExternalStore } from 'react';
import { toast } from '@/ui/toast';

type Snap = { key: string | null; playing: boolean };
let snap: Snap = { key: null, playing: false };
let el: HTMLAudioElement | null = null;
let pendingSeek: number | null = null;
const subs = new Set<() => void>();
const set = (p: Partial<Snap>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()); };

function audio(): HTMLAudioElement {
  if (el) return el;
  const a = new Audio();
  a.preload = 'metadata';
  a.addEventListener('play', () => set({ playing: true }));
  a.addEventListener('pause', () => set({ playing: false }));
  a.addEventListener('ended', () => { a.currentTime = 0; set({ playing: false }); });
  a.addEventListener('loadedmetadata', () => {
    if (pendingSeek !== null && isFinite(a.duration) && a.duration > 0) a.currentTime = pendingSeek * a.duration;
    pendingSeek = null;
  });
  a.addEventListener('error', () => {
    if (!snap.key) return;
    set({ playing: false });
    toast('This audio didn’t load.');
  });
  el = a;
  return a;
}

function start(a: HTMLAudioElement) {
  a.play().catch(() => set({ playing: false }));
}

/** Play or pause `key`. A different key stops whatever was playing. */
export function toggleAudio(key: string, src: string) {
  if (!src) return;
  const a = audio();
  if (snap.key === key) {
    if (a.paused) start(a); else a.pause();
    return;
  }
  a.pause();
  pendingSeek = null;
  a.src = src;
  set({ key, playing: false });
  start(a);
}

/** Jump to a fraction (0..1) of `key` and play from there. */
export function seekAudio(key: string, src: string, frac: number) {
  if (!src) return;
  const f = Math.max(0, Math.min(1, frac));
  const a = audio();
  if (snap.key !== key) {
    a.pause();
    pendingSeek = f;
    a.src = src;
    set({ key, playing: false });
  } else if (isFinite(a.duration) && a.duration > 0) {
    a.currentTime = f * a.duration;
  } else {
    pendingSeek = f;
  }
  start(a);
}

export function stopAudio() {
  if (!el) return;
  el.pause();
  set({ key: null, playing: false });
}

/** Current position of whatever is loaded. */
export function audioTime(): { t: number; d: number } {
  if (!el) return { t: 0, d: 0 };
  return { t: el.currentTime, d: isFinite(el.duration) ? el.duration : 0 };
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const get = () => snap;
export function useAudio(): Snap {
  return useSyncExternalStore(subscribe, get, get);
}
