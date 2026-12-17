/* Turning whatever someone drops or picks (files, links, text, media from elsewhere in AIVideo) into Library items.
   Images up to 4 MB are read as data URLs and gently resized so they persist with the rest of the Library (while
   there is room in local storage); bigger files, audio and video stay as object URLs that live in this tab only. */
import type { LibraryItem, LibraryKind } from '@/data/types';
import { KIND_LABEL } from '@/data/store';
import { media } from '@/data/seed';

export type IntakeMedia = 'image' | 'audio' | 'video' | 'text' | 'link';

export type Intake = {
  key: string;
  name: string;
  media: IntakeMedia;
  src?: string;
  poster?: string;
  text?: string;
  w?: number;
  h?: number;
  /** an object URL: gone after a reload */
  session?: boolean;
  /** a cut-out (PNG/WebP/SVG) */
  cutout?: boolean;
  /** what the file name suggests */
  hint?: LibraryKind;
};

/** what the Playground and the assets drawer put on 'text/aivideo-asset' */
export type AssetRef = { id?: string; kind: 'video' | 'image' | 'audio'; src: string; poster?: string; name?: string };

/** everything a drop carries, read synchronously while the event is live */
export type DropPayload = { files: File[]; asset?: AssetRef; uris: string[]; text: string; html: string };

const MAX_INLINE = 4 * 1024 * 1024;
/** past this many characters a data URL would crowd localStorage; keep it for the session instead */
const MAX_STORED = 1_400_000;
const MAX_TEXT = 200_000;

let seq = 0;
export const intakeKey = () => `in_${Date.now().toString(36)}${(seq++).toString(36)}`;

export const isSessionSrc = (s?: string) => !!s && s.startsWith('blob:');
export const isSessionItem = (i: LibraryItem) => i.images.some(isSessionSrc) || isSessionSrc(i.audio) || isSessionSrc(i.video);

/* ---------- reading a drop ---------- */

export function captureDrop(dt: DataTransfer): DropPayload {
  const files = Array.from(dt.files ?? []);
  let asset: AssetRef | undefined;
  const raw = safeGet(dt, 'text/aivideo-asset');
  if (raw) {
    try {
      const a = JSON.parse(raw) as AssetRef;
      if (a && typeof a.src === 'string' && (a.kind === 'image' || a.kind === 'video' || a.kind === 'audio')) asset = a;
    } catch { /* not ours */ }
  }
  const uris = safeGet(dt, 'text/uri-list').split(/\r?\n/).map((x) => x.trim()).filter((x) => x && !x.startsWith('#'));
  return { files, asset, uris, text: safeGet(dt, 'text/plain'), html: safeGet(dt, 'text/html') };
}

function safeGet(dt: DataTransfer, type: string): string {
  try { return dt.getData(type) || ''; } catch { return ''; }
}

/** During a drag only the types are readable. Good enough to say what is coming. */
export function dragMedia(dt: DataTransfer): IntakeMedia | 'mixed' | null {
  const types = Array.from(dt.types ?? []);
  if (types.includes('Files')) {
    const kinds = new Set<IntakeMedia>();
    Array.from(dt.items ?? []).forEach((it) => {
      if (it.kind !== 'file') return;
      const t = it.type;
      kinds.add(t.startsWith('image/') ? 'image' : t.startsWith('audio/') ? 'audio' : t.startsWith('video/') ? 'video' : 'text');
    });
    if (kinds.size === 1) return [...kinds][0];
    return kinds.size ? 'mixed' : null;
  }
  if (types.includes('text/aivideo-asset') || types.includes('text/html')) return 'image';
  if (types.includes('text/uri-list')) return 'link';
  if (types.includes('text/plain')) return 'text';
  return null;
}

export async function intakesFrom(p: DropPayload): Promise<{ list: Intake[]; skipped: string[] }> {
  if (p.asset) return { list: [fromAsset(p.asset)], skipped: [] };
  if (p.files.length) return fromFiles(p.files);
  const img = /<img[^>]+src=["']([^"']+)["']/i.exec(p.html)?.[1];
  const url = img ?? p.uris[0] ?? (/^(https?:|data:image\/)/i.test(p.text.trim()) ? p.text.trim() : '');
  if (url) return { list: [await fromUrl(url)], skipped: [] };
  if (p.text.trim()) return { list: [fromText(p.text)], skipped: [] };
  return { list: [], skipped: [] };
}

export async function fromFiles(files: File[]): Promise<{ list: Intake[]; skipped: string[] }> {
  const res = await Promise.all(files.map((f) => fromFile(f).catch(() => null)));
  const list: Intake[] = [];
  const skipped: string[] = [];
  // The whole app saves as one localStorage entry. An image that would push it past the quota stops everything
  // from saving, so past that point images stay in this tab instead.
  let room = storageRoom();
  res.forEach((r, i) => {
    if (!r) { skipped.push(files[i].name); return; }
    const inline = [r.src, r.poster].reduce((n, s) => n + (s?.startsWith('data:') ? s.length : 0), 0);
    if (inline && inline > room) {
      if (r.media === 'image') { r.src = URL.createObjectURL(files[i]); r.session = true; }
      else r.poster = undefined;
    } else room -= inline;
    list.push(r);
  });
  return { list, skipped };
}

const STATE_KEY = 'aivideo.state';
/** a safe share of the ~5M characters browsers allow per origin */
const STATE_BUDGET = 4_300_000;
function storageRoom(): number {
  try { return STATE_BUDGET - (window.localStorage.getItem(STATE_KEY)?.length ?? 0); } catch { return 0; }
}

export async function fromFile(f: File): Promise<Intake | null> {
  const type = f.type || '';
  const lower = f.name.toLowerCase();
  const base = { key: intakeKey(), name: prettyName(f.name), hint: hintFromName(lower) };
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|svg|heic)$/.test(lower)) {
    const cutout = type === 'image/png' || type === 'image/webp' || type === 'image/svg+xml';
    if (f.size > MAX_INLINE) {
      const src = URL.createObjectURL(f);
      return { ...base, media: 'image', src, session: true, cutout, ...(await dims(src)) };
    }
    const raw = await readDataUrl(f);
    const shrunk = await shrink(raw, type);
    if (shrunk.src.length > MAX_STORED) {
      const src = URL.createObjectURL(f);
      return { ...base, media: 'image', src, session: true, cutout, w: shrunk.w, h: shrunk.h };
    }
    return { ...base, media: 'image', src: shrunk.src, cutout, w: shrunk.w, h: shrunk.h };
  }
  if (type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg|oga|flac|weba)$/.test(lower)) {
    return { ...base, media: 'audio', src: URL.createObjectURL(f), session: true };
  }
  if (type.startsWith('video/') || /\.(mp4|mov|webm|m4v)$/.test(lower)) {
    const src = URL.createObjectURL(f);
    return { ...base, media: 'video', src, session: true, ...(await videoFrame(src)) };
  }
  if (type === 'text/markdown' || type === 'text/plain' || /\.(md|markdown|txt)$/.test(lower)) {
    const text = (await f.text()).slice(0, MAX_TEXT);
    const heading = /^#\s+(.+)$/m.exec(text)?.[1]?.trim();
    return { ...base, media: 'text', text, name: heading ? heading.slice(0, 60) : base.name, hint: 'skill' };
  }
  return null;
}

export function fromAsset(a: AssetRef): Intake {
  const name = (a.name || '').trim() || (a.kind === 'audio' ? 'Audio' : a.kind === 'video' ? 'Clip' : 'Image');
  return {
    key: intakeKey(), name: name.slice(0, 60), media: a.kind, src: a.src, poster: a.poster,
    hint: hintFromName(name.toLowerCase()),
    // the Playground's images are square; its clips follow the project, mostly 9:16
    w: a.kind === 'video' ? 9 : 1, h: a.kind === 'video' ? 16 : 1,
  };
}

export async function fromUrl(url: string): Promise<Intake> {
  const clean = url.split(/[?#]/)[0];
  const tail = decodeURIComponent(clean.split('/').filter(Boolean).pop() ?? '');
  let host = '';
  try { host = new URL(url, window.location.href).hostname.replace(/^www\./, ''); } catch { /* not a URL */ }
  const name = url.startsWith('data:') ? 'Dropped image' : prettyName(tail || host || 'Link');
  const base = { key: intakeKey(), name, hint: hintFromName(tail.toLowerCase()) };
  if (/^data:image\//i.test(url)) {
    // a pasted data URL too big to save with the Library lives in this tab
    if (url.length > Math.min(MAX_STORED, storageRoom())) {
      try {
        const src = URL.createObjectURL(await (await fetch(url)).blob());
        return { ...base, media: 'image', src, session: true, ...(await dims(src)) };
      } catch { /* fall through and keep it inline */ }
    }
    return { ...base, media: 'image', src: url, cutout: /^data:image\/(png|webp|svg)/i.test(url), ...(await dims(url)) };
  }
  if (/\.(png|jpe?g|webp|gif|avif|svg)$/i.test(clean)) {
    return { ...base, media: 'image', src: url, cutout: /\.(png|webp|svg)$/i.test(clean), ...(await dims(url)) };
  }
  if (/\.(mp3|wav|m4a|ogg)$/i.test(clean)) return { ...base, media: 'audio', src: url };
  if (/\.(mp4|webm|mov|m4v)$/i.test(clean)) return { ...base, media: 'video', src: url, ...(await videoFrame(url)) };
  return { ...base, media: 'link', src: url, name: host ? `Notes from ${host}` : name };
}

export function fromText(text: string): Intake {
  const body = text.slice(0, MAX_TEXT);
  const first = body.trim().split('\n')[0].replace(/^#+\s*/, '').trim();
  return { key: intakeKey(), name: (first || 'Dropped note').slice(0, 60), media: 'text', text: body, hint: 'skill' };
}

/** stop holding a file nobody kept */
export function revoke(i: Intake) {
  if (isSessionSrc(i.src)) URL.revokeObjectURL(i.src!);
}

/* ---------- what kind is it ---------- */

/** which kinds a piece of media can become (a preset section only takes what fits it) */
export function fits(m: IntakeMedia, kind: LibraryKind): boolean {
  if (kind === 'file') return true;
  if (m === 'audio') return kind === 'voice';
  if (m === 'text' || m === 'link') return kind === 'skill';
  return kind !== 'voice' && kind !== 'skill';
}

/** AVA's guess. Audio is a voice and text a skill; images are a product or a style by their shape and size. */
export function suggestKind(i: Intake): LibraryKind {
  if (i.media === 'audio') return 'voice';
  if (i.media === 'text' || i.media === 'link') return 'skill';
  if (i.hint && fits(i.media, i.hint)) return i.hint;
  if (i.media === 'video') return i.w && i.h && i.h > i.w * 1.15 ? 'character' : 'style';
  if (i.cutout) return 'product';
  if (!i.w || !i.h) return 'product';
  const r = i.w / i.h;
  if (r > 0.8 && r < 1.25) return 'product';
  if (Math.max(i.w, i.h) < 900) return 'product';
  return 'style';
}

export function kindSentence(kind: LibraryKind): string {
  const one = KIND_LABEL[kind].one.toLowerCase();
  return kind === 'brand' ? 'Looks like part of the brand.' : `Looks like a${/^[aeiou]/.test(one) ? 'n' : ''} ${one}.`;
}

function hintFromName(n: string): LibraryKind | undefined {
  if (/logo|wordmark|brand|guideline/.test(n)) return 'brand';
  if (/portrait|headshot|character|actor|presenter|talent/.test(n)) return 'character';
  if (/product|packshot|pack.shot|sku|hero.shot/.test(n)) return 'product';
  if (/moodboard|mood|style|look|reference|palette/.test(n)) return 'style';
  if (/voice|narrat|\bvo\b/.test(n)) return 'voice';
  return undefined;
}

/* ---------- shaping items ---------- */

export const VOICE_DEFAULT = { accent: 'US, neutral', settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] };

type NewItem = Pick<LibraryItem, 'kind' | 'name' | 'description'> & Partial<LibraryItem>;

export function itemInput(i: Intake, kind: LibraryKind): NewItem {
  const out: NewItem = { kind, name: i.name, description: '', tags: [] };
  if (i.media === 'image' && i.src) out.images = [i.src];
  if (i.media === 'video' && i.src) { out.video = i.src; out.images = i.poster ? [i.poster] : []; }
  if (i.media === 'audio' && i.src) out.audio = i.src;
  if (kind === 'voice') out.voice = { ...VOICE_DEFAULT, settings: { ...VOICE_DEFAULT.settings }, takes: [] };
  if (kind === 'skill') {
    const body = i.media === 'text' ? i.text ?? '' : i.media === 'link' ? `# ${i.name}\n\nReference: ${i.src}\n` : `# ${i.name}\n`;
    out.skill = { trigger: '', body };
    out.description = summaryOf(body, i.name);
  }
  return out;
}

/** what an item needs when it becomes another kind (moved into a preset section, or changed in the inspector) */
export function kindPatch(item: LibraryItem, to: LibraryKind): Partial<LibraryItem> {
  const p: Partial<LibraryItem> = { kind: to };
  if (to === 'voice' && !item.voice) p.voice = { ...VOICE_DEFAULT, settings: { ...VOICE_DEFAULT.settings }, takes: [] };
  if (to === 'skill' && !item.skill) p.skill = { trigger: '', body: item.description ? `# ${item.name}\n\n${item.description}\n` : `# ${item.name}\n` };
  return p;
}

/** the first real sentence of a skill, for its one-line description */
export function summaryOf(body: string, fallback = ''): string {
  const line = body.split('\n').map((l) => l.replace(/^[#>*\-\d.)\s]+/, '').trim()).find((l) => l.length > 12);
  return (line ?? fallback).slice(0, 160);
}

/** "IMG_2041.jpg" → "IMG 2041", "hub-kitchen_hero.png" → "Hub kitchen hero" */
export function prettyName(file: string): string {
  const s = file.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s) return 'Untitled';
  return (s[0].toUpperCase() + s.slice(1)).slice(0, 60);
}

/** DEMO ONLY: a designed voice "speaks" with the closest seed sample. */
export function voiceSampleFor(text: string): string {
  const d = text.toLowerCase();
  if (/teen|young|kid|child|youth/.test(d)) return media.audio('voice_teen');
  if (/host|calm|explain/.test(d)) return media.audio('voice_host');
  if (/creator|casual/.test(d)) return media.audio('voice_creator');
  return media.audio('narrator');
}

/* ---------- media helpers ---------- */

function readDataUrl(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}

function loadImage(src: string, ms = 8000): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    const t = window.setTimeout(() => rej(new Error('timeout')), ms);
    img.decoding = 'async';
    img.onload = () => { window.clearTimeout(t); res(img); };
    img.onerror = () => { window.clearTimeout(t); rej(new Error('load')); };
    img.src = src;
  });
}

async function dims(src: string): Promise<{ w?: number; h?: number }> {
  try { const i = await loadImage(src, 4000); return { w: i.naturalWidth, h: i.naturalHeight }; } catch { return {}; }
}

/** At most 1600 px on the long side; JPEG for photos, WebP (or PNG) when there may be transparency. */
async function shrink(dataUrl: string, type: string): Promise<{ src: string; w?: number; h?: number }> {
  if (type === 'image/svg+xml' || type === 'image/gif') return { src: dataUrl, ...(await dims(dataUrl)) };
  let img: HTMLImageElement;
  try { img = await loadImage(dataUrl); } catch { return { src: dataUrl }; }
  const w = img.naturalWidth, h = img.naturalHeight;
  const s = Math.min(1, 1600 / Math.max(w, h, 1));
  if (s === 1 && dataUrl.length < 700_000) return { src: dataUrl, w, h };
  try {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(h * s));
    const ctx = c.getContext('2d');
    if (!ctx) return { src: dataUrl, w, h };
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const alpha = type === 'image/png' || type === 'image/webp';
    let out = c.toDataURL(alpha ? 'image/webp' : 'image/jpeg', 0.86);
    if (alpha && !out.startsWith('data:image/webp')) out = c.toDataURL('image/png');
    return { src: out.length < dataUrl.length ? out : dataUrl, w, h };
  } catch {
    return { src: dataUrl, w, h };
  }
}

/** a poster frame for a clip, so it shows as a picture on the canvas */
function videoFrame(src: string): Promise<{ poster?: string; w?: number; h?: number }> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    let done = false;
    const finish = (r: { poster?: string; w?: number; h?: number }) => {
      if (done) return;
      done = true;
      window.clearTimeout(t);
      v.removeAttribute('src');
      try { v.load(); } catch { /* ignore */ }
      resolve(r);
    };
    const t = window.setTimeout(() => finish({ w: v.videoWidth || undefined, h: v.videoHeight || undefined }), 5000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.addEventListener('loadedmetadata', () => {
      try { v.currentTime = Math.min(0.5, (isFinite(v.duration) ? v.duration : 1) / 3); } catch { finish({ w: v.videoWidth, h: v.videoHeight }); }
    });
    v.addEventListener('seeked', () => {
      const w = v.videoWidth, h = v.videoHeight;
      try {
        const s = Math.min(1, 720 / Math.max(w, h, 1));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * s));
        c.height = Math.max(1, Math.round(h * s));
        c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
        finish({ poster: c.toDataURL('image/jpeg', 0.8), w, h });
      } catch {
        finish({ w, h });
      }
    });
    v.addEventListener('error', () => finish({}));
    v.src = src;
  });
}
