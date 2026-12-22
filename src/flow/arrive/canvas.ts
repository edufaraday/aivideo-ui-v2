/* The Canvas's arrival (see MOTION.md, "Per view"). Shared code has already put the travelers on the clock:
   input → AVA's composer, chip → the Canvas tab, the left edge off the screen, and the header.
   This file brings in what is the Canvas's own, and says what happens once the flow has settled.

   THE DOT FIELD BECOMES THE GRID
   The dashboard's hero sits on a dotted table (.hm-bg: one dot every 24px, soft at the edges). The board is a
   dotted grid too. So the dots never go away and never move:
   - When the project is measured (well before 520) the board's camera is placed at 100% with its grid on the
     hero's lattice: every dot of the board is exactly where a dot of the hero is, or would be.
   - A copy of the board's grid (same gradient, same size, same position) is laid over the board in the travelers'
     layer, cut into rings around the hero's centre. The rings are a partition of unity (their masks add up to 1
     everywhere, and they blend by addition), so with all of them shown the copy IS the grid, pixel for pixel.
   - 520–800 the core ring comes in as the hero's own field goes out, on the same curve: where both have dots, a
     dot only changes from the hero's colour to the board's. 580–880 the ring along the hero's own edge follows,
     700–1000 the one beyond it: the field grows to full bleed. To the left it is uncovered by the sidebar's edge
     as that glides off.
   - 1000 the board's real grid switches on under the copy and the copy goes. Nothing changes on screen.
   Only opacity and transform animate (rule 4). The copy lies over the board, so where the island, the zoom pill
   or the search will float it is cut out and kept as a separate patch, which fades out exactly as the piece
   under it fades in: a dot is never drawn over chrome, and never missing before the chrome is there. The six
   scenes are patched the same way (their fill lets some of the grid through, and the patch ends there).

   THE STORYBOARD, ON THE CLOCK
   AVA lays a six-scene storyboard on the board: real frames and captions, added through the kit in one undoable
   step (so they are kept, movable, renamable and deletable like anything drawn by hand, and are never made
   twice). They are added when the project mounts, undrawn, and land one after the other from 620 while the
   dashboard is still dissolving, so the board is never an empty page. The camera does not move. (Reduced motion
   and phones lay them after the flow.) */
import { flushSync } from 'react-dom';
import { getState } from '@/data/store';
import type { Aspect } from '@/data/types';
import { readBoard, uid, writeBoard, type BoardObject, type Cam } from '@/canvaskit';
import { BOARD_Y, boardLaid, boardOf } from '@/screens/project/canvas/boardPort';
import { BOARD_KEY } from '@/screens/project/canvas/canvasDoc';
import type { ArriveCtx, Rect } from '../flow';
import { arriveAva } from './ava';

/* ====================================================================================================
   numbers
   ==================================================================================================== */

/** the dot field → grid (ms on the flow's clock) */
const FIELD = {
  /** the hero's field out, the core ring in: the same window and curve, so the two always add up */
  core: { at: 520, duration: 280 },
  /** each further ring: when the first starts, how long one takes, how far apart they start */
  ring: { at: 580, duration: 300, step: 120 },
} as const;
/** the floating chrome: the island, then the zoom pill, then the search and Present */
const CHROME = { island: { at: 860, duration: 300 }, zoom: { at: 800, duration: 300 }, search: { at: 840, duration: 280, stagger: 40 } } as const;
/** the board's own content, on the clock: the title block comes up with the field; the six scenes land one after
    the other while the dashboard is still dissolving, so the middle of the screen is never empty */
const CONTENT = { title: { at: 780, duration: 400 }, scenes: { at: 620, step: 70, duration: 300, from: 0.96 } } as const;
/** the storyboard when it is laid after the flow instead (reduced motion; real ms): a scene every `step`, each
    landing over `land`; then the camera, when the scenes do not fit the board at 100% */
const BOARD = { step: 90, land: 420, fitAt: 560, fit: 720 } as const;
/** room the canvas's floating chrome takes (the kit's own defaults: top bar, island, zoom pill) */
const INSET = { t: 72, r: 32, b: 76, l: 96 } as const;
/** the kit draws its grid one dot per 24 world px */
const GRID = 24;

/* ====================================================================================================
   the storyboard: six scenes drawn from the prompt
   ==================================================================================================== */

interface Scene { title: string; caption: string }

/** what "it should be about": a short noun phrase from the prompt, or '' when it does not say */
function subjectOf(prompt: string): string {
  const m = /\b(?:should|will|would|could|must|has to|needs to|is going to)\s+be\s+(?:all\s+)?about\s+([^.!?…\n]+)/i.exec(prompt)
    ?? /\b(?:it'?s|it’s|it is|that'?s|that’s)\s+(?:all\s+)?about\s+([^.!?…\n]+)/i.exec(prompt)
    ?? /\babout\s+([^.!?…\n]+)/i.exec(prompt);
  if (!m) return '';
  let s = m[1].replace(/\s+/g, ' ').trim();
  // a clause is not a subject ("about how it grips wet rock")
  if (/^(?:how|why|what|when|where|whether|who)\b/i.test(s)) return '';
  for (let i = 0; i < 4; i++) s = s.replace(/^(?:our|my|the|a|an|this|that|these|those|your|their|its|some|new|brand[- ]new|latest|upcoming)\s+/i, '');
  // stop where the description starts
  s = s.split(/\s+(?:that|which|who|where|when|because|so|and|with|for|in|on|at|from|to)\b|[,;:(]/i)[0].trim();
  const words = s.split(' ').filter(Boolean).slice(0, 4);
  s = words.join(' ').replace(/[^\p{L}\p{N}'’ &+-]/gu, '').trim();
  return s.length >= 2 && s.length <= 32 ? s : '';
}

/** Six scenes for what was asked. The beats depend on the kind of piece; the subject is named where it enters. */
function storyboard(prompt: string): { scenes: Scene[]; arc: string } {
  const subject = subjectOf(prompt);
  const selling = /\b(?:ads?|advert\w*|commercials?|spots?|promos?|campaigns?|launch\w*|products?|brands?|sale|offers?)\b/i.test(prompt);
  const telling = /\b(?:story|stories|short film|film|narrative|tale|episode|fiction|character)\b/i.test(prompt);
  const showing = /\b(?:explainer|tutorial|how[- ]to|walk-?through|demo|onboarding|lesson|course|guide)\b/i.test(prompt);

  let beats: string[];
  let arc: string;
  if (showing && !selling) {
    beats = ['The question', subject ? `Why the ${subject} matters` : 'Why it matters', 'Step one', 'Step two', 'The result', 'What to do next'];
    arc = 'from the question to the next step';
  } else if (telling && !selling) {
    beats = ['Opening image', subject ? `Meet the ${subject}` : 'The setup', 'The turn', 'The struggle', 'The payoff', 'Closing image'];
    arc = 'from the opening image to the closing one';
  } else {
    beats = subject
      ? ['Hook', 'The problem', `Meet the ${subject}`, 'Proof it works', 'The offer', 'Call to action']
      : ['Hook', 'Problem', 'Product', 'Proof', 'Offer', 'Call to action'];
    arc = 'from the hook to the call to action';
  }
  return { scenes: beats.map((caption, i) => ({ title: `Scene ${i + 1}`, caption })), arc };
}

const RATIO: Record<Aspect, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '3:4': 3 / 4, '21:9': 21 / 9 };

interface Plan { cols: number; rows: number; w: number; h: number; gapX: number; gapY: number; width: number; height: number }

/** Where six frames go: three across (a strip of six for tall work), sized so a row fits the board at 100%. */
function planFor(aspect: Aspect, availW: number): Plan {
  const ar = RATIO[aspect] ?? 16 / 9;
  const tall = ar < 0.7;
  const cols = tall ? 6 : 3;
  const rows = 6 / cols;
  const gapX = 24;
  // a frame's name sits above it, so rows are further apart than columns
  const gapY = 56;
  const fit = Math.floor((availW - (cols - 1) * gapX) / cols / 8) * 8;
  const w = Math.max(tall ? 184 : 240, Math.min(tall ? 240 : 400, fit));
  const h = Math.round(w / ar);
  return { cols, rows, w, h, gapX, gapY, width: cols * w + (cols - 1) * gapX, height: BOARD_Y + rows * h + (rows - 1) * gapY };
}

/** the scenes as board objects: a frame each (named Scene n) with its caption inside (so it moves with the frame) */
function objectsFor(scenes: Scene[], plan: Plan): { objects: BoardObject[]; ids: { frame: string; caption: string }[] } {
  const at = new Date().toISOString();
  const frames: BoardObject[] = [];
  const captions: BoardObject[] = [];
  const ids: { frame: string; caption: string }[] = [];
  scenes.forEach((sc, i) => {
    const x = (i % plan.cols) * (plan.w + plan.gapX);
    const y = BOARD_Y + Math.floor(i / plan.cols) * (plan.h + plan.gapY);
    const frame = uid();
    const caption = uid();
    frames.push({ id: frame, kind: 'frame', x, y, w: plan.w, h: plan.h, title: sc.title, by: 'ava', at });
    captions.push({ id: caption, kind: 'text', x: x + 12, y: y + 10, w: plan.w - 24, text: sc.caption, color: 'grey', by: 'ava', at });
    ids.push({ frame, caption });
  });
  return { objects: [...frames, ...captions], ids };
}

/* ====================================================================================================
   small helpers
   ==================================================================================================== */

const nums = (s: string) => (s.match(/-?\d*\.?\d+/g) ?? []).map(Number);
const px = (n: number) => `${Math.round(n * 1000) / 1000}px`;

/** the value nearest `near` that is congruent to `phase` modulo `step` */
function snapTo(near: number, phase: number, step: number): number {
  return near + ((((phase - near) % step) + step * 1.5) % step) - step / 2;
}

/** the hero's dot field: where its dots are on screen, and the soft ellipse it fades out along */
function heroField(bg: HTMLElement, box: Rect) {
  const cs = getComputedStyle(bg);
  const tile = nums(cs.backgroundSize)[0] || GRID;
  // "radial-gradient(circle at 1px 1px, …)": the dot's centre inside its tile
  const at = /at\s+(-?[\d.]+)px\s+(-?[\d.]+)px/.exec(cs.backgroundImage);
  const dot = { x: at ? Number(at[1]) : 1, y: at ? Number(at[2]) : 1 };
  // "radial-gradient(85% 80% at 50% 38%, #000 35%, transparent 100%)": the mask
  const mask = cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage ?? '';
  const size = /radial-gradient\(\s*(?:ellipse\s+)?([\d.]+)%\s+([\d.]+)%\s+at\s+([\d.]+)%\s+([\d.]+)%/.exec(mask);
  const stops = [...mask.matchAll(/\)\s*([\d.]+)%/g)].map((m) => Number(m[1]));
  const [rx, ry, cx, cy] = size ? size.slice(1).map(Number) : [85, 80, 50, 38];
  return {
    tile,
    /** screen position of one dot's centre (all the others are a whole number of tiles away) */
    dot: { x: box.x + dot.x, y: box.y + dot.y },
    centre: { x: box.x + (box.w * cx) / 100, y: box.y + (box.h * cy) / 100 },
    rx: (box.w * rx) / 100,
    ry: (box.h * ry) / 100,
    /** the field is whole up to this share of the ellipse, then fades to nothing at its edge */
    solid: Math.min(0.95, (stops.length >= 2 ? stops[0] : 35) / 100),
  };
}

/** The camera the board arrives with: 100%, room for the storyboard that is about to be laid, and the grid on
    the hero's lattice (a shift of at most half a tile, so it is the same composition either way). */
function arrivalCamera(vp: Rect, plan: Plan, hero: ReturnType<typeof heroField> | null): Cam {
  const availW = vp.w - INSET.l - INSET.r;
  const availH = vp.h - INSET.t - INSET.b;
  let x = INSET.l + Math.max(0, (availW - plan.width) / 2);
  let y = INSET.t + Math.min(80, Math.max(24, (availH - plan.height) / 2));
  let z = 1;
  if (hero && hero.tile >= GRID / 2 && hero.tile <= GRID * 2) {
    // the kit's dots sit at the centre of their tile, and the tile starts at the camera's offset
    z = hero.tile / GRID;
    x = snapTo(x, hero.dot.x - hero.tile / 2 - vp.x, hero.tile);
    y = snapTo(y, hero.dot.y - hero.tile / 2 - vp.y, hero.tile);
  } else {
    x = Math.round(x);
    y = Math.round(y);
  }
  return { x, y, z };
}

interface Surface { el: HTMLElement; r: Rect; radius: number }
/** when a piece arrives on the clock (`rest`: what is left of the dots under it once it is there; 0 for a solid
    piece, more for one the grid shows through) */
interface Arrival { at: number; duration: number; easing: string; rest?: number }

/** what floats over the board (island, zoom pill, search, panels): the outermost elements that paint a surface */
function surfaces(root: HTMLElement, vp: HTMLElement, box: Rect): Surface[] {
  const out: Surface[] = [];
  const visit = (el: Element) => {
    if (el === vp || !(el instanceof HTMLElement)) return;
    const cs = getComputedStyle(el);
    // (not visibility: the whole project is hidden by a track until 520, and this runs before that)
    if (cs.display === 'none') return;
    const b = el.getBoundingClientRect();
    const paints = (!/^rgba\(\s*0,\s*0,\s*0,\s*0\s*\)$|^transparent$/.test(cs.backgroundColor) && cs.backgroundColor !== '')
      || cs.backgroundImage !== 'none' || (cs.backdropFilter && cs.backdropFilter !== 'none') || parseFloat(cs.borderTopWidth) > 0;
    // a surface is a piece of chrome, not a wrapper the size of the board
    if (paints && b.width > 0 && b.height > 0 && b.width * b.height < box.w * box.h * 0.5) {
      out.push({ el, r: { x: b.left, y: b.top, w: b.width, h: b.height }, radius: Math.min(parseFloat(cs.borderTopLeftRadius) || 0, b.width / 2, b.height / 2) });
      return;
    }
    [...el.children].forEach(visit);
  };
  [...root.children].forEach(visit);
  return out;
}

const f2 = (n: number) => Math.round(n * 100) / 100;
/** a surface's box inside the field, with half a pixel of air (so a hairline border is never dotted), and its corner */
function holeOf(box: Rect, s: Surface) {
  const x = f2(s.r.x - box.x - 0.5), y = f2(s.r.y - box.y - 0.5), w = f2(s.r.w + 1), h = f2(s.r.h + 1);
  return { x, y, w, h, k: f2(Math.min(s.radius + 0.5, w / 2, h / 2)) };
}

/** a clip for the field: its whole box, minus a rounded hole for every surface floating over the board */
function clipAround(box: Rect, holes: Surface[]): string {
  const f = f2;
  let d = `M0 0H${f(box.w)}V${f(box.h)}H0Z`;
  holes.forEach((s) => {
    const { x, y, w, h, k } = holeOf(box, s);
    d += k > 0
      ? `M${f(x + k)} ${y}H${f(x + w - k)}A${k} ${k} 0 0 1 ${f(x + w)} ${f(y + k)}V${f(y + h - k)}A${k} ${k} 0 0 1 ${f(x + w - k)} ${f(y + h)}H${f(x + k)}A${k} ${k} 0 0 1 ${x} ${f(y + h - k)}V${f(y + k)}A${k} ${k} 0 0 1 ${f(x + k)} ${y}Z`
      : `M${x} ${y}H${f(x + w)}V${f(y + h)}H${x}Z`;
  });
  return `path(evenodd, "${d}")`;
}

/* ====================================================================================================
   the dot field → the board's grid
   ==================================================================================================== */

/** Returns the instant the board's real grid takes over (the board's own content arrives from then), or null when
    the field could not be built (then the caller crossfades). */
function fieldToGrid(
  ctx: ArriveCtx, vp: HTMLElement, cam: Cam, hero: ReturnType<typeof heroField>,
  floating: Surface[], arrivals: Map<HTMLElement, Arrival>,
): number | null {
  const { tl, T, E, dash } = ctx;
  const cv = ctx.q('.cv');
  if (!dash.bg || !cv) return null;
  const box = ctx.rect(vp);
  const cs = getComputedStyle(vp);
  const grid = cs.backgroundImage;
  if (!grid || grid === 'none' || box.w < 10 || box.h < 10) return null;
  const tile = GRID * cam.z;

  /* ---------- the rings: tents along the hero's ellipse that add up to 1 everywhere ---------- */
  const cx = hero.centre.x - box.x;
  const cy = hero.centre.y - box.y;
  const far = Math.max(...[[0, 0], [box.w, 0], [0, box.h], [box.w, box.h]].map(([x, y]) => Math.hypot((x - cx) / hero.rx, (y - cy) / hero.ry)));
  // breakpoints in units of the ellipse: whole to `solid`, the hero's edge at 1, then the farthest corner. Three
  // rings at most: each is a layer the size of the board, and three already read as one spreading field.
  const stops = [hero.solid, 1];
  if (far > 1.05) stops.push(far * 1.02);
  const span = stops[stops.length - 1];
  const pc = (r: number) => `${Math.round((r / span) * 100000) / 1000}%`;
  /** the rings' masks for a box whose top-left corner is at (ox, oy) of the board */
  const masksAt = (ox: number, oy: number) => {
    const shape = `ellipse ${px(hero.rx * span)} ${px(hero.ry * span)} at ${px(cx - ox)} ${px(cy - oy)}`;
    return stops.map((_, j) => {
      if (j === 0) return `radial-gradient(${shape}, #000 ${pc(stops[0])}, transparent ${pc(stops[1])})`;
      if (j === stops.length - 1) return `radial-gradient(${shape}, transparent ${pc(stops[j - 1])}, #000 ${pc(stops[j])})`;
      return `radial-gradient(${shape}, transparent ${pc(stops[j - 1])}, #000 ${pc(stops[j])}, transparent ${pc(stops[j + 1])})`;
    });
  };

  /* ---------- the copy of the grid, in the travelers' layer, under every other traveler ---------- */
  const div = (cls: string) => { const el = document.createElement('div'); el.className = cls; return el; };
  const field = div('flow-field');
  field.setAttribute('data-flow-traveler', 'field');
  Object.assign(field.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
  const wipe = div('flow-field-wipe');
  const inner = div('flow-field-in');
  let swap = FIELD.core.at + FIELD.core.duration;
  /** the rings, each on the clock: the core with the hero's field, the others after it, outward */
  const ringsInto = (parent: HTMLElement, ox = 0, oy = 0) => masksAt(ox, oy).forEach((mask, j) => {
    const ring = document.createElement('i');
    Object.assign(ring.style, {
      backgroundImage: grid,
      backgroundSize: `${px(tile)} ${px(tile)}`,
      backgroundPosition: `${px(cam.x - ox)} ${px(cam.y - oy)}`,
      maskImage: mask,
      webkitMaskImage: mask,
    });
    parent.append(ring);
    const o = j === 0 ? FIELD.core : { at: FIELD.ring.at + (j - 1) * FIELD.ring.step, duration: FIELD.ring.duration };
    tl.from(ring, { opacity: 0 }, { ...o, easing: E.SOFT });
    swap = Math.max(swap, o.at + o.duration);
  });

  // Where a piece of chrome will float, the copy is cut out and kept as a patch of its own. The patch goes exactly
  // as the piece under it comes (same window, same curve), which is what the real grid will look like under it:
  // no dot over the chrome, and no hole in the field before the chrome is there.
  const main = div('flow-field-main');
  main.style.clipPath = clipAround(box, floating);
  ringsInto(main);
  inner.append(main);
  floating.forEach((s) => {
    let when: Arrival | undefined;
    for (let n: HTMLElement | null = s.el; n && n !== cv && !when; n = n.parentElement) when = arrivals.get(n);
    // nothing brings it in: it is there from 520, and the field stays clear of it
    if (!when) return;
    const { x, y, w, h, k } = holeOf(box, s);
    const patch = div('flow-field-patch');
    Object.assign(patch.style, { left: px(x), top: px(y), width: px(w), height: px(h), borderRadius: px(k) });
    // a layer the size of the piece, not of the board: the same dots (the grid and the masks are offset by the
    // patch's corner, on a whole pixel so they are drawn exactly as in the field)
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const shift = div('flow-field-main');
    Object.assign(shift.style, { inset: 'auto', left: px(ix - x), top: px(iy - y), width: px(Math.ceil(w) + 2), height: px(Math.ceil(h) + 2) });
    ringsInto(shift, ix, iy);
    patch.append(shift);
    inner.append(patch);
    tl.to(patch, { opacity: when.rest ?? 0 }, { at: when.at, duration: when.duration, easing: when.easing });
  });
  wipe.append(inner);
  field.append(wipe);
  ctx.layer.prepend(field);

  /* ---------- on the clock ---------- */
  // the hero's own field goes as the core ring comes: same window, same curve
  tl.to(dash.bg, { opacity: 0 }, { ...FIELD.core, easing: E.SOFT });
  const veil = dash.stage?.querySelector<HTMLElement>('.hm-fade');
  if (veil) tl.to(veil, { opacity: 0 }, { ...FIELD.core, easing: E.SOFT });

  // to the left, the dots are uncovered by the sidebar's edge as it glides off: a window that travels with the
  // edge, and the field inside it travelling the other way, so the dots themselves stay put
  const side = dash.geo.sidebar;
  const sweep = side && ctx.travelers.edge ? Math.max(0, side.x + side.w - box.x) : 0;
  if (sweep > 0) {
    tl.add(wipe, { transform: [`translateX(${px(sweep)})`, 'translateX(0px)'] }, { ...T.edge, easing: E.SOFT });
    tl.add(inner, { transform: [`translateX(${px(-sweep)})`, 'translateX(0px)'] }, { ...T.edge, easing: E.SOFT });
    swap = Math.max(swap, T.edge.at + T.edge.duration);
  }

  // the hand-over: the board's real grid under the copy, the copy gone. Same dots, same places.
  tl.step(vp, 'backgroundImage', 'none', grid, swap);
  tl.hide(field, swap);
  return swap;
}

/* ====================================================================================================
   arrive
   ==================================================================================================== */

export function arrive(ctx: ArriveCtx) {
  const { tl, T, E, dash, projectId } = ctx;
  // A plain start (the Canvas button on Home, without asking AVA): the board opens as it is, with its own ways in.
  // Nobody asked for a storyboard, so none is laid.
  if (!ctx.thread) { ctx.after(() => boardLaid(projectId)); return; }
  const vp = ctx.q('.ck2-vp');
  const stage = boardOf(projectId);
  const aspect = getState().projects.find((p) => p.id === projectId)?.aspect ?? '16:9';
  const vr = vp ? ctx.rect(vp) : null;
  const plan = planFor(aspect, vr ? vr.w - INSET.l - INSET.r : 912);
  const board = storyboard(ctx.prompt);

  /* ---------- the camera: 100%, on the hero's lattice, with room for what is about to be laid ---------- */
  const hero = dash.bg && dash.bg.isConnected && ctx.mode === 'full' ? heroField(dash.bg, ctx.rect(dash.bg)) : null;
  let cam: Cam | null = null;
  if (stage && vr) {
    cam = arrivalCamera(vr, plan, hero);
    stage.setCamera(cam);
  }

  /* ---------- the storyboard is laid now, not drawn yet: its scenes land on the clock ---------- */
  // (once: a board that already has frames keeps them, and after settle nothing is made again)
  const scenes = ctx.mode === 'full' && stage && cam ? layStoryboard(ctx, board.scenes, plan) : null;
  // at 100% both rows are inside the board: the camera has nothing to do after the flow
  const fits = !!cam && !!vr && cam.z === 1 && cam.x + plan.width <= vr.w - INSET.r + 1 && cam.y + plan.height <= vr.h - INSET.b + 1;

  if (ctx.mode === 'full') {
    // what floats over the board, measured where it rests (before any of it is given a track)
    const cv = ctx.q('.cv');
    const floating = cv && vp && vr ? surfaces(cv, vp, vr) : [];

    /* ---------- the floating chrome ---------- */
    // What stands where the left menu was is uncovered by the menu's edge as it glides off, like the dots: a clip
    // that follows the edge (same window, same curve). Nothing slides; it is simply not there before the edge
    // has passed. These are small pieces, and the clip is paint only.
    const side = dash.geo.sidebar;
    const edge0 = side && ctx.travelers.edge ? side.x + side.w : 0;
    const uncover = (el: HTMLElement, r: Rect) => {
      if (edge0 <= 0 || r.w <= 0 || r.x >= edge0) return;
      const pad = '-120px';
      tl.add(el, { clipPath: [`inset(${pad} ${pad} ${pad} ${px(edge0 - r.x)})`, `inset(${pad} ${pad} ${pad} ${px(-r.x)})`] }, { ...T.edge, easing: E.SOFT });
    };
    const upTo = (at: number, duration: number) => ({ at, duration: Math.max(120, Math.min(duration, T.end - 20 - at)) });
    /** when each piece comes (the dots under it go on the same curve: see fieldToGrid) */
    const arrivals = new Map<HTMLElement, Arrival>();
    const bring = (el: HTMLElement, from: Keyframe, when: Arrival) => {
      // measured where it rests, before its track holds it at its first frame
      const rest = ctx.rect(el);
      tl.from(el, from, when);
      arrivals.set(el, when);
      uncover(el, rest);
    };

    // 860–1160: the island fades up at its place, once the edge has passed it (so it is never wiped in by the
    // hairline: no clip). Opacity on SOFT, the scale on ENTER.
    const island = ctx.q('.ck2-left');
    if (island) {
      const when = { ...upTo(CHROME.island.at, CHROME.island.duration), easing: E.SOFT };
      tl.from(island, { opacity: 0 }, when);
      tl.from(island, { transform: 'scale(.97)' }, { at: when.at, duration: when.duration, easing: E.ENTER });
      arrivals.set(island, when);
    }
    // 800–1100: the zoom pill
    const zoom = ctx.q('.ck2-zoom');
    if (zoom) bring(zoom, { opacity: 0 }, { ...CHROME.zoom, easing: E.SOFT });
    // 840–1160: the search, then Present
    ctx.qa('.cv-actions > *').forEach((el, i) => {
      bring(el, { opacity: 0 }, { ...upTo(CHROME.search.at + i * CHROME.search.stagger, CHROME.search.duration), easing: E.SOFT });
    });
    // whatever else floats over the board (the Layers panel, the media panel, a hint)
    [
      ...ctx.qa('.ck2 > :not(.ck2-vp):not(.ck2-left):not(.ck2-zoom):not(.cv-actions):not(.ck2-screen)'),
      ...ctx.qa('.ck2-screen > *'),
      ...ctx.qa('.cv > :not(.cv-stage):not(style)'),
    ].forEach((el) => bring(el, { opacity: 0 }, { ...CHROME.island, easing: E.SOFT }));

    /* ---------- 620–1270: the six scenes land, one every 70ms, where the hero was ---------- */
    // Each frame is a surface over the field like the chrome (the dots under it dim as it comes: its fill lets
    // 45% of the grid through, and the patch ends exactly there), measured at rest before its tracks hold it.
    const landing = new Set<Element>();
    (scenes ?? []).forEach(({ frame, caption }, i) => {
      const f = ctx.q(`[data-ck-obj="${frame}"]`);
      const c = ctx.q(`[data-ck-obj="${caption}"]`);
      if (!f) return;
      const at = CONTENT.scenes.at + i * CONTENT.scenes.step;
      const when: Arrival = { ...upTo(at, CONTENT.scenes.duration), easing: E.SOFT };
      const fill = f.querySelector<HTMLElement>('.ck2-frame-b');
      if (fill && vp && vr) {
        const fc = getComputedStyle(fill);
        const alpha = /\/\s*([\d.]+%?)\s*\)$/.exec(fc.backgroundColor) ?? /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\s*\)$/.exec(fc.backgroundColor);
        const a = alpha ? (alpha[1].endsWith('%') ? parseFloat(alpha[1]) / 100 : parseFloat(alpha[1])) : 1;
        const fr = ctx.rect(fill);
        floating.push({ el: fill, r: fr, radius: Math.min(parseFloat(fc.borderTopLeftRadius) || 0, fr.w / 2, fr.h / 2) });
        arrivals.set(f, { ...when, rest: Math.max(0, Math.min(1, 1 - a)) });
      }
      const scale = `scale(${CONTENT.scenes.from})`;
      const move = { at: when.at, duration: when.duration, easing: E.ENTER };
      tl.from(f, { opacity: 0 }, when);
      tl.from(f, { transform: scale }, move);
      landing.add(f);
      if (c) {
        // the caption with its frame, as one piece: about the frame's centre
        const origin = `${f.offsetLeft + f.offsetWidth / 2 - c.offsetLeft}px ${f.offsetTop + f.offsetHeight / 2 - c.offsetTop}px`;
        tl.from(c, { opacity: 0 }, when);
        tl.add(c, [{ transform: scale, transformOrigin: origin, offset: 0 }, { transformOrigin: origin, offset: 1 }], move);
        landing.add(c);
      }
    });

    /* ---------- 520–1000: the hero's dot field grows to full bleed and becomes the board's grid ---------- */
    let grid: number | null = null;
    if (vp && cam && hero && Math.abs(hero.tile - GRID * cam.z) < 0.01) {
      try { grid = fieldToGrid(ctx, vp, cam, hero, floating, arrivals); } catch (e) { console.error('[flow] canvas field failed', e); }
    }
    if (grid === null) {
      // no lattice to share (the hero is not there, or the board is not at its scale): a plain crossfade
      if (dash.bg) tl.to(dash.bg, { opacity: 0 }, { at: T.commit, duration: 480, easing: E.SOFT });
      if (vp) tl.from(vp, { opacity: 0 }, { at: T.commit, duration: 480, easing: E.SOFT });
      grid = T.commit + 200;
    }

    /* ---------- the board's own content, once its grid is there: the title block, then anything on it ---------- */
    // The title block comes up with the field (780–1180), not after it: the largest words of the view must not
    // be the last thing to pop in. Opacity on SOFT, the rise on the travelers' curve. (The field's copy still
    // lies over it until the hand-over; it is text on the grid, so the grid is right to show through it.)
    const title = ctx.q('.cv-title');
    if (title) {
      const when = upTo(CONTENT.title.at, CONTENT.title.duration);
      tl.from(title, { opacity: 0 }, { ...when, easing: E.SOFT });
      tl.from(title, { transform: 'translateY(6px)' }, { ...when, easing: E.TRAVEL });
    }
    ctx.qa('.ck2-world [data-ck-node], .ck2-world [data-ck-obj], .ck2-world .cv-empty').filter((el) => !landing.has(el)).forEach((el) => {
      tl.from(el, { opacity: 0 }, { ...upTo(grid + 40, 260), easing: E.SOFT });
    });
  }

  /* ---------- after the flow: AVA lays the storyboard, then says what it did ---------- */
  ctx.after(() => {
    try {
      const still = ctx.mode === 'reduced' || (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
      // the simple variants lay it now (in the full flow it is already on the board, landed on the clock)
      const late = scenes ? null : layStoryboard(ctx, board.scenes, plan);
      if (late && !still) landScenes(ctx, late);
      // the camera takes the whole board in only when the scenes do not fit it at 100%: nothing moves under
      // someone who has started reading
      if ((late || scenes) && !(scenes && fits)) window.setTimeout(() => boardOf(projectId)?.fit({ ms: BOARD.fit }), still ? 0 : BOARD.fitAt);
    } finally { boardLaid(projectId); }
  });

  const why = /\bstoryboards?\b/i.test(ctx.prompt) ? 'you want to plan a storyboard' : ctx.analysis.reason;
  arriveAva(ctx, {
    reply: `I opened this on the **Canvas** because ${why}. I’ve laid out six scenes to start, ${board.arc}. Rename a scene, ask me to draft images for a frame, or drag media in.`,
    suggestions: ['Draft images for Scene 1', 'Write a line for each scene'],
  });
}

/* ====================================================================================================
   after the flow: six scenes on the board
   ==================================================================================================== */

/** Puts the six scenes on the board (one step in its history). Returns their ids, or null when there was nothing
    to lay: the board already has frames, or it is not on screen (then they go into the kit's storage). */
function layStoryboard(ctx: ArriveCtx, scenes: Scene[], plan: Plan): { frame: string; caption: string }[] | null {
  const { projectId } = ctx;
  const key = BOARD_KEY(projectId);
  // once: a board that already has frames keeps them
  if ((readBoard(key) ?? []).some((o) => o.kind === 'frame')) return null;
  const { objects, ids } = objectsFor(scenes, plan);
  const stage = boardOf(projectId);
  if (!stage) {
    // no board on screen (a phone shows the canvas as a list): the kit's own storage, read the next time it opens
    writeBoard(key, [...(readBoard(key) ?? []), ...objects]);
    return null;
  }
  // one step in the board's history, and in the DOM before this returns (so each scene can be brought in)
  flushSync(() => {
    stage.addObjects(objects);
    stage.select([]);
  });
  return ids;
}

/** the scenes land one after the other, in real time (when they were laid after the flow, not on its clock) */
function landScenes(ctx: ArriveCtx, ids: { frame: string; caption: string }[]) {
  const el = (id: string) => ctx.root.querySelector<HTMLElement>(`[data-ck-obj="${id}"]`);
  ids.forEach(({ frame, caption }, i) => {
    const f = el(frame);
    const c = el(caption);
    const o: KeyframeAnimationOptions = { delay: i * BOARD.step, duration: BOARD.land, easing: ctx.E.ENTER, fill: 'backwards' };
    // from .96 to its own size, around the frame's centre (the caption with it, as one piece)
    f?.animate([{ opacity: 0, transform: 'scale(.96)', offset: 0 }], o);
    if (c && f) {
      const origin = `${f.offsetLeft + f.offsetWidth / 2 - c.offsetLeft}px ${f.offsetTop + f.offsetHeight / 2 - c.offsetTop}px`;
      c.animate([{ opacity: 0, transform: 'scale(.96)', transformOrigin: origin, offset: 0 }, { transformOrigin: origin, offset: 1 }], o);
    }
  });
}
