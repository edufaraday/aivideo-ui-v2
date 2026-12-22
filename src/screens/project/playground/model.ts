/* Playground model: what can be generated, what it costs, how takes are laid out, and the small helpers the grid,
   the console and the viewer share. No React state lives here. */
import { useSyncExternalStore } from 'react';
import { sel } from '@/data/store';
import type { Aspect, Generation, GenKind, LibraryKind, Project, State } from '@/data/types';

/* ---------- what you can make ---------- */
export type ConKind = 'video' | 'image' | 'voice';
export const CON_KINDS: { value: ConKind; label: string; icon: string; noun: [string, string] }[] = [
  { value: 'video', label: 'Video', icon: 'film', noun: ['video', 'videos'] },
  { value: 'image', label: 'Image', icon: 'image', noun: ['image', 'images'] },
  { value: 'voice', label: 'Voice', icon: 'voice', noun: ['voice take', 'voice takes'] },
];
export const conKindMeta = (k: ConKind) => CON_KINDS.find((x) => x.value === k) ?? CON_KINDS[0];
export const genKindOf = (k: ConKind): GenKind => (k === 'video' ? 'video' : k === 'image' ? 'image' : 'audio');

export const VOICE_PREFIX = 'AIVideo Voice · ';
export const conKindOf = (g: Pick<Generation, 'kind' | 'model'>): ConKind => (g.kind === 'audio' ? 'voice' : g.kind);
/** Sound that isn't a voice take (older seeded tracks). The Playground no longer makes or shows it. */
export const isRetiredSound = (g: Pick<Generation, 'kind' | 'model'>) => g.kind === 'audio' && !g.model.startsWith(VOICE_PREFIX);

export type ModelDef = { name: string; cost: number };
/** Credits per take at 5 s and 768P. Voices cost the same whichever voice reads the line. */
export const MODELS: Record<'video' | 'image', ModelDef[]> = {
  video: [{ name: 'H3 Max', cost: 50 }, { name: 'Kling 4.0', cost: 40 }, { name: 'Veo 3.1', cost: 80 }, { name: 'Seedance 2.5', cost: 30 }],
  image: [{ name: 'Nano Banana Pro', cost: 8 }, { name: 'GPT Image 2.5', cost: 10 }, { name: 'Seedream 5.0', cost: 6 }],
};
export const VOICE_COST = 4;
export const LENGTHS = ['5', '8', '10'] as const;
export type Len = (typeof LENGTHS)[number];
export const RESOLUTIONS = ['768P', '1080P'] as const;
export type Res = (typeof RESOLUTIONS)[number];
export const ASPECTS: Aspect[] = ['9:16', '16:9', '1:1', '4:5'];
export const MAX_COUNT = 8;

export function costOf(kind: ConKind, model: string, len: Len, res: Res): number {
  if (kind === 'voice') return VOICE_COST;
  const list = MODELS[kind];
  const base = (list.find((m) => m.name === model) ?? list[0]).cost;
  const lf = kind === 'video' ? Number(len) / 5 : 1;
  const rf = res === '1080P' ? 1.5 : 1;
  return Math.round(base * lf * rf);
}

/** "AIVideo Voice · Narrator" reads as "Voice · Narrator" in tight places. */
export const modelLabel = (m: string) => m.replace(/^AIVideo /, '');

/* ---------- who made it ---------- */
export type Maker = { name: string; kind: 'person' | 'ava' | 'claude' };
export function makerOf(s: State, by: string): Maker {
  if (by === 'ava') return { name: 'AVA', kind: 'ava' };
  if (by === 'claude') return { name: 'Claude', kind: 'claude' };
  return { name: sel.person(s, by).short, kind: 'person' };
}

/* ---------- shape ---------- */
/** height ÷ width */
export const ratioOf = (a: Aspect) => (a === '9:16' ? 16 / 9 : a === '16:9' ? 9 / 16 : a === '4:5' ? 5 / 4 : a === '4:3' ? 3 / 4 : a === '3:4' ? 4 / 3 : a === '21:9' ? 9 / 21 : 1);
/** images always come back square; video keeps the shape it was asked for */
export const mediaRatio = (g: Pick<Generation, 'kind' | 'aspect'>) => (g.kind === 'image' ? 1 : ratioOf(g.aspect));

/* ---------- naming ---------- */
const REF_RE = /\s*References: ([^]+?)\.$/;
/** Attached references travel at the end of the prompt, the way the model receives them. */
export function splitRefs(prompt: string): { text: string; refs: string[] } {
  const m = prompt.match(REF_RE);
  if (!m) return { text: prompt, refs: [] };
  return { text: prompt.slice(0, m.index).trim(), refs: m[1].split(',').map((x) => x.trim()).filter(Boolean) };
}
export function joinRefs(text: string, names: string[]): string {
  const t = text.trim();
  if (!names.length) return t;
  return `${t.replace(/[.\s]+$/, '')}. References: ${names.join(', ')}.`;
}

/** A Library-ready name from a prompt: its first phrase, four or five words. */
export function shortName(prompt: string, max = 5): string {
  const clean = splitRefs(prompt).text.replace(/^(hook test|title card|end card|motion test)\s*:\s*/i, '').replace(/[“”"]/g, '');
  const first = clean.split(/[.,;:!?(—–]/)[0].trim();
  const words = first.split(/\s+/).filter(Boolean);
  const name = words.slice(0, max).join(' ');
  return name ? name[0].toUpperCase() + name.slice(1) : 'Untitled take';
}

export function fileName(g: Generation): string {
  const ext = (g.src.split('?')[0].match(/\.([a-z0-9]+)$/i)?.[1] ?? (g.kind === 'video' ? 'mp4' : g.kind === 'audio' ? 'mp3' : 'jpg')).toLowerCase();
  const slug = shortName(g.prompt).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || g.id;
  return `${slug}.${ext}`;
}

/** Which Library shelves a take can live on. */
export function saveKinds(g: Pick<Generation, 'kind' | 'model'>): LibraryKind[] {
  if (g.kind === 'audio') return conKindOf(g) === 'voice' ? ['voice'] : ['brand'];
  if (g.kind === 'video') return ['style', 'character', 'product'];
  return ['style', 'product', 'character', 'brand'];
}

export function download(g: Generation) {
  const a = document.createElement('a');
  a.href = g.src;
  a.download = fileName(g);
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ---------- starting points from the brief ---------- */
export type Starter = { kind: ConKind; prompt: string };

function used(s: State, p: Project, k: LibraryKind): string[] {
  const all = sel.library(s, k, p.workspaceId);
  const inProject = all.filter((i) => i.usedIn.includes(p.id)).map((i) => i.name);
  return inProject.length ? inProject : [];
}
const styled = (style: string | undefined, fallback: string) => (style ? `${style} style` : fallback);

/** What a title is about: "Money lesson: Fixed costs" → "Fixed costs", "Spend smarter: host explainer" → "Spend smarter". */
const FORMAT_WORDS = /\b(explainer|ugc|hooks?|ads?|key art|campaign|effects|directions|tests?|cut|cuts)\b/i;
export function topicOf(title: string): string {
  const i = title.indexOf(':');
  if (i < 0) return title.trim();
  const before = title.slice(0, i).trim(), after = title.slice(i + 1).trim();
  return FORMAT_WORDS.test(after) ? before : after || before;
}

/** The brief's first real sentence, as a shot: "Jordan talks to camera about the family calendar living in one parent’s head".
    Stops at a colon or bracket, skips one-word labels ("Internal."), and ends on a whole phrase. */
export function briefLine(brief: string, maxWords = 14): string {
  const sentences = brief.split(/(?<=[.!?])\s+/).map((x) => x.split(/[:;(]/)[0].replace(/[.!?\s]+$/, '').trim());
  const line = sentences.find((x) => x.split(/\s+/).length >= 4) ?? '';
  const words = line.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return line;
  const cut = words.slice(0, maxWords).join(' ');
  const comma = cut.lastIndexOf(',');
  return comma > 20 ? cut.slice(0, comma) : cut;
}

/** Three prompts written from the brief and what the project already uses: its styles, products and characters. */
export function starters(s: State, p: Project): Starter[] {
  const [style1, style2] = used(s, p, 'style');
  const [product1, product2] = used(s, p, 'product');
  const [char1] = used(s, p, 'character');
  const title = topicOf(p.title);
  switch (p.kind) {
    case 'explainer':
      return [
        { kind: 'video', prompt: `Title card for “${title}”, ${styled(style1, 'clean and bright')}, slow push-in` },
        { kind: 'image', prompt: `Three everyday objects from the brief as a still life, ${styled(style1, 'soft light')}` },
        { kind: 'voice', prompt: `${title}. Here’s the short version.` },
      ];
    case 'ugc':
      return [
        { kind: 'video', prompt: `${char1 ?? 'A creator'} talks to camera in a bright room, handheld, natural light` },
        { kind: 'video', prompt: `Close-up of ${product1 ?? 'the product'} on a counter, morning light, slow orbit` },
        { kind: 'image', prompt: `End card: ${product1 ?? 'the product'} centred, logo on the frame, space for the price` },
      ];
    case 'ad':
      return [
        { kind: 'video', prompt: `Hook: ${char1 ?? 'someone'} looks straight into the lens and says the first line, quick push-in` },
        { kind: 'video', prompt: `${product1 ?? 'The product'} in a hand, slow turn, shallow depth of field` },
        { kind: 'image', prompt: `Paid social static: ${product1 ?? 'the product'}, space for the headline at the top` },
      ];
    case 'music':
    case 'podcast':
      return [
        { kind: 'voice', prompt: `Welcome back. Today: ${title}.` },
        { kind: 'voice', prompt: 'One thing to remember before you start.' },
        { kind: 'image', prompt: `Cover art for “${title}”, one bold shape, lots of space` },
      ];
    default: {
      const line = briefLine(p.brief);
      return [
        { kind: 'image', prompt: product1 ? `${product1} as the hero of the frame, ${styled(style1, 'soft studio light')}, room for a headline` : `Key art for “${line || title}”, one hero object, soft studio light, room for a headline` },
        { kind: 'image', prompt: `${product2 ?? product1 ?? 'The product'} in a real hand, ${styled(style2, 'warm natural light')}` },
        { kind: 'video', prompt: `Motion test: ${product1 ?? 'the hero object'} turns slowly, ${styled(style1, 'soft backdrop')}, 5 seconds` },
      ];
    }
  }
}

/** "Surprise me": a prompt for the kind in the console, written from the brief and the Library items the project uses. */
export function surprise(s: State, p: Project, kind: ConKind, current: string): string {
  const styles = used(s, p, 'style');
  const products = used(s, p, 'product');
  const chars = used(s, p, 'character');
  const pick = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];
  const style = pick(styles), product = pick(products), char = pick(chars);
  const line = briefLine(p.brief);
  const topic = topicOf(p.title);
  const pool: Record<ConKind, string[]> = {
    video: [
      ...(line ? [`${line}, ${styled(style, 'natural light')}, slow push-in`, `B-roll for “${line}”, ${styled(style, 'clean light')}, 5 seconds`] : []),
      `${char ?? 'A presenter'} turns to camera and smiles, ${styled(style, 'soft daylight')}, slow push-in`,
      `${product ?? 'The product'} turns slowly on a plain backdrop, ${styled(style, 'clean light')}, 5 seconds`,
      `Hands set ${product ?? 'the product'} down on a kitchen counter, top-down, gentle shadow`,
      `Calendar pages flip fast, then settle on today, ${styled(style, 'pastel palette')}`,
      `Slow dolly past a desk with a phone, a notebook and a coffee, ${styled(style, 'warm morning light')}`,
    ],
    image: [
      ...(line ? [`A still for “${line}”, ${styled(style, 'soft light')}, room for a headline`] : []),
      `${product ?? 'The product'} on a seamless backdrop, ${styled(style, 'soft studio light')}, centred`,
      `Flat lay of everyday objects from the brief, ${styled(style, 'top-down, soft shadows')}`,
      `${char ?? 'A parent and a teen'} at a kitchen table, ${styled(style, 'natural light')}, room for a headline`,
    ],
    voice: [`${topic}. Here’s the short version.`, `${product ? product + '. ' : ''}Try it for thirty days.`, 'One thing to remember before you start.', 'Let’s keep this simple.'],
  };
  const options = pool[kind].filter((x) => x && x !== current);
  return pick(options) ?? pool[kind][0];
}

/* ---------- waveform (drawn, not decoded: it only has to look like the sound) ---------- */
function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function waveBars(seed: string, n: number, kind: ConKind | 'sound'): number[] {
  let x = hash(seed) || 1;
  const rnd = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 1000) / 1000; };
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // speech comes in phrases with gaps; anything else is a steadier bed
    const env = kind === 'voice' ? Math.max(0.08, Math.abs(Math.sin(t * Math.PI * (3 + (hash(seed) % 3))))) : 0.55 + 0.35 * Math.sin(t * Math.PI * 2.2 + 1);
    const v = env * (0.35 + 0.65 * rnd());
    out.push(Math.max(0.06, Math.min(1, v)));
  }
  return out;
}

/* ---------- small platform hooks ---------- */
function mq(query: string) {
  const sub = (f: () => void) => {
    const m = window.matchMedia(query);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  };
  const get = () => window.matchMedia(query).matches;
  return () => useSyncExternalStore(sub, get, () => false);
}
/** Phones get the bottom-docked console, two columns and swipeable viewer. */
export const usePhone = mq('(max-width: 760px)');
/** Touch screens have no hover: actions that hide behind hover stay visible there. */
export const useNoHover = mq('(hover: none)');
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch { return fallback; }
}
export function writeLS(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}

/** Is the keyboard event aimed at something you type into? */
export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};
