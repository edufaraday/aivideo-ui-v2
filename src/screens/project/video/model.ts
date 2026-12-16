/* Pure helpers for the Video view: which versions and notes a viewer sees, and the edit data the timeline draws.
   No React here, so Share.tsx and the view agree on the same rules. */
import { sel } from '@/data/store';
import type { Note, Project, State, Stroke, Timeline, Version } from '@/data/types';

export type ViewMode = 'app' | 'share';

/** Drawings are stored in the note colour so they read the same in every theme and on every frame. */
export const NOTE_INK = '#FBE18B';

/** The version a timeline (or, for a project without timelines, the project) sent for review / had approved. */
export const reviewIdOf = (p: Project, tl?: Timeline) => (tl ? tl.reviewVersionId : p.reviewVersionId);
export const approvedIdOf = (p: Project, tl?: Timeline) => (tl ? tl.approvedVersionId : p.approvedVersionId);

/** Versions this viewer may play here. The review link never shows anything newer than the version sent for review;
    the studio previewing a video it hasn't sent yet sees it the way the client will once it's sent. */
export function versionsFor(s: State, p: Project, mode: ViewMode, tl?: Timeline): Version[] {
  const all = sel.visibleVersions(s, p.id, tl?.id);
  if (mode === 'app') return all;
  const reviewN = sel.version(s, reviewIdOf(p, tl))?.n;
  if (reviewN) return all.filter((v) => v.n <= reviewN);
  return s.viewer.role === 'studio' ? all : [];
}

/** The videos a review link shows. Clients and guests see the timelines sent for review; the studio previewing sees
    the same, or every timeline with a cut when nothing has been sent yet. */
export function shareTimelines(s: State, p: Project): Timeline[] {
  if (s.viewer.role !== 'studio') return sel.sharedTimelines(s, p.id);
  const all = sel.timelines(s, p.id);
  const sent = all.filter((t) => !!t.reviewVersionId);
  return sent.length ? sent : all.filter((t) => sel.versions(s, p.id, t.id).length > 0);
}

/* --- a project's videos in their folders --- */
export interface Group { name: string; items: Timeline[] }

/** Videos in their folders, in the order the project keeps them: a folder stands where its first video does, and
    videos in no folder come last, together (name ''). A project that uses no folders is that one nameless group. */
export function inFolders(tls: Timeline[]): Group[] {
  const groups: Group[] = [];
  const loose: Timeline[] = [];
  tls.forEach((t) => {
    if (!t.folder) { loose.push(t); return; }
    const g = groups.find((x) => x.name === t.folder);
    if (g) g.items.push(t); else groups.push({ name: t.folder, items: [t] });
  });
  if (loose.length) groups.push({ name: '', items: loose });
  return groups;
}

/** how many folders these videos really use */
export const folderCount = (groups: { name: string }[]) => groups.filter((g) => g.name).length;

/** The timeline the Editor shows: ?tl= when it belongs to the project (and the viewer may see it), otherwise the one a
    ?note= link points into, otherwise the first. Clients only ever land on timelines sent to them. */
export function pickTimeline(s: State, p: Project, tlParam: string | null, noteParam: string | null): Timeline | undefined {
  const studio = s.viewer.role === 'studio';
  const list = studio ? sel.timelines(s, p.id) : sel.sharedTimelines(s, p.id);
  const byParam = tlParam ? list.find((t) => t.id === tlParam) : undefined;
  if (byParam) return byParam;
  if (noteParam && !tlParam) {
    const n = s.notes.find((x) => x.id === noteParam && x.projectId === p.id);
    const tlId = n ? sel.version(s, n.versionId)?.timelineId : undefined;
    const t = tlId ? list.find((x) => x.id === tlId) : undefined;
    if (t) return t;
  }
  return list[0] ?? (studio ? undefined : sel.mainTimeline(s, p.id));
}

/** ?v= wins; otherwise the first preferred version that is visible; otherwise the newest. */
export function pickVersion(list: Version[], vParam: string | null, prefer?: string | (string | undefined)[]): Version | undefined {
  const n = Number(vParam);
  const ids = Array.isArray(prefer) ? prefer : [prefer];
  return (n ? list.find((v) => v.n === n) : undefined)
    ?? ids.map((id) => (id ? list.find((v) => v.id === id) : undefined)).find(Boolean)
    ?? list[list.length - 1];
}

/** The version this view plays. A link with ?note= and no ?v= opens the version the note is on; a review link
    otherwise opens the version sent for review. Share.tsx and VideoView use this so the bar and the player agree. */
export function chooseVersion(s: State, p: Project, mode: ViewMode, list: Version[], vParam: string | null, noteParam: string | null, tl?: Timeline): Version | undefined {
  const noteV = noteParam && !Number(vParam) ? s.notes.find((x) => x.id === noteParam && x.projectId === p.id)?.versionId : undefined;
  return pickVersion(list, vParam, [noteV, mode === 'share' ? reviewIdOf(p, tl) : undefined]);
}

export const isOpen = (n: Note) => n.status === 'open' || n.status === 'claude';

/** Notes on one version. The review link hides studio-only notes even from the studio. */
export function notesFor(s: State, p: Project, v: Version, mode: ViewMode): Note[] {
  return sel.notes(s, p.id, v.id).filter((n) => mode === 'app' || n.visibility === 'everyone');
}

/** Notes left on earlier versions that this version fixed: the loop closing. */
export function fixedIn(s: State, p: Project, v: Version, mode: ViewMode): Note[] {
  const studio = s.viewer.role === 'studio' && mode === 'app';
  return s.notes
    .filter((n) => n.projectId === p.id && n.fixedInVersionId === v.id && n.versionId !== v.id)
    .filter((n) => studio || n.visibility === 'everyone')
    .sort((a, b) => a.t - b.t);
}

export function aspectRatio(aspect: string): number {
  const [w, h] = aspect.split(':').map(Number);
  return w && h ? w / h : 16 / 9;
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function strokePoints(st: Stroke): string {
  return st.points.map(([x, y]) => `${x.toFixed(4)},${y.toFixed(4)}`).join(' ');
}

const f4 = (n: number) => (Math.round(n * 10000) / 10000).toString();

/** A smooth SVG path through the points: quadratic curves between midpoints, so finger strokes don't look jagged. */
export function strokePath(pts: [number, number][]): string {
  if (!pts.length) return '';
  if (pts.length < 3) return `M${pts.map(([x, y]) => `${f4(x)} ${f4(y)}`).join('L')}`;
  let d = `M${f4(pts[0][0])} ${f4(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${f4(x)} ${f4(y)} ${f4((x + nx) / 2)} ${f4((y + ny) / 2)}`;
  }
  const last = pts[pts.length - 1];
  return `${d}L${f4(last[0])} ${f4(last[1])}`;
}

/** Ramer–Douglas–Peucker: drop points that don't change the shape by more than eps (same units as the points). */
export function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy);
    let max = 0, idx = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = len < 1e-6 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > max) { max = d; idx = i; }
    }
    if (idx > 0 && max > eps) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/** Scroll a list so one of its rows is in view, without ever scrolling the page around it (scrollIntoView can). */
export function revealInList(list: HTMLElement, row: HTMLElement, smooth: boolean) {
  const lr = list.getBoundingClientRect();
  const rr = row.getBoundingClientRect();
  const pad = 12;
  let top: number | null = null;
  if (rr.height > lr.height - pad * 2 || rr.top < lr.top + pad) top = list.scrollTop + (rr.top - lr.top) - pad;
  else if (rr.bottom > lr.bottom - pad) top = list.scrollTop + (rr.bottom - lr.bottom) + pad;
  if (top !== null) list.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
}

/* ====================================================================================================
   Timeline data. A real edit would come from the render; here it is derived from the project so every
   project has a believable, stable timeline that lines up with its notes.
   ==================================================================================================== */

export type Clip = { start: number; end: number; name: string };
export type Caption = { start: number; end: number; text: string };

export function baseClips(p: Project, v: Version, dur: number): Clip[] {
  if (p.id === 'prj_money_lesson') {
    // v1 and v2 had the long 6-second intro that Laura's note asked to cut.
    const hookEnd = v.n >= 3 ? 3.2 : 6;
    const scenes: [number, number, string][] = [
      [0, hookEnd, 'Hook'], [hookEnd, 15, 'Fixed costs'], [15, 33, 'Price card'], [33, 50, 'Subscriptions'],
      [50, 62, 'Surprises'], [62, 75, 'Budget pie'], [75, 84, 'Salary'], [84, dur, 'Close'],
    ];
    return scenes.filter(([a]) => a < dur).map(([start, end, name]) => ({ start, end: Math.min(end, dur), name }));
  }
  const names: Record<string, string[]> = {
    ugc: ['Hook', 'Story', 'Product', 'End card'],
    ad: ['Hook', 'Line', 'Product', 'End card'],
    explainer: ['Intro', 'Idea', 'Example', 'Close'],
    music: ['Intro', 'Verse', 'Chorus', 'Outro'],
    podcast: ['Cold open', 'Topic', 'Takeaway', 'Outro'],
    concept: ['Open', 'Middle', 'Close'],
  };
  const list = names[p.kind] ?? ['Open', 'Middle', 'Close'];
  const four = dur >= 8 && list.length >= 4;
  const cuts = four ? [0, 0.18, 0.5, 0.8, 1] : [0, 0.3, 0.7, 1];
  const labels = four ? list.slice(0, 4) : [list[0], list[1], list[list.length - 1]];
  return labels.map((name, i) => ({ start: round1(cuts[i] * dur), end: i === labels.length - 1 ? dur : round1(cuts[i + 1] * dur), name }));
}

/** Split base clips at the blade cuts. The second half keeps the name with a counter so it stays findable. */
export function splitClips(base: Clip[], cuts: number[]): Clip[] {
  const sorted = [...cuts].sort((a, b) => a - b);
  const out: Clip[] = [];
  base.forEach((c) => {
    const inside = sorted.filter((t) => t > c.start + 0.05 && t < c.end - 0.05);
    const edges = [c.start, ...inside, c.end];
    for (let i = 0; i < edges.length - 1; i++) out.push({ start: edges[i], end: edges[i + 1], name: i === 0 ? c.name : `${c.name} · ${i + 1}` });
  });
  return out;
}

export function captionsFor(p: Project, v: Version, dur: number): Caption[] {
  const map: Record<string, [number, number, string][]> = {
    prj_money_lesson: [
      // v3 still brings the question in late; that's what Laura's 0:02 note is about.
      [v.n >= 3 ? 0.8 : 2.4, v.n >= 3 ? 3.1 : 5.8, 'Spent last month: $???'],
      [v.n >= 3 ? 3.4 : 6.2, 9, 'Fixed costs'],
      [16, 24.5, 'Car insurance · Internet · Phone'],
      [42, 48, '$17.99/mo'],
      [63, 70, 'Set a budget'],
      [76, 83, '$61,850'],
    ],
    prj_hub_ugc: [[0.3, 2.6, 'The family calendar'], [2.8, 6, 'lives in one head'], [8, 11.4, 'Family Hub'], [11.6, 14.8, 'From $79']],
    prj_safekids: [[0.2, 1.4, 'Independence'], [1.6, 6, 'without a screen attached'], [9, 12, 'Safe Kids'], [12.2, 14.8, 'From $79']],
    prj_spend: [[0.5, 3, 'The 24-hour rule'], [6, 9, 'Wait a day'], [11, 14.5, 'Then decide']],
  };
  return (map[p.id] ?? [])
    .filter(([a]) => a < dur)
    .map(([start, end, text]) => ({ start, end: Math.min(end, dur), text }));
}

/** The voice on a timeline: the Library voice named like the timeline (one video per speaker), else the project's. */
export function voiceName(s: State, p: Project, timelineId?: string): string {
  const voices = sel.library(s, 'voice', p.workspaceId);
  const tl = sel.timeline(s, timelineId);
  const named = tl ? voices.find((i) => tl.name.toLowerCase().includes(i.name.toLowerCase())) : undefined;
  return named?.name ?? voices.find((i) => i.usedIn.includes(p.id))?.name ?? 'Voice';
}

function round1(x: number) { return Math.round(x * 10) / 10; }

/* ---------- deterministic waveforms ---------- */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BASE_RATE = 20; // samples per second; coarser views take the max of each group so the shape never changes

export function waveSamples(kind: 'voice' | 'sound', dur: number, seed: number): number[] {
  const r = rng(seed * 7919 + (kind === 'voice' ? 13 : 101));
  const n = Math.max(1, Math.ceil(dur * BASE_RATE));
  const out = new Array<number>(n).fill(0);
  if (kind === 'voice') {
    let t = 0.35;
    while (t < dur) {
      const len = 1.4 + r() * 4.2;
      const gap = 0.25 + r() * 0.75;
      const a0 = Math.floor(t * BASE_RATE), a1 = Math.min(n, Math.floor((t + len) * BASE_RATE));
      for (let i = a0; i < a1; i++) {
        const k = (i - a0) / Math.max(1, a1 - a0);
        const env = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.35 + 0.65;
        const syll = 0.55 + 0.45 * Math.abs(Math.sin(i * 0.9 + r() * 2));
        out[i] = Math.min(1, (0.18 + r() * 0.62) * env * syll + 0.06);
      }
      for (let i = a1; i < Math.min(n, Math.floor((t + len + gap) * BASE_RATE)); i++) out[i] = 0.04 + r() * 0.03;
      t += len + gap;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const t = i / BASE_RATE;
      const fade = Math.min(1, t / 2, (dur - t) / 3);
      const beat = i % 10 === 0 ? 0.18 : 0;
      out[i] = Math.max(0.05, (0.34 + 0.12 * Math.sin(t * 0.7) + r() * 0.16 + beat) * Math.max(0, fade));
    }
  }
  return out;
}

/** One SVG path of bars in time units (viewBox 0 0 dur 1). `rate` bars per second. */
export function wavePath(samples: number[], rate: number): string {
  const group = Math.max(1, Math.round(BASE_RATE / rate));
  const w = (group / BASE_RATE) * 0.56;
  let d = '';
  for (let i = 0; i < samples.length; i += group) {
    let a = 0;
    for (let k = i; k < Math.min(samples.length, i + group); k++) a = Math.max(a, samples[k]);
    const h = Math.max(0.04, Math.min(0.96, a));
    d += `M${(i / BASE_RATE).toFixed(3)} ${((1 - h) / 2).toFixed(3)}h${w.toFixed(3)}v${h.toFixed(3)}h${(-w).toFixed(3)}z`;
  }
  return d;
}

/* ---------- small storage helpers (per viewer conveniences only) ---------- */
export function readLS(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
export function writeLS(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* private mode: fine */ }
}

export const prefersReducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};
