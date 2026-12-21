/* The Library's hands, the light half: what is carried, where it may land, what is picked. No part of the Library's
   pages is loaded by this file, so the navigation can be a landing place too (drop files on "Library" from any page).
   The moves themselves, the selection bar and the keys are in dnd.tsx, which also says how the whole thing works.

   One place decides where a drop lands: every landing place carries `data-drop` with a key and says what it takes
   (zone()), and one pair of listeners on the document finds the innermost place that takes what is carried. So only
   one place is ever lit, and a page that has no landing places is left alone. */
import { useSyncExternalStore, type DragEvent as ReactDragEvent } from 'react';
import { createPortal } from 'react-dom';
import type { LibraryItem } from '@/data/types';
import { getState, sel } from '@/data/store';
import { Icon } from '@/ui/Icon';

const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;

export type Carry = { what: 'things'; ids: string[] } | { what: 'folder'; id: string };
type What = 'files' | 'things' | 'folder';
export type Zone = {
  /** where this is, in the words of the line at the foot: "Logos", "Brand kit" */
  label: string;
  files?: (files: File[]) => void;
  things?: (ids: string[]) => void;
  folder?: (id: string) => void;
  /** not this, not here: a folder onto itself, things onto the section they are already in */
  refuse?: (c: Carry) => boolean;
  /** the line at the foot, when the usual one does not say it */
  hint?: (what: What) => string | undefined;
};
type Over = { key: string; what: What; text: string };

const T_THINGS = 'application/x-aivideo-things';
const T_FOLDER = 'application/x-aivideo-folder';

let carry: Carry | null = null;
let over: Over | null = null;
let picked: ReadonlySet<string> = new Set();
/** the picked things, read where no hook can be used */
export const pickedNow = (): ReadonlySet<string> => picked;
/** the things on the page, in the order they are read */
export const order = (): string[] => [...document.querySelectorAll<HTMLElement>('.lf [data-thing]')].map((el) => el.dataset.thing!);
let anchor: string | null = null;
let fresh: ReadonlySet<string> = new Set();
const zones = new Map<string, Zone>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** what is being carried inside the Library, if anything */
export const useCarry = (): Carry | null => useSyncExternalStore(sub, () => carry);
/** the one place that would take a drop now */
export const useOver = (): Over | null => useSyncExternalStore(sub, () => over);
export const usePicked = (): ReadonlySet<string> => useSyncExternalStore(sub, () => picked);
/** things that have just landed: they show it for a moment */
export const useFresh = (): ReadonlySet<string> => useSyncExternalStore(sub, () => fresh);

/* ---------- landing places ---------- */

/** Make an element a landing place: `<section {...zone(key, {...})}>`. Called while rendering, so it always holds
    the page's latest words and actions. */
export function zone(key: string, z: Zone): { 'data-drop': string } {
  wire();
  zones.set(key, z);
  return { 'data-drop': key };
}

function setOver(next: Over | null) {
  if (over?.key === next?.key && over?.what === next?.what && over?.text === next?.text) return;
  over = next;
  emit();
}
function finish() {
  if (!carry && !over) return;
  carry = null;
  over = null;
  emit();
  // places that left the page with their owners are forgotten
  zones.forEach((_, key) => { if (!document.querySelector(`[data-drop="${CSS.escape(key)}"]`)) zones.delete(key); });
}

/** the innermost landing place under the pointer that takes what is carried */
function find(e: DragEvent): { key: string; z: Zone; what: What } | null {
  const types = e.dataTransfer ? [...e.dataTransfer.types] : [];
  const mine = carry && types.includes(carry.what === 'things' ? T_THINGS : T_FOLDER) ? carry : null;
  const what: What | null = mine ? mine.what : types.includes('Files') ? 'files' : null;
  if (!what) return null;
  const from = e.target instanceof Element ? e.target : null;
  for (let el = from?.closest('[data-drop]') ?? null; el; el = el.parentElement?.closest('[data-drop]') ?? null) {
    const key = el.getAttribute('data-drop')!;
    const z = zones.get(key);
    if (!z) continue;
    if (what === 'files' ? z.files : (what === 'things' ? z.things : z.folder) && !z.refuse?.(mine!)) return { key, z, what };
  }
  return null;
}

function hintOf(z: Zone, what: What): string {
  const own = z.hint?.(what);
  if (own) return own;
  if (what === 'files') return `Drop to add to ${z.label}`;
  const s = getState();
  if (carry?.what === 'things') {
    const one = carry.ids.length === 1 ? sel.libraryItem(s, carry.ids[0])?.name : undefined;
    return `Move ${one ?? things(carry.ids.length)} to ${z.label}`;
  }
  return `Move ${carry?.what === 'folder' ? sel.libraryById(s, carry.id)?.name ?? 'the folder' : 'it'} to ${z.label}`;
}

let wired = false;
function wire() {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  document.addEventListener('dragover', (e) => {
    const hit = find(e);
    if (!hit) { setOver(null); return; }
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = hit.what === 'files' ? 'copy' : 'move';
    setOver({ key: hit.key, what: hit.what, text: hintOf(hit.z, hit.what) });
  }, true);
  document.addEventListener('drop', (e) => {
    const hit = find(e);
    const c = carry;
    finish();
    if (!hit) return;
    e.preventDefault();
    if (hit.what === 'files') hit.z.files?.([...(e.dataTransfer?.files ?? [])]);
    else if (c?.what === 'things') hit.z.things?.(c.ids);
    else if (c?.what === 'folder') hit.z.folder?.(c.id);
  }, true);
  document.addEventListener('dragend', finish, true);
  // the pointer left the window
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) setOver(null); }, true);
}

/* ---------- picking up ---------- */

const MIME: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** A thing is picked up. If it is one of the picked, they all come along. */
export function carryThings(e: ReactDragEvent, id: string) {
  wire();
  const s = getState();
  const ids = picked.has(id) ? order().filter((x, i, all) => picked.has(x) && all.indexOf(x) === i) : [id];
  const items = ids.map((x) => sel.libraryItem(s, x)).filter((x): x is LibraryItem => !!x);
  if (!items.length) { e.preventDefault(); return; }
  e.dataTransfer.effectAllowed = 'copyMove';
  e.dataTransfer.setData(T_THINGS, JSON.stringify(ids));
  e.dataTransfer.setData('text/plain', items.map((i) => i.name).join('\n'));
  // one file can also be carried out of the window, to the desktop (browsers that know DownloadURL)
  const src = items.length === 1 ? items[0].video ?? items[0].audio ?? items[0].images[0] : undefined;
  if (src && !/^(blob|data):/.test(src)) {
    const ext = (/\.([a-z0-9]{2,4})(?:$|\?)/i.exec(src)?.[1] ?? 'bin').toLowerCase();
    try { e.dataTransfer.setData('DownloadURL', `${MIME[ext] ?? 'application/octet-stream'}:${items[0].name.replace(/[:/\\]/g, ' ')}.${ext}:${new URL(src, window.location.href).href}`); } catch { /* not this browser */ }
  }
  if (items.length > 1) stack(e, items);
  // after the browser has taken its picture of what is carried
  window.setTimeout(() => { carry = { what: 'things', ids: items.map((i) => i.id) }; emit(); }, 0);
}

/** A folder is picked up, as itself. */
export function carryFolder(e: ReactDragEvent, id: string) {
  wire();
  const lib = sel.libraryById(getState(), id);
  if (!lib) { e.preventDefault(); return; }
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData(T_FOLDER, id);
  e.dataTransfer.setData('text/plain', lib.name);
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  e.dataTransfer.setDragImage(el, e.clientX - r.left, e.clientY - r.top);
  window.setTimeout(() => { carry = { what: 'folder', id }; emit(); }, 0);
}

/** Several things carried at once look like it: a small pile of their pictures with how many there are. */
function stack(e: ReactDragEvent, items: LibraryItem[]) {
  const W = 132, H = 116, S = 84;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const c = document.createElement('canvas');
  c.width = W * dpr; c.height = H * dpr;
  c.style.cssText = `position:fixed;left:-999px;top:-999px;width:${W}px;height:${H}px;pointer-events:none`;
  const g = c.getContext('2d');
  if (!g) return;
  g.scale(dpr, dpr);
  const card = (it: LibraryItem, depth: number) => {
    const img = document.querySelector<HTMLImageElement>(`.lf [data-thing="${CSS.escape(it.id)}"] img`);
    g.save();
    g.translate(14 + S / 2 + depth * 6, 20 + S / 2 - depth * 3);
    g.rotate(([0, -7, 8][depth] * Math.PI) / 180);
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
    g.beginPath(); g.roundRect(-S / 2, -S / 2, S, S, 14); g.fillStyle = '#2c2c31'; g.fill();
    g.shadowColor = 'transparent';
    g.clip();
    if (img && img.complete && img.naturalWidth) {
      const k = Math.max(S / img.naturalWidth, S / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      try { g.drawImage(img, -w / 2, -h / 2, w, h); } catch { /* a picture the canvas may not take: the plain card stays */ }
    } else {
      g.fillStyle = 'rgba(255,255,255,.5)'; g.font = '600 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(it.name.slice(0, 9), 0, 0);
    }
    g.restore();
  };
  const top = items.slice(0, 3);
  for (let d = top.length - 1; d >= 0; d--) card(top[d], d);
  g.beginPath(); g.arc(W - 20, 20, 14, 0, Math.PI * 2); g.fillStyle = '#ff236d'; g.fill();
  g.fillStyle = '#fff'; g.font = '700 13px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(items.length), W - 20, 21);
  document.body.appendChild(c);
  e.dataTransfer.setDragImage(c, 40, 44);
  window.setTimeout(() => c.remove(), 0);
}

/* ---------- picking several ---------- */

function setPicked(next: ReadonlySet<string>) {
  if (next.size === picked.size && [...next].every((x) => picked.has(x))) return;
  picked = next;
  emit();
}
export const pick = {
  has: (id: string) => picked.has(id),
  any: () => picked.size > 0,
  toggle(id: string) {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    anchor = id;
    setPicked(next);
  },
  /** everything between the thing picked last and this one */
  through(id: string) {
    const all = order();
    const b = all.indexOf(id);
    const a = anchor && all.includes(anchor) ? all.indexOf(anchor) : b;
    if (b < 0) return;
    setPicked(new Set([...picked, ...all.slice(Math.min(a, b), Math.max(a, b) + 1)]));
  },
  set: (ids: Iterable<string>) => setPicked(new Set(ids)),
  all: () => setPicked(new Set(order())),
  clear() { anchor = null; setPicked(new Set()); },
};

/** A click on a thing, when it means picking and not opening: with ⌘ or Ctrl, with Shift, or while anything is picked. */
export function pickClick(e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, id: string): boolean {
  if (e.shiftKey) { pick.through(id); if (!picked.has(id)) pick.toggle(id); anchor = id; return true; }
  if (e.metaKey || e.ctrlKey || picked.size) { pick.toggle(id); return true; }
  return false;
}

export function land(ids: string[]) {
  fresh = new Set(ids);
  emit();
  window.setTimeout(() => { if (ids.every((id) => fresh.has(id))) { fresh = new Set(); emit(); } }, 1600);
}
/** things that have just arrived (dropped files): they are shown and marked for a moment */
export function arrived(ids: string[]) {
  if (!ids.length) return;
  land(ids);
  requestAnimationFrame(() => document.querySelector(`.lf [data-thing="${CSS.escape(ids[0])}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}

/* ---------- what the window shows while something is carried ---------- */

/** One line at the foot of the window: what a drop here will do. */
export function DropHint() {
  const o = useOver();
  if (!o) return null;
  return createPortal(
    <div className="lf-drophint" role="status"><Icon name={o.what === 'files' ? 'upload' : 'folder'} size={15} /><span>{o.text}</span></div>,
    document.body,
  );
}
