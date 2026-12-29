/* Edits AVA makes on a timeline when asked in words.

   "Trim the hook by half a second", "cut this", "add the title Plus tax at 0:44", "put this shot after the price
   card": each is read into one change to the composition of the timeline on screen, the same composition the Editor
   plays, so the change is there at once and is a step of the Editor's own Undo. A cut goes through every track: the
   sound and the words over a stretch leave with its pictures, and what follows moves up in step.

   This file only reads the request and works out the timeline after it. The engine shows the work and keeps the
   before and the after with its answer (the "cut" part), where it can be played and taken back. */
import { fmtTime } from '@/data/store';
import type { AvaRef, Clip, Composition, MomentRef } from '@/data/types';
import { MIN, addAt, cid, clipAt, closeGaps, cutGaps, endOf, lenOf, mainTrack, patchClip, r2, splitClip } from '@/screens/project/video/comp';

type Media = Extract<AvaRef, { k: 'media' }>;
export interface EditAsk {
  /** the request in lower case, and as written (a title keeps its capitals) */
  lower: string;
  text: string;
  /** the moment the line points at, if it points at one */
  at?: MomentRef;
  /** footage and pictures the line points at */
  media: Media[];
  /** where the Editor's playhead is, when the Editor is on screen */
  playhead?: number;
}
export interface EditPlan {
  /** the step while it runs and once it is done: "Trimming the hook" / "Trimmed the hook by 0.5 s" */
  doing: string;
  did: string;
  /** what the cut is called on its card, and the sentence AVA says with it */
  what: string;
  say: string;
  after: Composition;
  /** the stretch of the new timeline worth playing to see it */
  from: number;
  to: number;
}
export type EditMiss = { miss: string; suggestions?: string[] };

const ORD: Record<string, number> = { first: 0, opening: 0, second: 1, third: 2, fourth: 3, fifth: 4, sixth: 5 };
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, half: 0.5 };
const THING = '(?:clip|shot|scene|part|bit|section|card)';

const EDIT_RE = new RegExp(
  [
    String.raw`\bclose\b.*\bgaps?\b`, String.raw`\b(?:remove|delete) (?:the |all (?:the )?)?gaps?\b`,
    String.raw`\b(?:trim|shorten|tighten|shave)\b`,
    String.raw`\bsplit\b`,
    String.raw`\b(?:cut|remove|delete|drop|lose|take out)\b[^.?!]*\b(?:${THING}|this|that|it|here|hook|intro|outro|ending|pause|silence|second|seconds|\d{1,2}:\d{2})\b`,
    String.raw`\b(?:add|put|place|insert|drop)\b[^.?!]*\b(?:title|text|caption|line|words?|label)\b`,
    String.raw`\b(?:replace|swap)\b`,
    String.raw`\b(?:add|put|place|insert|drop|use)\b[^.?!]*\b(?:this|these|that|it|them)\b[^.?!]*\b(?:timeline|cut|edit|after|before|at the (?:end|start)|here|\d{1,2}:\d{2})\b`,
  ].join('|'),
);
/** things that sound like an edit and are something else: a new video, a task, a render from the comments */
const NOT_EDIT = /\b(next version|from the (?:notes|comments)|make v\d|teaser|cut-?down|new (?:video|project|timeline)|task\b|brief\b|reply\b)/;

/** Does this line ask for a change to the timeline? Pointing at a moment or at footage makes the plain verbs count. */
export function isEdit(lower: string, pointing: boolean): boolean {
  if (NOT_EDIT.test(lower)) return false;
  if (EDIT_RE.test(lower)) return true;
  return pointing && /\b(?:cut|remove|delete|drop|lose|trim|shorten|tighten|split|replace|swap|add|put|insert|use|title|faster|shorter)\b/.test(lower);
}

const secondsIn = (lower: string): number | undefined => {
  const m = /\b(\d+(?:\.\d+)?|half|a|an|one|two|three|four|five|six|ten)(?: and a half)?\s*-?\s*(?:a\s+)?(?:s|sec|secs|second|seconds)\b/.exec(lower);
  if (!m) return /\bhalf\b/.test(lower) ? 0.5 : undefined;
  const base = NUM[m[1]] ?? Number(m[1]);
  return m[0].includes('and a half') ? base + 0.5 : m[1] === 'half' ? 0.5 : base;
};
const timesIn = (lower: string): number[] => [...lower.matchAll(/(?<![\d.:$/])(\d{1,2}):(\d{2})(?![\d:])/g)].map((m) => Number(m[1]) * 60 + Number(m[2]));
const nameOf = (c: Clip) => `“${c.label}”`;
const secs = (n: number) => `${n.toFixed(1)} s`;

/** Take a stretch of time out of every track; what comes after moves up by its length. */
export function cutRange(comp: Composition, a: number, b: number): Composition {
  const d = b - a;
  const tracks = comp.tracks.map((t) => {
    const clips: Clip[] = [];
    t.clips.forEach((c) => {
      const s0 = c.start, e0 = endOf(c);
      const timed = c.kind === 'video' || c.kind === 'audio';
      if (e0 <= a + 1e-6) { clips.push({ ...c }); return; }
      if (s0 >= b - 1e-6) { clips.push({ ...c, start: r2(s0 - d) }); return; }
      const head = Math.max(0, a - s0), tail = Math.max(0, e0 - b);
      if (head > MIN / 2 && tail > MIN / 2) {
        // the stretch is inside this clip: footage and sound become two pieces that meet; a picture or a line just gets shorter
        if (timed) clips.push({ ...c, dur: r2(head) }, { ...c, id: cid(), start: r2(a), dur: r2(tail), in: r2((c.in ?? 0) + (b - s0)), tr: undefined });
        else clips.push({ ...c, dur: r2(head + tail) });
      } else if (head > MIN / 2) clips.push({ ...c, dur: r2(head) });
      else if (tail > MIN / 2) clips.push({ ...c, start: r2(a), dur: r2(tail), in: timed ? r2((c.in ?? 0) + (b - s0)) : c.in });
    });
    return { ...t, clips };
  });
  const main = mainTrack(comp)?.id;
  return { tracks: tracks.filter((t) => t.clips.length || t.id === main) };
}

/** The clip a line is about: the one it points at, names, counts to, or the one under the playhead. */
function targetClip(comp: Composition, ask: EditAsk): { clip?: Clip; how: 'pointed' | 'named' | 'counted' | 'time' | 'playhead' | 'none' } {
  const main = mainTrack(comp);
  if (!main?.clips.length) return { how: 'none' };
  const L = ask.lower;
  if (ask.at) return { clip: clipAt(main, Math.min(ask.at.t, lenOf(comp) - 0.05)), how: 'pointed' };
  const named = [...main.clips].sort((x, y) => y.label.length - x.label.length).find((c) => c.label.length > 2 && L.includes(c.label.toLowerCase()));
  if (named) return { clip: named, how: 'named' };
  if (/\b(?:intro|opening|opener)\b/.test(L)) return { clip: main.clips[0], how: 'named' };
  if (/\b(?:outro|ending|end card|last (?:clip|shot|scene|part))\b/.test(L)) return { clip: main.clips[main.clips.length - 1], how: 'named' };
  const ord = new RegExp(String.raw`\b(first|second|third|fourth|fifth|sixth|opening)\s+${THING}\b`).exec(L);
  if (ord && main.clips[ORD[ord[1]]]) return { clip: main.clips[ORD[ord[1]]], how: 'counted' };
  const t = timesIn(L)[0];
  if (t !== undefined) return { clip: clipAt(main, Math.min(t, lenOf(comp) - 0.05)), how: 'time' };
  if (ask.playhead !== undefined && /\b(?:this|that|here|it)\b/.test(L)) return { clip: clipAt(main, Math.min(ask.playhead, lenOf(comp) - 0.05)), how: 'playhead' };
  return { how: 'none' };
}

/** The words a title should say: what is in quotes, or what follows "says", "saying", "title". */
function wordsOf(text: string): string | undefined {
  const q = /[“"‘']([^”"’']{1,80})[”"’']/.exec(text);
  if (q) return q[1].trim();
  const m = /\b(?:says?|saying|reads?|reading|title|text|caption|line|words?|label)\b[:,]?\s+(?!at\b|on\b|here\b|to\b|over\b|in\b|after\b|before\b)(.+?)(?:\s+(?:at|on|over|after|before)\b.*|\s+here\b.*|[.?!]*$)/i.exec(text);
  const w = m?.[1]?.trim();
  return w && w.length <= 80 ? w.replace(/^(?:that says|saying)\s+/i, '') : undefined;
}

/** Where on the timeline a line means: "at 0:44", "here", "at the end", "after the price card". */
function placeOf(comp: Composition, ask: EditAsk): number | undefined {
  const L = ask.lower;
  const main = mainTrack(comp);
  if (ask.at) return ask.at.t;
  const t = timesIn(L)[0];
  if (t !== undefined) return Math.min(t, lenOf(comp));
  if (/\bat the (?:very )?(?:end|close)\b|\bto the end\b/.test(L)) return lenOf(comp);
  if (/\bat the (?:very )?(?:start|beginning|top)\b|\bto the (?:start|beginning|top)\b/.test(L)) return 0;
  const rel = /\b(after|before)\s+(?:the\s+)?(.+?)(?:\s+(?:clip|shot|scene|part|card))?[.?!]*$/.exec(L);
  if (rel && main) {
    const c = [...main.clips].sort((x, y) => y.label.length - x.label.length).find((x) => rel[2].includes(x.label.toLowerCase())) ?? (/\b(?:intro|hook|opening)\b/.test(rel[2]) ? main.clips[0] : undefined);
    if (c) return rel[1] === 'after' ? endOf(c) : c.start;
  }
  if (ask.playhead !== undefined && /\b(?:here|now|this (?:moment|point|frame))\b/.test(L)) return ask.playhead;
  return undefined;
}

/** Read a request into the timeline after it, or into the reason it cannot be done as asked. */
export function planEdit(comp: Composition, ask: EditAsk): EditPlan | EditMiss {
  const L = ask.lower;
  const main = mainTrack(comp);
  const len = lenOf(comp);
  if (!main?.clips.length) return { miss: 'This timeline is empty, so there is nothing to cut yet. Put footage on it first: drag it in from the Media Panel, or ask me to generate some.', suggestions: ['Generate 4 b-roll shots'] };
  const first = main.clips[0];
  const ask1 = [`Trim ${first.label.toLowerCase() === 'hook' ? 'the hook' : 'the first clip'} by half a second`, 'Close the gaps'];

  /* gaps */
  if (/\bgaps?\b/.test(L) && /\b(?:close|remove|delete|tighten)\b/.test(L)) {
    const n = cutGaps(comp);
    if (!n) return { miss: 'There are no gaps in the cut: every clip already meets the next one.' };
    const after = closeGaps(comp);
    return { doing: 'Closing the gaps', did: `Closed ${n} ${n === 1 ? 'gap' : 'gaps'}`, what: `Closed ${n} ${n === 1 ? 'gap' : 'gaps'}`, say: `The cut has no gaps now: ${n === 1 ? 'the one gap is' : `all ${n} are`} closed and the clips meet.`, after, from: 0, to: Math.min(lenOf(after), 8) };
  }

  /* words on the picture */
  if (/\b(?:add|put|place|insert|drop)\b/.test(L) && /\b(?:title|text|caption|line|words?|label)\b/.test(L) && !ask.media.length) {
    const say = wordsOf(ask.text);
    if (!say) return { miss: 'What should it say? Put the words in quotes, like: add the title “Plus tax” at 0:44.' };
    const at = placeOf(comp, ask) ?? ask.playhead ?? 0;
    const dur = Math.min(3, Math.max(1.2, len - at) || 3);
    const start = Math.max(0, Math.min(at, Math.max(0, len - dur)));
    const style = /\bcaption\b/.test(L) ? 'caption' : /\b(?:sub|small|label)\b/.test(L) ? 'subheading' : 'heading';
    const { comp: after } = addAt(comp, { kind: 'text', label: say, style, dur: r2(dur) }, start);
    return { doing: `Adding “${say}”`, did: `Added “${say}” at ${fmtTime(start)}`, what: `“${say}” at ${fmtTime(start)}`, say: `“${say}” is on screen from ${fmtTime(start)} for ${secs(dur)}, on a text track of its own.`, after, from: start, to: start + dur };
  }

  /* footage the line points at: in place of a clip, or into the cut */
  if (ask.media.length) {
    const m = ask.media[0];
    const still = m.kind === 'image' ? m.src : m.poster;
    const short = m.name.length > 30 ? `${m.name.slice(0, 29)}…` : m.name;
    if (/\b(?:replace|swap|instead)\b/.test(L)) {
      const { clip } = targetClip(comp, ask);
      const old = clip ?? (ask.playhead !== undefined ? clipAt(main, ask.playhead) : undefined);
      if (!old) return { miss: 'Which clip should it replace? Pick the time on the timeline, or name the clip.' };
      const dur = m.kind === 'video' && m.duration ? Math.min(old.dur, m.duration) : old.dur;
      let after = patchClip(comp, old.id, { kind: m.kind === 'image' ? 'image' : 'video', src: m.src, poster: still, label: short, in: 0, max: m.kind === 'video' ? m.duration : undefined, dur: r2(dur), mute: true });
      if (dur < old.dur - 0.05) after = cutRange(after, old.start + dur, endOf(old));
      return { doing: `Replacing ${nameOf(old)}`, did: `Replaced ${nameOf(old)} with “${short}”`, what: `${old.label} is now “${short}”`, say: `“${short}” plays where ${nameOf(old)} was, from ${fmtTime(old.start)}.${dur < old.dur - 0.05 ? ` It is ${secs(old.dur - dur)} shorter, so what follows moved up.` : ' The length of the cut did not change.'}`, after, from: old.start, to: old.start + dur };
    }
    let at = placeOf(comp, ask) ?? (/\b(?:timeline|cut|edit)\b/.test(L) ? ask.playhead && ask.playhead > 0.2 ? ask.playhead : len : undefined);
    if (at === undefined) return { miss: `Where should “${short}” go? Say “at the end”, “after the hook”, a time like 0:20, or point at the moment.` };
    let after = comp;
    const added: string[] = [];
    ask.media.slice(0, 4).forEach((x) => {
      const dur = x.kind === 'video' ? x.duration ?? 5 : 3;
      const r = addAt(after, { kind: x.kind === 'image' ? 'image' : 'video', label: x.name.length > 30 ? `${x.name.slice(0, 29)}…` : x.name, src: x.src, poster: x.kind === 'image' ? x.src : x.poster, dur: r2(dur), max: x.kind === 'video' ? x.duration : undefined, mute: true }, at!);
      after = r.comp;
      const put = mainTrack(after)?.clips.find((c) => c.id === r.id);
      at = put ? endOf(put) : at! + dur;
      added.push(r.id);
    });
    const firstPut = mainTrack(after)?.clips.find((c) => c.id === added[0]);
    const n = added.length;
    const start = firstPut?.start ?? 0;
    return { doing: n === 1 ? `Putting “${short}” in the cut` : `Putting ${n} shots in the cut`, did: n === 1 ? `Put “${short}” at ${fmtTime(start)}` : `Put ${n} shots at ${fmtTime(start)}`, what: n === 1 ? `“${short}” at ${fmtTime(start)}` : `${n} shots at ${fmtTime(start)}`, say: `${n === 1 ? `“${short}” is` : `The ${n} shots are`} in the cut from ${fmtTime(start)}. What came after moved to the right; the cut is ${fmtTime(lenOf(after))} long now.`, after, from: start, to: at ?? start + 3 };
  }

  /* a split */
  if (/\bsplit\b/.test(L)) {
    const at = placeOf(comp, ask) ?? ask.playhead;
    const clip = at !== undefined ? clipAt(main, at) : undefined;
    if (at === undefined || !clip) return { miss: 'Where should I split? Pick the time on the timeline, or give one like 0:14.' };
    const after = splitClip(comp, clip.id, at);
    if (after === comp) return { miss: `${fmtTime(at)} is right at the edge of ${nameOf(clip)}, so there is nothing to split there.` };
    return { doing: `Splitting ${nameOf(clip)}`, did: `Split ${nameOf(clip)} at ${fmtTime(at)}`, what: `Split at ${fmtTime(at)}`, say: `${nameOf(clip)} is two clips now, cut at ${fmtTime(at)}. Nothing moved.`, after, from: at, to: at + 2 };
  }

  /* taking time out: a stretch, a clip, or part of a clip */
  const n = secondsIn(L);
  const times = timesIn(L);
  if (/\b(?:cut|remove|delete|drop|lose|take out)\b/.test(L) || /\b(?:trim|shorten|tighten|shave|shorter|faster)\b/.test(L)) {
    // a stretch named by two times, or pointed at with a start and an end
    const a0 = ask.at?.tEnd !== undefined ? ask.at.t : times.length >= 2 ? Math.min(times[0], times[1]) : undefined;
    const b0 = ask.at?.tEnd !== undefined ? ask.at.tEnd : times.length >= 2 ? Math.max(times[0], times[1]) : undefined;
    if (a0 !== undefined && b0 !== undefined && b0 - a0 > 0.1 && !/\b(?:trim|shorten|tighten|shave)\b/.test(L)) {
      const a = Math.max(0, a0), b = Math.min(len, b0);
      const after = cutRange(comp, a, b);
      return { doing: `Cutting ${fmtTime(a)}–${fmtTime(b)}`, did: `Cut ${fmtTime(a)}–${fmtTime(b)}`, what: `Cut ${fmtTime(a)}–${fmtTime(b)}`, say: `${fmtTime(a)}–${fmtTime(b)} is out, ${secs(b - a)} in all, through every track. What follows moved up with its sound.`, after, from: a, to: a };
    }
    const { clip, how } = targetClip(comp, ask);
    const whole = /\b(?:cut|remove|delete|drop|lose|take out)\b/.test(L) && n === undefined && !/\b(?:trim|shorten|tighten|shave|shorter|faster|pause|silence)\b/.test(L);
    if (whole) {
      if (!clip) return { miss: 'Which clip? Point at it, name it, or say which one in order: “cut the second clip”.', suggestions: ask1 };
      if (main.clips.length === 1) return { miss: `${nameOf(clip)} is the only clip in the cut. Removing it would leave nothing.` };
      const after = cutRange(comp, clip.start, endOf(clip));
      return { doing: `Removing ${nameOf(clip)}`, did: `Removed ${nameOf(clip)}`, what: `Removed ${clip.label}`, say: `${nameOf(clip)} is out: ${secs(clip.dur)} from ${fmtTime(clip.start)}, with its sound. What follows moved up.`, after, from: clip.start, to: clip.start };
    }
    // a second cut out at a moment ("cut a second at 0:14", "cut the pause here")
    const t = ask.at?.t ?? (how === 'time' ? times[0] : undefined) ?? (/\b(?:here|this moment|now)\b/.test(L) ? ask.playhead : undefined);
    if (t !== undefined && /\b(?:cut|remove|delete|take out|lose)\b/.test(L)) {
      const d = Math.min(n ?? 1, Math.max(0.3, len - t - 0.3));
      const after = cutRange(comp, t, t + d);
      return { doing: `Cutting ${secs(d)} at ${fmtTime(t)}`, did: `Cut ${secs(d)} at ${fmtTime(t)}`, what: `${secs(d)} out at ${fmtTime(t)}`, say: `${secs(d)} is out at ${fmtTime(t)}, through every track, so the sound stays in step.`, after, from: t, to: t };
    }
    // part of a clip: from its end unless the line says its start
    const c = clip ?? (ask.playhead !== undefined && ask.playhead > 0.05 ? clipAt(main, ask.playhead) : undefined) ?? (/\b(?:hook|intro|opening|start|beginning)\b/.test(L) ? first : undefined);
    if (!c) return { miss: 'Which clip should be shorter? Point at it, name it, or say which one in order.', suggestions: ask1 };
    const to = /\bto\s+(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)\b/.exec(L);
    const d = Math.max(0.1, Math.min(to ? c.dur - Number(to[1]) : n ?? 1, c.dur - MIN));
    if (to && Number(to[1]) >= c.dur) return { miss: `${nameOf(c)} is already ${secs(c.dur)} long.` };
    const front = /\b(?:start|beginning|front|head|top) of\b|\bfrom the (?:start|beginning|front|top)\b|\boff the (?:start|front|top)\b/.test(L);
    const [a, b] = front ? [c.start, c.start + d] : [endOf(c) - d, endOf(c)];
    const after = cutRange(comp, a, b);
    const label = c.label.toLowerCase() === 'hook' ? 'the hook' : nameOf(c);
    return { doing: `Trimming ${label}`, did: `Trimmed ${label} by ${secs(d)}`, what: `${c.label}, ${secs(d)} shorter`, say: `Taken from its ${front ? 'start' : 'end'}: ${label} runs ${secs(c.dur - d)} instead of ${secs(c.dur)}. The sound was cut with it.`, after, from: front ? c.start : endOf(c) - d, to: front ? c.start : endOf(c) - d };
  }

  return { miss: 'I can trim or remove a clip, cut a section, close the gaps, split at a time, add a title, and put footage you point at into the cut. Which one?', suggestions: ask1 };
}
