/* Putting things on the timeline. The media panel only fires TIMELINE_ADD; the Editor's timeline inserts at the
   playhead. On the Canvas there is no timeline, so the panel opens the Editor first and then adds it there. */
import { navigate, routes } from '@/app/router';
import { getState } from '@/data/store';
import { addToTimeline, type TimelineAdd } from '@/shell/events';
import { toast } from '@/ui/toast';

export type Where = { projectId: string; onCanvas: boolean; tl?: string | null;
  /** the panel is open on the Doc: what is added goes in the page */
  onDoc?: boolean };

/** Where the playhead is: the Editor's player if it's on screen, else the moment in the URL. */
export function playhead(): number {
  const v = document.querySelector<HTMLVideoElement>('video.vv-video');
  if (v && isFinite(v.currentTime)) return v.currentTime;
  const t = Number(new URLSearchParams(window.location.search).get('t'));
  return isFinite(t) && t > 0 ? t : 0;
}

/** Add one or more things; one toast says what happened (or `say`, when the caller words it). */
export function place(items: TimelineAdd | TimelineAdd[], where: Where, what?: string, say?: string) {
  const list = Array.isArray(items) ? items : [items];
  if (!list.length) return;
  const name = what ?? (list.length === 1 ? `“${list[0].label}”` : `${list.length} items`);
  // every timeline takes additions, even one with nothing rendered yet (it starts as empty lanes)
  if (where.onCanvas) {
    navigate(routes.project(where.projectId, { tl: where.tl ?? undefined }));
    // the Editor mounts its timeline on the next frames; add once it is listening
    window.setTimeout(() => list.forEach(addToTimeline), 450);
    // a project with nothing cut yet says it its own way: the first footage becomes v1, and the Editor says so
    const cut = (getState().projects.find((p) => p.id === where.projectId)?.versionIds.length ?? 0) > 0;
    if (cut || !list.some((x) => x.lane === 'video' && x.src && x.poster !== x.src)) toast(say ? `${say}, in the Editor` : `${cap(name)} added to the timeline in the Editor`);
    return;
  }
  // In the Editor the Timeline confirms each insert itself (with Undo), so the panel stays quiet unless there's no cut.
  list.forEach(addToTimeline);
}

const cap = (x: string) => (x.startsWith('“') ? x : x[0].toUpperCase() + x.slice(1));

/* ---------- sound effects: synthesised, so previews need no files ---------- */
export type Sfx = 'whoosh' | 'click' | 'pop' | 'riser' | 'cash' | 'notify';
export const SFX: { id: Sfx; name: string; hint: string; duration: number }[] = [
  { id: 'whoosh', name: 'Whoosh', hint: 'Under a cut or a slide', duration: 0.6 },
  { id: 'click', name: 'Click', hint: 'A tap on a screen', duration: 0.1 },
  { id: 'pop', name: 'Pop', hint: 'Text or a sticker appearing', duration: 0.2 },
  { id: 'riser', name: 'Riser', hint: 'Builds into a reveal', duration: 1.4 },
  { id: 'cash', name: 'Cash register', hint: 'A price or a saving', duration: 0.7 },
  { id: 'notify', name: 'Notification', hint: 'A message lands', duration: 0.4 },
];

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  try {
    if (!ctx) {
      const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return null;
      ctx = new C();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch { return null; }
}
function noise(c: AudioContext, sec: number): AudioBufferSourceNode {
  const b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * sec)), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource();
  s.buffer = b;
  return s;
}
function tone(c: AudioContext, out: AudioNode, type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.012, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** A quiet preview of a sound effect. Returns false when the browser has no Web Audio. */
export function playSfx(id: Sfx): boolean {
  const c = ac();
  if (!c) return false;
  const now = c.currentTime + 0.01;
  const out = c.createGain();
  out.gain.value = 0.16;
  out.connect(c.destination);
  switch (id) {
    case 'whoosh': {
      const n = noise(c, 0.7);
      const f = c.createBiquadFilter();
      f.type = 'bandpass'; f.Q.value = 1.2;
      f.frequency.setValueAtTime(260, now);
      f.frequency.exponentialRampToValueAtTime(3200, now + 0.32);
      f.frequency.exponentialRampToValueAtTime(500, now + 0.62);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(1, now + 0.28);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
      n.connect(f).connect(g).connect(out);
      n.start(now); n.stop(now + 0.7);
      break;
    }
    case 'click': {
      const n = noise(c, 0.03);
      const f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 2400;
      const g = c.createGain();
      g.gain.setValueAtTime(0.9, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      n.connect(f).connect(g).connect(out);
      n.start(now); n.stop(now + 0.03);
      tone(c, out, 'square', 1800, 1800, now, 0.02, 0.15);
      break;
    }
    case 'pop':
      tone(c, out, 'sine', 820, 180, now, 0.14, 0.9);
      break;
    case 'riser': {
      const o = c.createOscillator();
      const f = c.createBiquadFilter();
      const g = c.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(110, now);
      o.frequency.exponentialRampToValueAtTime(880, now + 1.3);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(400, now);
      f.frequency.exponentialRampToValueAtTime(5000, now + 1.3);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.5, now + 1.2);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      o.connect(f).connect(g).connect(out);
      o.start(now); o.stop(now + 1.42);
      break;
    }
    case 'cash': {
      const n = noise(c, 0.08);
      const f = c.createBiquadFilter();
      f.type = 'highpass'; f.frequency.value = 3000;
      const g = c.createGain();
      g.gain.setValueAtTime(0.6, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
      n.connect(f).connect(g).connect(out);
      n.start(now); n.stop(now + 0.08);
      tone(c, out, 'triangle', 1320, 1320, now + 0.08, 0.55, 0.7);
      tone(c, out, 'triangle', 1760, 1760, now + 0.16, 0.5, 0.5);
      break;
    }
    case 'notify':
      tone(c, out, 'sine', 880, 880, now, 0.14, 0.7);
      tone(c, out, 'sine', 1320, 1320, now + 0.13, 0.24, 0.6);
      break;
  }
  window.setTimeout(() => { try { out.disconnect(); } catch { /* ignore */ } }, 1800);
  return true;
}
