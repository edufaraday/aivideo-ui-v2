/* The composition of a timeline (data/types Composition): tracks of clips, and everything the Editor does to one.
   Every function here is pure and returns a new composition; the Editor keeps the history and the store keeps the
   result.

   Order of the tracks is the order on screen: text on top, then media (the first media track covers the ones
   under it; the last one is the main track, where the cut is), then audio.
   Clips on one track never overlap: putting one where another is pushes the later ones right. Taking one away
   leaves a gap, which one click closes. */
import { sel } from '@/data/store';
import type { Clip, ClipKind, Composition, Project, State, Timeline, Track, TrackKind, Version } from '@/data/types';
import type { TimelineAdd } from '@/shell/events';
import { baseClips, captionsFor, voiceName } from './model';

export const cid = (p = 'c') => `${p}_${Math.random().toString(36).slice(2, 9)}`;
export const r2 = (x: number) => Math.round(x * 100) / 100;
export const endOf = (c: Clip) => c.start + c.dur;
export const lenOf = (c: Composition): number => r2(Math.max(0, ...c.tracks.flatMap((t) => t.clips.map(endOf))));
export const isBlank = (c: Composition) => c.tracks.every((t) => !t.clips.length);
export const trackKind = (k: ClipKind): TrackKind => (k === 'audio' ? 'audio' : k === 'text' ? 'text' : 'media');
export const KIND_NAME: Record<TrackKind, string> = { text: 'Text', media: 'Media', audio: 'Audio' };
const ORDER: TrackKind[] = ['text', 'media', 'audio'];
/** the shortest a clip can be trimmed to */
export const MIN = 0.3;
export const EMPTY: Composition = { tracks: [] };

export const tracksOf = (c: Composition, kind: TrackKind) => c.tracks.filter((t) => t.kind === kind);
/** where the cut is: the lowest media track */
export const mainTrack = (c: Composition): Track | undefined => { const m = tracksOf(c, 'media'); return m[m.length - 1]; };
export const findClip = (c: Composition, id: string | null | undefined): { track: Track; clip: Clip } | undefined => {
  if (!id) return undefined;
  for (const track of c.tracks) { const clip = track.clips.find((x) => x.id === id); if (clip) return { track, clip }; }
  return undefined;
};
/** the clip a track shows at a moment */
export const clipAt = (t: Track, at: number): Clip | undefined => t.clips.find((c) => at >= c.start && at < endOf(c));
/** the clip a track really shows (or sounds) at a moment: a hidden track and a clip switched off show nothing */
export const liveAt = (t: Track, at: number): Clip | undefined => { if (t.hidden) return undefined; const c = clipAt(t, at); return c && !c.off ? c : undefined; };
/** the moments where the cut changes: the edges of the clips of the main track */
export const cutsOf = (c: Composition): number[] => {
  const t = mainTrack(c);
  const out = new Set<number>([0, lenOf(c)]);
  t?.clips.forEach((x) => { out.add(r2(x.start)); out.add(r2(endOf(x))); });
  return [...out].sort((a, b) => a - b);
};

const copy = (c: Composition): Composition => ({ tracks: c.tracks.map((t) => ({ ...t, clips: t.clips.map((x) => ({ ...x })) })) });
/** tracks in their order, without the ones that hold nothing */
const tidy = (c: Composition): Composition => ({
  tracks: ORDER.flatMap((k) => c.tracks.filter((t) => t.kind === k && t.clips.length)).map((t) => ({ ...t, clips: [...t.clips].sort((a, b) => a.start - b.start) })),
});

/** Clips on a track never overlap: walking left to right, a clip that starts before the one before it ends moves
    right. `first` wins a tie, so a clip put exactly where another starts lands before it. */
function settle(t: Track, first?: string) {
  t.clips.sort((a, b) => a.start - b.start || (a.id === first ? -1 : b.id === first ? 1 : 0));
  let edge = 0;
  t.clips.forEach((c) => { if (c.start < edge - 1e-6) c.start = r2(edge); c.start = Math.max(0, r2(c.start)); edge = endOf(c); });
}

/* ---------- reading a composition out of what exists ---------- */
/** the lesson's titles are part of its pictures: its captions are not text clips */
const DRAWN_IN = new Set(['prj_money_lesson']);

/** What a render was made from. A render the Editor made carries it; an older one is read from the project: its
    scenes as clips cut from the render's file, its captions as text, its sound as one clip on an audio track. */
export function compFromRender(s: State, p: Project, tl: Timeline | undefined, v: Version): Composition {
  if (v.comp) return v.comp;
  const dur = v.duration;
  const sound = dur > 6; // the short generated clips are silent
  const media: Track = {
    id: 'tr_main', kind: 'media',
    clips: baseClips(p, v, dur).map((c, i) => ({ id: `c_${v.id}_${i}`, kind: 'video' as const, label: c.name, start: c.start, dur: r2(c.end - c.start), src: v.src, poster: v.poster, in: c.start, max: dur, mute: sound || undefined })),
  };
  const caps = DRAWN_IN.has(p.id) ? [] : captionsFor(p, v, dur);
  const tracks: Track[] = [];
  if (caps.length) tracks.push({ id: 'tr_text', kind: 'text', clips: caps.map((c, i) => ({ id: `t_${v.id}_${i}`, kind: 'text' as const, label: c.text, start: c.start, dur: r2(c.end - c.start), style: 'caption' })) });
  tracks.push(media);
  if (sound) tracks.push({ id: 'tr_voice', kind: 'audio', clips: [{ id: `a_${v.id}`, kind: 'audio', label: voiceName(s, p, tl?.id), start: 0, dur, src: v.src, in: 0, max: dur, style: 'voice' }] });
  return { tracks };
}

const derived = new Map<string, Composition>();
/** The composition of a timeline: what the Editor last left there, else what its latest render was made from. */
export function compOf(s: State, p: Project, tl: Timeline | undefined): Composition {
  if (!tl) return EMPTY;
  const kept = s.comps?.[tl.id];
  if (kept) return kept;
  const v = sel.latest(s, p.id, tl.id);
  if (!v) return EMPTY;
  const key = `${tl.id}:${v.id}`;
  let c = derived.get(key);
  if (!c) { c = compFromRender(s, p, tl, v); derived.set(key, c); }
  return c;
}

/* ---------- putting things in ---------- */
export type NewClip = Omit<Clip, 'id' | 'start'>;
const PICTURE = /\.(png|jpe?g|webp|gif|avif|svg)(\?|#|$)/i;

/** What the Media Panel hands over (TIMELINE_ADD), as a clip. Transitions and effects without footage are not
    clips: they are put on the clip at the playhead (see `addAt`). */
export function clipFromAdd(a: TimelineAdd): NewClip | null {
  switch (a.lane) {
    case 'video': {
      const picture = !a.src || a.poster === a.src || PICTURE.test(a.src);
      return { kind: picture ? 'image' : 'video', label: a.label, src: a.src, poster: a.poster, dur: a.duration ?? (picture ? 4 : 5), max: picture ? undefined : a.duration };
    }
    case 'text': return { kind: 'text', label: a.label, style: a.style ?? 'title', dur: a.duration ?? 3 };
    case 'captions': return { kind: 'text', label: a.label, style: `captions ${a.style}`, dur: 0 };
    case 'voice': case 'music': return { kind: 'audio', label: a.label, src: a.src, dur: a.duration ?? 5, max: a.src ? a.duration : undefined, style: a.lane === 'voice' ? 'voice' : 'sound' };
    case 'effect': return a.src ? { kind: 'video', label: a.label, src: a.src, dur: 3.8, max: 3.8, fx: a.label, mute: true } : null;
    default: return null;
  }
}

function newTrack(c: Composition, kind: TrackKind): Track {
  const t: Track = { id: cid('tr'), kind, clips: [] };
  // a new text or media track goes on top of its kind (it covers what is under it); a new audio track goes under
  const at = kind === 'audio' ? c.tracks.length : c.tracks.findIndex((x) => ORDER.indexOf(x.kind) >= ORDER.indexOf(kind));
  c.tracks.splice(at < 0 ? c.tracks.length : at, 0, t);
  return t;
}

const free = (t: Track, start: number, dur: number, but?: string) => !t.clips.some((c) => c.id !== but && c.start < start + dur - 1e-6 && endOf(c) > start + 1e-6);

/** Where on a track a clip dropped at `at` goes: where it was dropped if nothing is there; before the clip it was
    dropped on if that was its first half, after it otherwise. */
function slot(t: Track, at: number, but?: string): number {
  const on = t.clips.find((c) => c.id !== but && at > c.start && at < endOf(c));
  if (!on) return Math.max(0, r2(at));
  return at < on.start + on.dur / 2 ? on.start : r2(endOf(on));
}

export type Target = { track: string } | { fresh: TrackKind };

/** Put a clip on a track (or on a new one) at a moment. Returns the composition and the clip's id. */
export function putClip(comp: Composition, clip: NewClip, target: Target, at: number): { comp: Composition; id: string } {
  const c = copy(comp);
  const kind = trackKind(clip.kind);
  let t = 'track' in target ? c.tracks.find((x) => x.id === target.track && x.kind === kind) : undefined;
  if (!t) t = newTrack(c, kind);
  const id = cid();
  t.clips.push({ ...clip, id, start: slot(t, at) });
  settle(t, id);
  return { comp: tidy(c), id };
}

/** Put a clip at the playhead, the way a click in the Media Panel or a drop on the player does: footage goes into
    the cut at that moment (the clip under the playhead is split around it, and what follows moves right); sound and
    text take the first track of their kind that is free there, or a new one. */
export function addAt(comp: Composition, clip: NewClip, at: number): { comp: Composition; id: string } {
  const c = copy(comp);
  const kind = trackKind(clip.kind);
  const id = cid();
  if (clip.style?.startsWith('captions')) {
    // captions run under the whole video, on a text track of their own
    const t = newTrack(c, 'text');
    t.clips.push({ ...clip, id, start: 0, dur: Math.max(3, lenOf(comp)) });
    return { comp: tidy(c), id };
  }
  if (kind === 'media' && !clip.fx) {
    const t = mainTrack(c) ?? newTrack(c, 'media');
    const on = t.clips.find((x) => at > x.start + 0.1 && at < endOf(x) - 0.1);
    if (on) {
      const rest: Clip = { ...on, id: cid(), start: r2(at), dur: r2(endOf(on) - at), in: on.kind === 'video' ? r2((on.in ?? 0) + (at - on.start)) : on.in, tr: undefined };
      on.dur = r2(at - on.start);
      t.clips.push(rest);
    }
    const start = on ? r2(at) : slot(t, at);
    t.clips.push({ ...clip, id, start });
    settle(t, id);
    return { comp: tidy(c), id };
  }
  const t = tracksOf(c, kind).find((x) => (kind === 'media' ? x !== mainTrack(c) : true) && free(x, at, clip.dur)) ?? newTrack(c, kind);
  t.clips.push({ ...clip, id, start: Math.max(0, r2(at)) });
  settle(t, id);
  return { comp: tidy(c), id };
}

/** A transition or an effect from the Media Panel: on the clip of the cut that is under the playhead. */
export function mark(comp: Composition, what: 'tr' | 'fx', name: string, at: number): { comp: Composition; id: string } | null {
  const c = copy(comp);
  const t = mainTrack(c);
  const clip = t ? clipAt(t, at) ?? t.clips[t.clips.length - 1] : undefined;
  if (!clip) return null;
  clip[what] = name;
  return { comp: c, id: clip.id };
}

/* ---------- moving, trimming, cutting ---------- */
export function moveClip(comp: Composition, id: string, target: Target, at: number): Composition {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return comp;
  const kind = hit.track.kind;
  hit.track.clips = hit.track.clips.filter((x) => x.id !== id);
  let t = 'track' in target ? c.tracks.find((x) => x.id === target.track && x.kind === kind) : undefined;
  if (!t) t = newTrack(c, kind);
  hit.clip.start = slot(t, at, id);
  t.clips.push(hit.clip);
  settle(t, id);
  return tidy(c);
}

/** Drag an edge. The start cannot pass the clip before it or the start of its source; the end cannot pass the clip
    after it or the end of its source. */
export function trimClip(comp: Composition, id: string, edge: 'l' | 'r', at: number): Composition {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return comp;
  const { track, clip } = hit;
  const i = track.clips.indexOf(clip);
  const prev = track.clips[i - 1], next = track.clips[i + 1];
  const timed = clip.kind === 'video' || clip.kind === 'audio';
  if (edge === 'l') {
    const lo = Math.max(prev ? endOf(prev) : 0, timed ? clip.start - (clip.in ?? 0) : 0);
    const start = Math.min(Math.max(at, lo), endOf(clip) - MIN);
    const d = start - clip.start;
    if (timed) clip.in = r2((clip.in ?? 0) + d);
    clip.dur = r2(clip.dur - d); clip.start = r2(start);
  } else {
    const hi = Math.min(next ? next.start : Infinity, timed && clip.max ? clip.start + clip.max - (clip.in ?? 0) : Infinity);
    clip.dur = r2(Math.max(MIN, Math.min(at, hi) - clip.start));
  }
  return c;
}

export function splitClip(comp: Composition, id: string, at: number): Composition {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return comp;
  const { track, clip } = hit;
  if (at <= clip.start + MIN / 2 || at >= endOf(clip) - MIN / 2) return comp;
  const timed = clip.kind === 'video' || clip.kind === 'audio';
  track.clips.push({ ...clip, id: cid(), start: r2(at), dur: r2(endOf(clip) - at), in: timed ? r2((clip.in ?? 0) + (at - clip.start)) : clip.in, tr: undefined });
  clip.dur = r2(at - clip.start);
  return tidy(c);
}

export function removeClip(comp: Composition, id: string): Composition {
  const c = copy(comp);
  c.tracks.forEach((t) => { t.clips = t.clips.filter((x) => x.id !== id); });
  return tidy(c);
}

export function patchClip(comp: Composition, id: string, patch: Partial<Clip>): Composition {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return comp;
  Object.assign(hit.clip, patch);
  return c;
}
export function patchTrack(comp: Composition, id: string, patch: Partial<Pick<Track, 'hidden' | 'locked'>>): Composition {
  const c = copy(comp);
  const t = c.tracks.find((x) => x.id === id); if (!t) return comp;
  Object.assign(t, patch);
  return c;
}
/** The same clip once more, right behind itself. On the cut what follows moves right; elsewhere it takes the next
    free place. */
export function dupClip(comp: Composition, id: string): { comp: Composition; id: string } | null {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return null;
  const { track, clip } = hit;
  const twin: Clip = { ...clip, id: cid(), start: r2(endOf(clip)), tr: undefined };
  track.clips.push(twin);
  settle(track, twin.id);
  return { comp: tidy(c), id: twin.id };
}

/* ---------- gaps ---------- */
export type Gap = { track: string; start: number; end: number };
/** The empty stretches of a track: between two clips on any track, and before the first clip of the cut. */
export function gapsOf(c: Composition, t: Track): Gap[] {
  const out: Gap[] = [];
  let edge = t === mainTrack(c) ? 0 : t.clips[0]?.start ?? 0;
  t.clips.forEach((x) => { if (x.start - edge > 0.05) out.push({ track: t.id, start: edge, end: x.start }); edge = endOf(x); });
  return out;
}
/** Close one gap: everything after it on that track moves left by its length. */
export function closeGap(comp: Composition, g: Gap): Composition {
  const c = copy(comp);
  const t = c.tracks.find((x) => x.id === g.track); if (!t) return comp;
  const d = g.end - g.start;
  t.clips.forEach((x) => { if (x.start >= g.end - 1e-6) x.start = r2(x.start - d); });
  return c;
}
/** Close every gap in the cut (the main track). */
export function closeGaps(comp: Composition): Composition {
  const c = copy(comp);
  const t = mainTrack(c); if (!t) return comp;
  let edge = 0;
  t.clips.forEach((x) => { x.start = r2(edge); edge = endOf(x); });
  return c;
}
export const cutGaps = (c: Composition): number => { const t = mainTrack(c); return t ? gapsOf(c, t).length : 0; };

/** The moments worth snapping to while dragging: the start, the ends of every other clip, the playhead. */
export function snaps(c: Composition, but: string | null, playhead: number): number[] {
  const out = [0, playhead];
  c.tracks.forEach((t) => t.clips.forEach((x) => { if (x.id !== but) out.push(x.start, endOf(x)); }));
  return out;
}
export function snapTo(x: number, points: number[], within: number): number {
  let best = x, d = within;
  points.forEach((p) => { const k = Math.abs(p - x); if (k < d) { d = k; best = p; } });
  return best;
}

/** A clip whose real length was not known when it was put down: give it that length. What stood right behind it
    stays right behind it. */
export function fitClip(comp: Composition, id: string, dur: number): Composition {
  const c = copy(comp);
  const hit = findClip(c, id); if (!hit) return comp;
  const { track, clip } = hit;
  const d = dur - clip.dur;
  let edge = endOf(clip);
  clip.dur = r2(dur); clip.max = r2(dur);
  if (d < 0) {
    [...track.clips].sort((a, b) => a.start - b.start).forEach((x) => {
      if (x === clip || x.start < edge - 0.02) return;
      if (Math.abs(x.start - edge) < 0.03) { edge = endOf(x); x.start = r2(x.start + d); } else edge = Infinity;
    });
  }
  settle(track, id);
  return c;
}

/** Where a clip would land on a track if it were let go at `at` (the ghost the timeline draws while dragging). */
export function landing(comp: Composition, target: Target, at: number, but?: string): number {
  const t = 'track' in target ? comp.tracks.find((x) => x.id === target.track) : undefined;
  return t ? slot(t, at, but) : Math.max(0, r2(at));
}
