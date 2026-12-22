/* The Editor's arrival (see MOTION.md, "Per view"). Shared code has already put the travelers on the clock:
   input → AVA's composer, chip → the Editor tab, the left edge → the tool rail's edge, and the header.
   This file brings in what is the Editor's own, and says what happens once the flow has settled.

   The stage assembles from its centre outward. Every piece arrives with opacity and a .975 → 1 scale, but the scale
   is taken about the centre of the whole composition, not about the piece: each one starts a few pixels nearer the
   middle and settles outward, so the stage reads as one object coming into focus where the input used to be, and
   nothing ever comes in from a side. Order: the frame (its two ghost frames fan out from behind it), the label and
   the title, the three ways in (the middle one, then the outer two), and last the timeline strip, which rises 8px.
   On the left the tool rail's icons fade in where they live, behind the edge that is travelling to them.

   When a video file was attached on the dashboard, it is the project's first cut before anything is drawn: the
   stage is the normal player showing that footage, and it arrives the same way. */
import { flushSync } from 'react-dom';
import { actions, getState, sel } from '@/data/store';
import { getLocation, onNavigate } from '@/app/router';
import { avaReply } from '@/ava/engine';
import { addToTimeline, type TimelineAdd } from '@/shell/events';
import type { ArriveCtx, FlowFile } from '../flow';
import { arriveAva } from './ava';

/* ====================================================================================================
   the Editor's own numbers (ms on the flow's clock; the shared ones are in ../timing.ts)
   ==================================================================================================== */

const ED = {
  /** every piece of the stage starts this much smaller, about the composition's centre */
  scale: 0.975,
  /** the tool rail's icons, top to bottom, at the edge's new position (the edge lands at 1000) */
  rail: { at: 720, duration: 200, stagger: 30 },
  /** the two ghost frames fan out from behind the frame */
  fan: { at: 580, duration: 440, stagger: 40 },
  /** label and title, then the line under them */
  copy: { duration: 420, line: 30 },
  /** the ways in: the middle one, then the ones around it */
  cards: { duration: 380 },
  /** their footage on the stage (the player), from the stage's start */
  footage: { duration: 520 },
  /** the player's transport, when the stage is their footage */
  transport: { duration: 420 },
  /** the timeline strip rises into place, last */
  strip: { at: 860, duration: 440, rise: 8 },
  /** after settle: a beat of rest before the other attached media go onto the timeline */
  media: 700,
} as const;

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const centre = (r: { x: number; y: number; w: number; h: number }) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/* ====================================================================================================
   footage attached on the dashboard

   The flow's contract carries a file as { id, name, type }: the dashboard's composer does not keep the File itself.
   Until it does (FlowFile gaining `file`, which is read first below), the files are noted here as they are attached,
   under the id the composer gives them, and a video's length is read at once, so by the time the person has typed
   their prompt the first cut can be made in the same task that mounts the project.
   ==================================================================================================== */

interface Held { file: File; url: string | null; duration: number | null; ready: Promise<void> }

const KEEP = 24;
const store = window as unknown as { __flowFootage?: Map<string, Held>; __flowFootageOn?: boolean };
const held: Map<string, Held> = (store.__flowFootage ??= new Map());

/** the id the dashboard's composer gives an attached file */
const idOf = (f: File) => `${f.name}-${f.size}-${f.lastModified}`;
const isVideo = (type: string) => type.startsWith('video/');
const labelOf = (name: string) => name.replace(/\.[^.]+$/, '') || name;

function hold(file: File): Held {
  const id = idOf(file);
  const had = held.get(id);
  if (had) return had;
  const h: Held = { file, url: null, duration: null, ready: Promise.resolve() };
  if (isVideo(file.type)) {
    // how long it runs: the one thing a first cut needs that takes a moment to know
    const url = URL.createObjectURL(file);
    h.url = url;
    h.ready = new Promise<void>((resolve) => {
      const v = document.createElement('video');
      let done = false;
      const finish = (d: number | null) => {
        if (done) return;
        done = true;
        h.duration = d;
        v.removeAttribute('src');
        resolve();
      };
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => finish(Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
      v.onerror = () => finish(null);
      window.setTimeout(() => finish(null), 4000);
      v.src = url;
    });
  }
  held.set(id, h);
  // only the last few are kept: what was attached long ago is not coming back
  while (held.size > KEEP) {
    const first = held.keys().next().value;
    if (first === undefined) break;
    const old = held.get(first);
    if (old?.url) URL.revokeObjectURL(old.url);
    held.delete(first);
  }
  return h;
}

if (!store.__flowFootageOn) {
  store.__flowFootageOn = true;
  // before the composer's own handlers, which empty the input as soon as they have read the names
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.type === 'file' && t.closest('.hm-comp')) [...(t.files ?? [])].forEach(hold);
  }, true);
  document.addEventListener('drop', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('.hm-page')) [...(e.dataTransfer?.files ?? [])].forEach(hold);
  }, true);
}

const heldFor = (f: FlowFile): Held | undefined => {
  const own = (f as FlowFile & { file?: File }).file;
  return own ? hold(own) : held.get(f.id);
};

/** The first attached video becomes v1, now, so the stage that fades in is the player with their footage.
    Returns the file it used (null: no video, or its length is not known yet and it goes the usual way after settle). */
function firstCut(ctx: ArriveCtx): FlowFile | null {
  const f = ctx.files.find((x) => isVideo(x.type));
  const h = f ? heldFor(f) : undefined;
  if (!f || !h?.url || !h.duration) return null;
  const tl = sel.mainTimeline(getState(), ctx.projectId);
  if (!tl) return null;
  const { url, duration } = h;
  let made: string | null = null;
  try {
    flushSync(() => { made = actions.firstCut(ctx.projectId, tl.id, { src: url, duration: Math.max(1, duration), label: labelOf(f.name) }); });
    // what the player's mount queued (its size, its place in the address) is done before anything is measured
    flushSync(() => {});
  } catch (e) { console.error('[flow] first cut failed', e); }
  if (!made) return null;
  // the player's own entrances are jumped to their end, like everything else that mounted for the flow
  void getComputedStyle(ctx.root).opacity;
  ctx.root.getAnimations({ subtree: true }).forEach((a) => {
    if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) return;
    const t = a.effect?.getComputedTiming();
    if (!t || !Number.isFinite(Number(t.endTime))) return;
    try { a.finish(); } catch { /* already gone */ }
  });
  return f;
}

/* ====================================================================================================
   what AVA says, in the prompt's own words
   ==================================================================================================== */

interface Words { making: string; a: string; material: string | null; plural: boolean }

function wordsOf(prompt: string): Words {
  const making = /\b(commercial|advert|ad|spot|trailer|teaser|promo|reel|film|video)\b/i.exec(prompt)?.[1].toLowerCase() ?? 'video';
  const material = /\b(footage|clips?|recordings?|rushes|takes)\b/i.exec(prompt)?.[1].toLowerCase() ?? null;
  return { making, a: /^[aeiou]/.test(making) ? 'an' : 'a', material, plural: !!material && material !== 'footage' && material.endsWith('s') };
}

const CHIP_TIMELINE = 'Start from timeline';
const chipDescribe = (w: Words) => `Describe the ${w.making}`;

/** `footage`: 'on' when their video is already v1 on the stage, 'coming' when it lands just after the flow settles */
function lines(ctx: ArriveCtx, footage: 'on' | 'coming' | null): { reply: string; suggestions: string[] } {
  const w = wordsOf(ctx.prompt);
  const into = `${w.a} ${w.making}`;
  if (footage) {
    return {
      reply: `I opened the **Editor** because your footage is here: it’s ${footage === 'on' ? 'on' : 'going onto'} the stage as **v1**, ready to cut into ${into}.\nTell me the length and the feel, and I’ll cut a first version.`,
      suggestions: [chipDescribe(w), CHIP_TIMELINE],
    };
  }
  if (w.material) {
    const there = w.material === 'footage' ? 'there’s footage' : w.plural ? `there are ${w.material}` : `there’s a ${w.material}`;
    return {
      reply: `I opened the **Editor** because ${there} to cut into ${into}.\nDrop ${w.plural ? 'them' : 'it'} on the stage and I’ll cut a first version.`,
      suggestions: [CHIP_TIMELINE, chipDescribe(w)],
    };
  }
  return {
    reply: `I opened the **Editor** because ${ctx.analysis.reason}.\nDrop your footage on the stage, or describe the ${w.making} and I’ll cut a first version.`,
    suggestions: [CHIP_TIMELINE, chipDescribe(w)],
  };
}

/** AVA's two suggestions do what they say. The scripted engine does not know them (it would read "Start from
    timeline" as a request for a new project), so a click on one is answered here, for as long as this project is
    open. */
function answerChips(ctx: ArriveCtx) {
  const { thread, projectId } = ctx;
  if (!thread) return;
  const w = wordsOf(ctx.prompt);
  const here = () => getLocation().path.startsWith(`/p/${projectId}`);
  const hasCut = () => { const st = getState(); const tl = sel.mainTimeline(st, projectId); return sel.versions(st, projectId).length > 0 || !!(tl && st.comps?.[tl.id]?.tracks.length); };
  const acts: Record<string, () => string> = {
    [CHIP_TIMELINE]: () => {
      // the blank stage's own way in opens the timeline with the media panel beside it
      const card = document.querySelector<HTMLElement>(`.vv[data-id="${projectId}"] .vv-start-card[data-start="timeline"]`);
      if (card) card.click();
      else actions.setTimelineOpen(true);
      return hasCut()
        ? 'The timeline is open under your footage. Trim and reorder there, or tell me the cut you want.'
        : 'The timeline is open, with your media beside it. Drag a clip onto the track to begin.';
    },
    [chipDescribe(w)]: () => {
      window.setTimeout(() => document.querySelector<HTMLElement>('.side textarea.av-ta, .ava-dock textarea')?.focus({ preventScroll: true }), 0);
      return `Tell me who it’s for, how long it should run and the one thing it has to say. I’ll cut a first version from that.`;
    },
  };
  const onClick = (e: MouseEvent) => {
    const chip = e.target instanceof Element ? e.target.closest('.av-sug') : null;
    const text = chip?.textContent?.trim() ?? '';
    const act = chip && here() ? acts[text] : undefined;
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    actions.avaPush(thread, { role: 'user', authorId: getState().viewer.personId, text });
    avaReply(thread, act());
  };
  document.addEventListener('click', onClick, true);
  const off = onNavigate(() => {
    if (here()) return;
    off();
    document.removeEventListener('click', onClick, true);
  });
}

/* ====================================================================================================
   the arrival
   ==================================================================================================== */

export function arrive(ctx: ArriveCtx) {
  const { tl, T, E, dash } = ctx;

  // their footage, if they brought any, is the first cut before the stage is measured
  const used = firstCut(ctx);

  // the hero's dot field has no place here: it goes as the stage comes
  if (dash.bg) tl.to(dash.bg, { opacity: 0 }, { ...T.dots, easing: E.SOFT });

  /* ---------- 720–1100: the tool rail's icons, where they live, behind the edge that is travelling to them ---------- */
  ctx.stagger(ctx.qa('.vv > .ad .ad-rail > *'), { opacity: 0 }, { ...ED.rail, easing: E.SOFT });
  // (the media panel is closed when a project opens; if that ever changes it simply fades with the rail)
  ctx.stagger(ctx.qa('.vv > .ad > :not(.ad-rail)'), { opacity: 0 }, { at: ED.rail.at, duration: 300, easing: E.SOFT });

  /* ---------- 520–1000: the edge uncovers the stage ----------
     Left of the travelling edge is still the panel it belongs to (the left menu, becoming the tool rail); the stage
     lives to its right. So nothing of the stage is ever drawn left of the edge: a piece that reaches under it (the
     frame on a narrow window, a wide player) is uncovered as the edge retreats, instead of the hairline crossing it.
     Done without touching the stage: a cover in the page's own colour rides exactly with the edge (same distance,
     same curve), held between the rail and the line. On a wide window nothing is under it and it does nothing. */
  const rail = ctx.dest.rail;
  const stageEl = ctx.q('.vv-stage');
  if (ctx.travelers.edge && dash.sidebar && dash.geo.sidebar && rail && stageEl) {
    const sr = dash.geo.sidebar;
    const rr = ctx.rect(rail);
    const x0 = sr.x + sr.w; // the edge's right side when it leaves
    const x1 = rr.x + rr.w; // and when it has landed: the rail's outer edge, where the stage begins
    if (x0 - x1 > 1) {
      const cover = document.createElement('div');
      cover.className = 'flow-cover';
      Object.assign(cover.style, { left: `${x1}px`, top: `${rr.y}px`, width: `${x0 - x1}px`, height: `${rr.h}px` });
      const fill = document.createElement('i');
      fill.style.background = getComputedStyle(stageEl).backgroundColor;
      cover.append(fill);
      ctx.layer.append(cover);
      tl.between(cover, T.edge.at, T.edge.at + T.edge.duration);
      // the left menu's quiet contents are still dissolving left of the edge (they are clipped by it): they are
      // drawn over this cover, not hidden by it. A step on the clock, so nothing is left on the element.
      tl.step(dash.sidebar, 'zIndex', '401', '401', 0);
      tl.add(fill, { transform: ['translateX(0px)', `translateX(${px(x1 - x0)})`] }, { ...T.edge, easing: E.SOFT });
    }
  }

  /* ---------- 580–1140: the stage, from its centre outward ---------- */
  const at = T.stage.at;
  const gap = T.stage.stagger;
  /** opacity + scale .975 → 1 about `c`: the piece starts that much nearer the centre and settles outward */
  const outward = (el: HTMLElement | null, c: { x: number; y: number }, start: number, duration: number, easing: string = E.ENTER, fade: number = T.stage.fade + 60) => {
    if (!el) return;
    const r = ctx.rect(el);
    if (!r.w && !r.h) return; // not laid out: nothing to bring in
    const m = centre(r);
    const k = 1 - ED.scale;
    // two tracks: the position on its curve, the opacity on SOFT (on ENTER a piece is half there within a frame
    // or two, and a run of pieces reads as a run of pops)
    tl.from(el, { transform: `translate(${px((c.x - m.x) * k)}, ${px((c.y - m.y) * k)}) scale(${ED.scale})` }, { at: start, duration, easing });
    tl.from(el, { opacity: 0 }, easing === E.ENTER ? { at: start, duration: Math.min(duration, fade), easing: E.SOFT } : { at: start, duration, easing });
  };

  const start = ctx.q('.vv-stage > .vv-start');
  const area = ctx.q('.vv-stage > .vv-area');
  if (start) {
    // the blank stage: fanned frames, a name, three ways in
    const frames = ctx.q('.vv-start-stage');
    const copy = ctx.q('.vv-start-copy');
    const boxes = [frames, copy].filter((el): el is HTMLElement => !!el).map((el) => ctx.rect(el)).filter((r) => r.w > 0 && r.h > 0);
    const c = boxes.length
      ? centre({
        x: Math.min(...boxes.map((r) => r.x)), y: Math.min(...boxes.map((r) => r.y)),
        w: Math.max(...boxes.map((r) => r.x + r.w)) - Math.min(...boxes.map((r) => r.x)),
        h: Math.max(...boxes.map((r) => r.y + r.h)) - Math.min(...boxes.map((r) => r.y)),
      })
      : centre(ctx.rect(start));

    // 580: the frame. Its two ghosts start squarely behind it and fan out to where they rest.
    // (the first of the workspace to show: it takes the short fade, so it is half there before the dashboard's
    // ghost has gone)
    outward(frames, c, at, T.stage.duration, E.ENTER, T.stage.fade);
    [ctx.q('.vv-start-ghost.g1'), ctx.q('.vv-start-ghost.g2')].forEach((g, i) => {
      if (g) tl.from(g, { transform: 'translate(0%, 0%) scale(1) rotate(0deg)' }, { at: ED.fan.at + i * ED.fan.stagger, duration: ED.fan.duration, easing: E.TRAVEL });
    });

    // 640: the label and the title; the line under them a breath later
    outward(ctx.q('.vv-start-k'), c, at + gap, ED.copy.duration);
    outward(ctx.q('.vv-start-h'), c, at + gap, ED.copy.duration);
    outward(ctx.q('.vv-start-p'), c, at + gap + ED.copy.line, ED.copy.duration);

    // 700, 760: the ways in, the middle one first and the others around it (in a row or, on a narrow stage, a column)
    const grid = ctx.q('.vv-start-grid');
    const g = grid ? centre(ctx.rect(grid)) : c;
    let ring = -1;
    let last = -Infinity;
    ctx.qa('.vv-start-card')
      .map((el) => { const m = centre(ctx.rect(el)); return { el, d: Math.hypot(m.x - g.x, m.y - g.y) }; })
      .sort((a, b) => a.d - b.d)
      .forEach(({ el, d }) => {
        if (d - last > 2) ring += 1;
        last = d;
        outward(el, c, at + gap * (2 + ring), ED.cards.duration);
      });
    // anything else the blank stage shows (the plain empty message, for someone who cannot start)
    ctx.qa('.vv-stage > .vv-empty').forEach((el) => outward(el, centre(ctx.rect(el)), at, T.stage.duration));
  } else if (area) {
    // their footage: the player, then its transport, the same way. A picture this large and this bright is not
    // dark-on-dark like the blank frames: on ENTER it would be two thirds there within 60ms, a flash. It takes the
    // travelers' curve instead (a confident start, a long soft landing), so it comes up with the pill still in view.
    const frame = ctx.q('.vv-frame') ?? area;
    const c = centre(ctx.rect(frame));
    outward(area, c, at, ED.footage.duration, E.TRAVEL);
    outward(ctx.q('.vv-stage > .vv-tr-row'), c, at + gap * 2, ED.transport.duration);
  }

  /* ---------- 860–1300: the timeline strip rises into place, last (with the timeline under it, when it is open) ---------- */
  const rise = { transform: `translateY(${ED.strip.rise}px)` };
  [ctx.q('.vv-stage > .vv-tlsec'), ctx.q('.vv-stage > .vv-tl-wrap'), ctx.q('.prj-floor')].forEach((el) => {
    if (!el) return;
    tl.from(el, { transform: rise.transform }, { at: ED.strip.at, duration: ED.strip.duration, easing: E.ENTER });
    tl.from(el, { opacity: 0 }, { at: ED.strip.at, duration: 360, easing: E.SOFT });
  });

  /* ---------- nothing pops: whatever is left without a track fades with the stage ---------- */
  const bare = (el: Element) => el.getAnimations({ subtree: true }).length === 0 && getComputedStyle(el).display !== 'none';
  ctx.qa('.vv-stage > *, .vv > :not(.ad):not(.vv-stage)').filter(bare).forEach((el) => {
    tl.from(el, { opacity: 0 }, { at, duration: T.stage.fade + 60, easing: E.SOFT });
  });
  // the header gained a version chip beside the title when the footage became v1: it arrives with the title
  ctx.qa('.ptb-l > *, .ptb-r > *').filter(bare).forEach((el) => {
    tl.from(el, { opacity: 0 }, { at: T.header.at, duration: T.header.fade, easing: E.SOFT });
    tl.from(el, { transform: 'translateY(4px)' }, { at: T.header.at, duration: T.header.duration, easing: E.ENTER });
  });

  /* ---------- AVA: why the Editor, and what to do next ---------- */
  const coming = !used && ctx.mode !== 'phone' && ctx.files.some((f) => isVideo(f.type) && !!heldFor(f));
  arriveAva(ctx, lines(ctx, used ? 'on' : coming ? 'coming' : null));

  /* ---------- once the flow has settled ---------- */
  ctx.after(() => {
    answerChips(ctx);

    // everything else they attached goes onto the timeline, the way a drop on the stage would put it there.
    // (A video whose length was not known in time is among them: the stage makes it the first cut itself.)
    const rest = ctx.files.filter((f) => f !== used).map((f): TimelineAdd | null => {
      const h = heldFor(f);
      if (!h) return null;
      const label = labelOf(f.name);
      if (f.type.startsWith('audio/')) return { lane: 'music', label, src: URL.createObjectURL(h.file) };
      if (f.type.startsWith('image/')) { const src = URL.createObjectURL(h.file); return { lane: 'video', label, src, poster: src, duration: 5 }; }
      if (isVideo(f.type)) return { lane: 'video', label, src: h.url ?? URL.createObjectURL(h.file), duration: h.duration ?? undefined };
      return null;
    }).filter((x): x is TimelineAdd => !!x);
    if (!rest.length || ctx.mode === 'phone') return;
    window.setTimeout(() => {
      // still in this project's Editor (the timeline listens there)
      if (!document.querySelector(`.vv.editor[data-id="${ctx.projectId}"]`)) return;
      rest.forEach(addToTimeline);
    }, ED.media);
  });
}
