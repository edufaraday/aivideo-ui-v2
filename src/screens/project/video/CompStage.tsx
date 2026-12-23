/* The frame that plays a composition: at every moment it shows what the timeline holds there. Media tracks are
   drawn from the lowest up (a higher track covers a lower one), text tracks over them, and the audio tracks sound.
   Nothing is on it where the timeline is empty.

   A clip of footage is a <video> kept in step with the clock; clips cut from one file share one element, so a cut
   between them plays through without a seek. The next clip of the cut loads while the current one plays.

   `CompVideo` wraps it for the render player (Player.tsx): a render made in the Editor keeps its composition, and
   plays it through the same few members of a <video> that the player uses. */
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type RefObject, type SyntheticEvent } from 'react';
import type { Clip, Composition } from '@/data/types';
import { endOf, lenOf, liveAt, tracksOf } from './comp';
import { Clock, useClock } from './clock';
import './stage.css';

type Run = { t: number; playing: boolean; muted: boolean; rate: number };

/** Keep a media element where the clock is. `on` false: loaded and waiting at the clip's first frame. */
function useInStep(ref: RefObject<HTMLMediaElement | null>, clip: Clip, run: Run, on: boolean) {
  const want = (clip.in ?? 0) + (on ? Math.max(0, run.t - clip.start) : 0);
  const wantRef = useRef(want);
  wantRef.current = want;
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.muted = run.muted || !!clip.mute || !on;
    if (el.playbackRate !== run.rate) el.playbackRate = run.rate;
    const playing = on && run.playing;
    if (el.readyState >= 1 && Math.abs(el.currentTime - want) > (playing ? 0.3 : 0.04)) { try { el.currentTime = want; } catch { /* not seekable yet */ } }
    if (playing) { if (el.paused) el.play().catch(() => { /* the browser wants a click first */ }); }
    else if (!el.paused) el.pause();
  });
  useEffect(() => { const el = ref.current; return () => { el?.pause(); }; }, [ref]);
  return () => { const el = ref.current; if (el) { try { el.currentTime = wantRef.current; } catch { /* not seekable */ } } };
}

function Footage({ clip, run, on, fade }: { clip: Clip; run: Run; on: boolean; fade: number }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const onMeta = useInStep(ref, clip, run, on);
  return <video ref={ref} className="cs-layer" src={clip.src} playsInline preload="auto" onLoadedMetadata={onMeta} style={on ? (fade < 1 ? { opacity: fade } : undefined) : { visibility: 'hidden' }} />;
}

function Sound({ clip, run }: { clip: Clip; run: Run }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const onMeta = useInStep(ref, clip, run, true);
  return <audio ref={ref} src={clip.src} preload="auto" onLoadedMetadata={onMeta} />;
}

/** Captions follow the voice: three words at a time. Any other text is shown as it was written. */
function Words({ clip, t }: { clip: Clip; t: number }) {
  const captions = clip.style?.startsWith('captions');
  let text = clip.label;
  if (captions) {
    const words = clip.label.split(/\s+/).filter(Boolean);
    const groups = Math.max(1, Math.ceil(words.length / 3));
    const i = Math.floor(Math.max(0, t - clip.start) / 1.1) % groups;
    text = words.slice(i * 3, i * 3 + 3).join(' ');
  }
  const look = captions ? 'caption' : clip.style ?? 'heading';
  return <div className="cs-text" data-look={look}><span>{text}</span></div>;
}

/** What is being dragged over the frame, shown in it before it is dropped. */
export type Ghost = { kind: 'video' | 'image' | 'audio'; still?: string; name: string };

export function CompStage({ comp, clock, ghost, fill }: { comp: Composition; clock: Clock; ghost?: Ghost | null; /** its pictures fill the frame (cropped to it) instead of fitting inside it */ fill?: boolean }) {
  const t = useClock(clock, (c) => c.t);
  const playing = useClock(clock, (c) => c.playing);
  const muted = useClock(clock, (c) => c.muted);
  const rate = useClock(clock, (c) => c.rate);
  const run: Run = { t, playing, muted, rate };
  const len = lenOf(comp);
  // at the very end the last frame stays up
  const at = len > 0 ? Math.min(t, len - 0.01) : 0;
  const media = tracksOf(comp, 'media');
  const main = media[media.length - 1];
  const cur = main ? liveAt(main, at) : undefined;
  // the next footage of the cut that comes from another file: loaded and waiting
  const next = main && !main.hidden ? main.clips.find((c) => c.kind === 'video' && !c.off && !!c.src && c.start >= (cur ? endOf(cur) - 0.01 : at) && c.src !== cur?.src) : undefined;
  const fadeOf = (c: Clip) => (c.tr ? Math.min(1, Math.max(0.02, (at - c.start) / 0.45)) : 1);
  return (
    <div className={fill ? 'cs is-fill' : 'cs'}>
      {[...media].reverse().map((tr) => {
        const clip = liveAt(tr, at);
        const wait = tr === main && next ? <Footage key={`${tr.id}:${next.src}`} clip={next} run={run} on={false} fade={1} /> : null;
        if (!clip) return wait;
        if (clip.kind === 'video' && clip.src) return [<Footage key={`${tr.id}:${clip.src}`} clip={clip} run={run} on fade={fadeOf(clip)} />, wait];
        if (clip.src) return [<img key={clip.id} className="cs-layer" src={clip.src} alt="" draggable={false} style={{ opacity: fadeOf(clip) }} />, wait];
        return [<div key={clip.id} className="cs-layer cs-blank"><span>{clip.label}</span></div>, wait];
      })}
      {[...tracksOf(comp, 'text')].reverse().map((tr) => { const c = liveAt(tr, at); return c ? <Words key={c.id} clip={c} t={at} /> : null; })}
      {tracksOf(comp, 'audio').map((tr) => { const c = liveAt(tr, at); return c?.src ? <Sound key={`${tr.id}:${c.src}`} clip={c} run={run} /> : null; })}
      {ghost ? (
        <div className="cs-ghost">
          {ghost.still ? <img src={ghost.still} alt="" draggable={false} /> : null}
          <span className="cs-ghost-l">{ghost.name}</span>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- a composition behind the render player ---------- */
type Handlers = Partial<Record<'onLoadedMetadata' | 'onPlay' | 'onPause' | 'onTimeUpdate' | 'onSeeked' | 'onEnded' | 'onError', (e: SyntheticEvent<HTMLVideoElement>) => void>>;

/** Stands where the player expects a <video>: the same members, driven by the composition's clock. */
export function CompVideo({ vref, comp, aspect, label, fill, ...handlers }: { vref: MutableRefObject<HTMLVideoElement | null>; comp: Composition; aspect: number; label: string; fill?: boolean } & Handlers) {
  // one clock for as long as this render is on screen (the store hands out a fresh copy of `comp` on every change)
  const clock = useMemo(() => new Clock(), []);
  const len = lenOf(comp);
  useLayoutEffect(() => { clock.setLen(len); }, [clock, len]);
  const live = useRef(handlers);
  live.current = handlers;
  const video = useMemo(() => ({
    get currentTime() { return clock.t; },
    set currentTime(x: number) { clock.seek(x); },
    get duration() { return clock.len; },
    get paused() { return !clock.playing; },
    get ended() { return clock.len > 0 && clock.t >= clock.len - 0.01; },
    get muted() { return clock.muted; },
    set muted(m: boolean) { if (m !== clock.muted) clock.set({ muted: m }); },
    get playbackRate() { return clock.rate; },
    set playbackRate(r: number) { if (r !== clock.rate) clock.set({ rate: r }); },
    readyState: 4,
    videoWidth: Math.round(1080 * Math.max(1, aspect)),
    videoHeight: Math.round(1080 * Math.max(1, 1 / aspect)),
    isConnected: true,
    play() { clock.play(); return Promise.resolve(); },
    pause() { clock.pause(); },
    load() { /* nothing to fetch: the clips load themselves */ },
  }), [clock, aspect]);
  useLayoutEffect(() => {
    const el = video as unknown as HTMLVideoElement;
    vref.current = el;
    const ev = { currentTarget: el, target: el } as unknown as SyntheticEvent<HTMLVideoElement>;
    live.current.onLoadedMetadata?.(ev);
    let was = clock.playing, at = clock.t;
    const off = clock.subscribe(() => {
      if (clock.playing !== was) {
        was = clock.playing;
        (was ? live.current.onPlay : live.current.onPause)?.(ev);
        if (!was && video.ended) live.current.onEnded?.(ev);
      }
      if (clock.t !== at) {
        at = clock.t;
        live.current.onTimeUpdate?.(ev);
        if (!clock.playing) live.current.onSeeked?.(ev);
      }
    });
    return () => { off(); clock.pause(); if (vref.current === el) vref.current = null; };
  }, [clock, video, vref]);
  return <div className="vv-video cs-host" role="img" aria-label={label}><CompStage comp={comp} clock={clock} fill={fill} /></div>;
}
