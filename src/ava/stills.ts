/* Stills: the picture of a moment.

   A conversation about video talks about moments, and a moment is a picture. This file finds what a timeline shows
   at a time (the clip under the playhead and where in its file that is), and draws that frame once: a quiet <video>
   per file seeks there, the frame is copied onto a canvas and kept as a small JPEG. Every still in a conversation
   comes from here, so a thread full of moments holds no playing video until one is asked for. */
import { useEffect, useState } from 'react';
import { getLocation } from '@/app/router';
import { fmtTime, getState, sel } from '@/data/store';
import type { Clip, Composition, MomentRef, Project, State, Timeline, Version } from '@/data/types';
import { clipAt, compFromRender, compOf, lenOf, mainTrack } from '@/screens/project/video/comp';
import { editor, type Clock } from '@/screens/project/video/clock';
import { arOf } from '@/screens/project/media/frame';

/** What a moment is, worked out: the video it belongs to, the cut it is read from, and the picture at that time. */
export interface Spot {
  project: Project;
  timeline?: Timeline;
  /** the render it is a moment of, when it names one; else the latest, if there is one */
  version?: Version;
  comp: Composition;
  len: number;
  /** width ÷ height of the video */
  ar: number;
  /** its pictures were cut to fill that shape (else footage of another shape sits whole inside it) */
  fill?: boolean;
  clip?: Clip;
  /** the file and the second in it that shows this moment (footage), or the picture itself */
  src?: string;
  time: number;
  img?: string;
  /** shown until the real frame is drawn */
  poster?: string;
}

export function spotOf(s: State, at: MomentRef): Spot | null {
  const project = sel.project(s, at.projectId);
  if (!project) return null;
  const version = sel.version(s, at.versionId);
  const timeline = sel.timeline(s, version?.timelineId ?? at.tl) ?? sel.mainTimeline(s, project.id);
  const latest = timeline ? sel.latest(s, project.id, timeline.id) : undefined;
  const comp = version ? compFromRender(s, project, timeline, version) : compOf(s, project, timeline);
  const len = lenOf(comp) || version?.duration || latest?.duration || 0;
  const t = Math.max(0, Math.min(at.t, Math.max(0, len - 0.05)));
  const main = mainTrack(comp);
  const clip = main ? clipAt(main, t) ?? main.clips.find((c) => c.start >= t) ?? main.clips[main.clips.length - 1] : undefined;
  // a moment of a render has the render's own dimensions; a moment of the cut has the timeline's, as they are now
  const ar = arOf((at.versionId ? version?.aspect : undefined) ?? timeline?.aspect ?? project.aspect);
  const fill = at.versionId && version?.aspect ? version.fill : timeline?.fill;
  const poster = clip?.poster ?? version?.poster ?? latest?.poster ?? project.poster;
  if (clip?.kind === 'video' && clip.src) return { project, timeline, version: version ?? latest, comp, len, ar, fill, clip, src: clip.src, time: (clip.in ?? 0) + Math.max(0, t - clip.start), poster };
  if (clip?.src) return { project, timeline, version: version ?? latest, comp, len, ar, fill, clip, img: clip.src, time: 0, poster: clip.src };
  // nothing cut yet: the render's own file, if there is one
  const v = version ?? latest;
  return { project, timeline, version: v, comp, len, ar, fill, clip, src: v?.src || undefined, time: t, poster };
}

/** "0:14", or "0:14–0:18" for a stretch */
export const momentText = (at: { t: number; tEnd?: number }) => (at.tEnd !== undefined && at.tEnd > at.t + 0.05 ? `${fmtTime(at.t)}–${fmtTime(at.tEnd)}` : fmtTime(at.t));
/** which video a moment belongs to, in a few words: "Main lesson · v3" */
export function momentWhere(sp: Spot, at: MomentRef, withProject = false): string {
  const many = sel.timelines(getState(), sp.project.id).length > 1;
  const parts = [withProject ? sp.project.title : '', many || !withProject ? sp.timeline?.name ?? '' : '', at.versionId && sp.version ? `v${sp.version.n}` : ''];
  return parts.filter(Boolean).join(' · ');
}

/* ---------- drawing a frame ---------- */
const cache = new Map<string, string>();
const waiting = new Map<string, Promise<string | null>>();
type Deck = { el: HTMLVideoElement; chain: Promise<unknown>; used: number };
const decks = new Map<string, Deck>();
const MAX_DECKS = 4;
const keyOf = (src: string, time: number) => `${src}@${time.toFixed(1)}`;

function deckFor(src: string): Deck {
  let d = decks.get(src);
  if (!d) {
    if (decks.size >= MAX_DECKS) {
      const old = [...decks.entries()].sort((a, b) => a[1].used - b[1].used)[0];
      if (old) { old[1].el.removeAttribute('src'); old[1].el.load(); decks.delete(old[0]); }
    }
    const el = document.createElement('video');
    el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = src;
    d = { el, chain: Promise.resolve(), used: 0 };
    decks.set(src, d);
  }
  d.used = performance.now();
  return d;
}

const once = (el: HTMLVideoElement, ev: string, ms: number) => new Promise<boolean>((done) => {
  const ok = () => { window.clearTimeout(timer); done(true); };
  const timer = window.setTimeout(() => { el.removeEventListener(ev, ok); done(false); }, ms);
  el.addEventListener(ev, ok, { once: true });
});

async function draw(d: Deck, time: number, h: number): Promise<string | null> {
  const el = d.el;
  if (el.readyState < 1 && !(await once(el, 'loadedmetadata', 6000))) return null;
  const want = Math.max(0, Math.min(time, (el.duration || time + 1) - 0.05));
  if (Math.abs(el.currentTime - want) > 0.03 || el.readyState < 2) {
    const seeked = once(el, 'seeked', 4000);
    try { el.currentTime = want; } catch { return null; }
    if (!(await seeked) && el.readyState < 2) return null;
  }
  if (el.readyState < 2 && !(await once(el, 'loadeddata', 3000))) return null;
  if (!el.videoWidth || !el.videoHeight) return null;
  const c = document.createElement('canvas');
  c.height = h; c.width = Math.max(1, Math.round((h * el.videoWidth) / el.videoHeight));
  const g = c.getContext('2d');
  if (!g) return null;
  try { g.drawImage(el, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.78); } catch { return null; }
}

/** The frame of a file at a second, as a small picture. Drawn once; asked again, it is there at once. */
export function frameOf(src: string, time: number, h = 360): Promise<string | null> {
  const key = keyOf(src, time);
  const have = cache.get(key);
  if (have) return Promise.resolve(have);
  let p = waiting.get(key);
  if (!p) {
    const d = deckFor(src);
    p = d.chain.then(() => draw(d, time, h)).then((url) => { waiting.delete(key); if (url) cache.set(key, url); return url; }, () => { waiting.delete(key); return null; });
    d.chain = p;
    waiting.set(key, p);
  }
  return p;
}

/** The picture of a moment: its poster at once, its real frame as soon as that is drawn. */
export function useStill(sp: Spot | null, kept?: string): string | undefined {
  const src = sp?.src, time = sp?.time ?? 0;
  const key = src ? keyOf(src, time) : '';
  const [, tick] = useState(0);
  useEffect(() => {
    if (kept || !src || cache.has(key)) return;
    let live = true;
    void frameOf(src, time).then((url) => { if (live && url) tick((n) => n + 1); });
    return () => { live = false; };
  }, [key, kept]); // eslint-disable-line react-hooks/exhaustive-deps
  if (kept) return kept;
  if (sp?.img) return sp.img;
  return (key && cache.get(key)) || sp?.poster;
}

/* ---------- the Editor on screen ---------- */
/** The Editor's clock, when the Editor on screen is showing this very timeline (and not an older render of it). */
export function editorFor(at: { projectId: string; tl?: string; versionId?: string }): Clock | null {
  const clock = editor.clock;
  if (!clock) return null;
  const loc = getLocation();
  if (loc.path !== `/p/${at.projectId}`) return null;
  const s = getState();
  const shown = new URLSearchParams(loc.search).get('tl') ?? sel.mainTimeline(s, at.projectId)?.id;
  const v = sel.version(s, at.versionId);
  const want = v?.timelineId ?? at.tl ?? sel.mainTimeline(s, at.projectId)?.id;
  if (shown !== want) return null;
  if (v && sel.latest(s, at.projectId, v.timelineId)?.id !== v.id) return null;
  return clock;
}

/** Where the Editor's playhead is, with the picture under it, for a line that wants to point at it. */
export function playheadNow(projectId: string): MomentRef | null {
  const clock = editorFor({ projectId });
  if (!clock || clock.len <= 0) return null;
  const s = getState();
  const tl = new URLSearchParams(getLocation().search).get('tl') ?? sel.mainTimeline(s, projectId)?.id;
  return { projectId, tl: tl ?? undefined, t: Math.round(clock.t * 10) / 10, still: grabStage() ?? undefined };
}

/** The frame the Editor is showing, copied as it is (footage and pictures; words over it are not drawn). */
export function grabStage(h = 360): string | null {
  const stage = document.querySelector<HTMLElement>('.ed-fit .cs') ?? document.querySelector<HTMLElement>('.cs');
  if (!stage) return null;
  const r = stage.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const c = document.createElement('canvas');
  c.height = h; c.width = Math.max(1, Math.round((h * r.width) / r.height));
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  let drew = false;
  stage.querySelectorAll<HTMLVideoElement | HTMLImageElement>('video.cs-layer, img.cs-layer').forEach((el) => {
    if (el.style.visibility === 'hidden') return;
    const w = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
    const hh = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;
    if (!w || !hh) return;
    // object-fit: contain
    const k = Math.min(c.width / w, c.height / hh);
    const dw = w * k, dh = hh * k;
    try { g.drawImage(el, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh); drew = true; } catch { /* not drawable */ }
  });
  if (!drew) return null;
  try { return c.toDataURL('image/jpeg', 0.78); } catch { return null; }
}

/* ---------- playing a stretch ---------- */
let stopCurrent: (() => void) | null = null;
const listeners = new Set<() => void>();
let nowKey = '';
export const playingKey = () => nowKey;
export function subscribePlaying(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
const setNow = (k: string) => { if (k !== nowKey) { nowKey = k; listeners.forEach((f) => f()); } };

/** Stop whatever stretch the conversation started. */
export function stopStretch() { stopCurrent?.(); }

/** Play a stretch on a clock (the Editor's, or a small player's own) and stop where it ends. Pressing it again,
    or moving the playhead by hand, lets go. `key` names who asked, so they can show that they are playing. */
export function playStretch(clock: Clock, from: number, to: number | undefined, key: string) {
  stopCurrent?.();
  const end = Math.min(clock.len, to !== undefined && to > from + 0.2 ? to : from + 4);
  let done = false;
  const finish = () => { if (done) return; done = true; off(); if (stopCurrent === halt) stopCurrent = null; setNow(''); };
  const halt = () => { clock.pause(); finish(); };
  clock.pause();
  clock.seek(Math.max(0, Math.min(from, end - 0.1)));
  let last = clock.t;
  const off = clock.subscribe(() => {
    // someone took the playhead elsewhere, or stopped it: it is theirs again
    if (clock.t < last - 0.05 || clock.t > last + 1.5 || (!clock.playing && clock.t < end - 0.05)) { finish(); return; }
    last = clock.t;
    if (clock.t >= end - 0.02) halt();
  });
  clock.play();
  stopCurrent = halt;
  setNow(key);
}
