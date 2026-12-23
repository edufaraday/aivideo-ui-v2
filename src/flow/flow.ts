/* The Flow: dashboard → workspace as one continuous interaction (see MOTION.md, the single source of truth).

   startFlow() is called by the dashboard's composer when a studio person presses Enter. From then on one clock
   (FlowTimeline) runs everything on screen:

     letgo     0–520     the dashboard gets quiet around the prompt (its sections and menu dim to a ghost and
                         hold); the project is created and mounted at ~80ms, laid out exactly as it will be, not
                         drawn yet. Esc plays it all back.
     assemble  520–1300  the travelers (input, decision chip, left edge) move to where they live in the project
                         while the project's own parts arrive through the dashboard's ghost, which only then
                         dissolves: a cross-dissolve, never a dip (src/flow/arrive/*).
     settled             the dashboard unmounts, every track is removed, and the view responds.

   The store here is tiny on purpose: App reads it to keep the dashboard mounted as the outgoing layer, the
   composer reads it to lock its field. Everything else is DOM + Web Animations, so React never re-renders a frame
   of the motion. */
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { actions, docHtml, getState } from '@/data/store';
import { isPhone, side } from '@/shell/side';
import type { Aspect, ProjectKind, State } from '@/data/types';
import { getLocation, navigate, onNavigate, routes, type Loc } from '@/app/router';
import { threadKeyFor } from '@/ava/engine';
import { ingest, UPLOADS } from '@/screens/project/media/local';
import { analyze, type Analysis, type FlowView } from './intent';
import { FlowTimeline, type TrackOpts } from './timeline';
import { bake, morph, rectOf, textMirror, type MorphHandle, type MorphOpts, type Rect } from './morph';
import { EASE, T, type Timing } from './timing';
import { arrive as arriveEditor } from './arrive/editor';
import { arrive as arriveCanvas } from './arrive/canvas';
import { arrive as arriveDoc } from './arrive/doc';
import './flow.css';

export type { FlowView, Analysis } from './intent';
export type { MorphHandle, MorphOpts, Rect } from './morph';

/* ====================================================================================================
   the store
   ==================================================================================================== */

export type FlowPhase = 'idle' | 'letgo' | 'assemble' | 'settled';

/** what the dashboard keeps showing while it is the outgoing layer: its address, its state, its boxes */
export interface FlowOut { loc: Loc; state: State; sbW: number; mainX: number; mainW: number }

export interface FlowSnapshot {
  phase: FlowPhase;
  view: FlowView | null;
  projectId: string | null;
  prompt: string;
  /** set from Enter until settle (or cancel): the dashboard is frozen and stays mounted */
  out: FlowOut | null;
  /** the project is mounted alongside the dashboard */
  layered: boolean;
}

const IDLE: FlowSnapshot = { phase: 'idle', view: null, projectId: null, prompt: '', out: null, layered: false };
let snap: FlowSnapshot = IDLE;
const subs = new Set<() => void>();
function set(patch: Partial<FlowSnapshot>) {
  snap = { ...snap, ...patch };
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const getFlow = () => snap;
export function useFlow(): FlowSnapshot {
  return useSyncExternalStore(subscribe, getFlow, getFlow);
}
/** a flow is on screen right now */
export const flowBusy = () => snap.phase === 'letgo' || snap.phase === 'assemble';
/** the prompt a view should start with when the flow is bringing it in */
export function flowSeed(projectId: string, view: FlowView): string | undefined {
  return flowBusy() && snap.projectId === projectId && snap.view === view ? snap.prompt : undefined;
}

/* ====================================================================================================
   contract for src/flow/arrive/*
   ==================================================================================================== */

export interface FlowFile { id: string; name: string; type: string; file?: File }
export type FlowMode = 'full' | 'reduced' | 'phone';

/** the dashboard's parts, as they were at Enter (still mounted, fading, until settle) */
export interface Dash {
  app: HTMLElement;
  sidebar: HTMLElement | null;
  main: HTMLElement;
  stage: HTMLElement | null;
  /** the hero's dot field (.hm-bg). The shared code leaves it alone: each view decides how it goes. */
  bg: HTMLElement | null;
  /** the input pill (form.hm-comp) and its textarea */
  pill: HTMLElement;
  field: HTMLTextAreaElement;
  logo: HTMLElement | null;
  /** boxes measured at Enter, before anything moved */
  geo: { pill: Rect; field: Rect; dots: Rect | null; dot: Rect | null; sidebar: Rect | null; main: Rect; bg: Rect | null };
}

export interface ArriveCtx {
  /** the clock. Add tracks with tl.add / tl.from / tl.to / tl.step / tl.show / tl.hide / tl.between. */
  tl: FlowTimeline;
  /** the timing table (src/flow/timing.ts) and the easings */
  T: Timing;
  E: typeof EASE;
  /** 'full' is the choreography; 'reduced' and 'phone' are crossfades (tracks you add are ignored, after() runs) */
  mode: FlowMode;
  view: FlowView;
  projectId: string;
  prompt: string;
  files: FlowFile[];
  analysis: Analysis;
  /** AVA's first words, when the start gave them (StartOpts.opening) */
  opening?: { reply: string; suggestions?: string[] };
  /** the project screen (.prj), its header (.ptb) and its body (.prj-body) */
  root: HTMLElement;
  header: HTMLElement | null;
  body: HTMLElement;
  /** AVA's dock (aside.ava-dock) when the view has it (Editor, Canvas); its thread key and the prompt's message id.
      `dockNew` is false in the rare case the dock was already open on the dashboard: then it does not arrive, it stays. */
  dock: HTMLElement | null;
  dockNew: boolean;
  thread: string | null;
  messageId: string | null;
  /** the destination input (form) and its textarea, the active tab, the element whose right border the left edge becomes */
  dest: { input: HTMLElement | null; field: HTMLTextAreaElement | null; tab: HTMLElement | null; rail: HTMLElement | null };
  dash: Dash;
  /** the fixed layer above everything, for travelers of your own */
  layer: HTMLElement;
  /** the shared travelers, already on the clock */
  travelers: { input: MorphHandle | null; chip: HTMLElement | null; edge: HTMLElement | null };
  /** a container transform of your own between two elements (see morph.ts) */
  morph(src: HTMLElement, dst: HTMLElement, o: MorphOpts): MorphHandle;
  /** a static copy of an element (computed styles inline), to put in `layer` */
  bake(el: Element): HTMLElement;
  rect(el: Element): Rect;
  /** a hairline of your own in `layer` (hidden until you give it a tl.between / tl.show), e.g. one that draws in
      where a real border will be; pair it with tl.step(el, 'borderLeftColor', 'transparent', color, at) on the real one */
  line(box: Rect, color: string): HTMLElement;
  /** first match inside the project screen / all matches */
  q<E extends HTMLElement = HTMLElement>(sel: string): E | null;
  qa<E extends HTMLElement = HTMLElement>(sel: string): E[];
  /** `from` each element in turn: at, at + stagger, … (a shorthand for the most common arrival) */
  stagger(els: Element[], props: Keyframe, o: TrackOpts & { stagger?: number }): void;
  /** what the view does once the flow has settled (not on the clock): AVA replies, takes start generating… */
  after(fn: () => void): void;
}

export type Arrive = (ctx: ArriveCtx) => void;

/** where each view's travelers land */
const VIEWS: Record<FlowView, {
  route: (id: string) => string;
  /** AVA's dock opens with the view and takes the prompt as its first message */
  ava: boolean;
  /** the destination input and where its text sits, the view's own root, the rail whose right border the edge becomes */
  input: string;
  root: string;
  rail: string | null;
  /** the first thing of the view's own stage (what the lab reports as "stage") */
  stage: string;
  text: 'fade' | 'ride';
  arrive: Arrive;
}> = {
  editor: { route: (id) => routes.project(id), ava: true, input: '.side .av-comp', root: '.vv', rail: '.vv > .ad', stage: '.vv-start-stage, .vv-stage > :not(.vv-start)', text: 'fade', arrive: arriveEditor },
  canvas: { route: (id) => routes.canvas(id), ava: true, input: '.side .av-comp', root: '.cv', rail: null, stage: '.ck2-vp', text: 'fade', arrive: arriveCanvas },
  doc: { route: (id) => routes.doc(id), ava: true, input: '.side .av-comp', root: '.dv', rail: null, stage: '.dv-page', text: 'fade', arrive: arriveDoc },
};

/* ====================================================================================================
   a run
   ==================================================================================================== */

export interface StartOpts {
  prompt: string;
  files?: FlowFile[];
  /** the idea the hero was showing: settles ties, and gives the project its kind and aspect */
  heroIntent?: { id?: string; label?: string; canvas?: boolean; kind?: ProjectKind; aspect?: Aspect } | null;
  /** 4 is quarter speed (⌥ Enter), 8 an eighth (?slow=8) */
  slow?: number;
  /** the project's brief when it is more than the prompt (attached files listed), and its poster */
  brief?: string;
  poster?: string;
  /** A start without AVA (the Doc, Canvas and Editor buttons under the field): no reading of the prompt, nothing
      travels, the dashboard crossfades into a blank project in `view`. The prompt may be empty. */
  plain?: boolean;
  /** the project's name when it is not read from the prompt, the lines its page starts with, who else is on it */
  title?: string;
  blocks?: Parameters<typeof actions.createProject>[0]['blocks'];
  members?: string[];
  /** what the sentence pointed at ("/"): it becomes the first thing the project knows */
  refs?: Parameters<typeof actions.createProject>[0]['refs'];
  /** what AVA says first when the start knows it better than the view does (a skill that was run: its first step) */
  opening?: { reply: string; suggestions?: string[] };
  /** called once the flow has settled (the dashboard is gone) / once Esc has put everything back */
  onSettle?: () => void;
  onCancel?: () => void;
  /* motion lab */
  hold?: boolean;
  view?: FlowView;
  lab?: boolean;
}

interface Run {
  o: StartOpts;
  mode: FlowMode;
  analysis: Analysis;
  view: FlowView;
  tl: FlowTimeline;
  layer: HTMLElement;
  dash: Dash;
  out: FlowOut;
  projectId: string | null;
  thread: string | null;
  messageId: string | null;
  openedAva: boolean;
  /** AVA's dock was already open on the dashboard */
  dockBefore: boolean;
  /** the lab is scrubbing: the clock is in someone's hands, nothing may end the flow behind their back */
  held: boolean;
  watchdog: number;
  ready: boolean;
  gateHeld: boolean;
  cancelling: boolean;
  done: boolean;
  afters: (() => void)[];
  undo: (() => void)[];
  travelers: ArriveCtx['travelers'];
  dest: ArriveCtx['dest'];
  mountTimer: number;
  whenReady: Promise<void>;
  resolveReady: () => void;
}

let run: Run | null = null;

const SLOW_KEY = 'aivideo.flow.slow';
const DEBUG_KEY = 'aivideo.flow.debug';

const media = (q: string) => { try { return window.matchMedia(q).matches; } catch { return false; } };
const later = (fn: () => void, ms = 8) => window.setTimeout(fn, ms);
const snapPx = (n: number) => Math.round(n * (window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1);
const caretToEnd = (ta: HTMLTextAreaElement | null) => {
  if (!ta) return;
  ta.focus({ preventScroll: true });
  const n = ta.value.length;
  try { ta.setSelectionRange(n, n); } catch { /* not a text field any more */ }
};

/** ?slow=N in the address bar slows every flow in this tab until it is closed */
function sessionSlow(): number | undefined {
  try {
    const q = Number(new URLSearchParams(window.location.search).get('slow'));
    if (q > 0) sessionStorage.setItem(SLOW_KEY, String(q));
    const s = Number(sessionStorage.getItem(SLOW_KEY));
    return s > 0 ? s : undefined;
  } catch { return undefined; }
}
sessionSlow();

/** CSS entrances and transitions inside what just mounted are jumped to their end: the flow's tracks are the only
    motion, and everything is measured where it will rest. Loops (spinners, breathing marks) are left alone. */
function finishCss(roots: (Element | null | undefined)[]) {
  roots.forEach((root) => {
    if (!root) return;
    // style must be current for transitions that this very task started
    void getComputedStyle(root).opacity;
    root.getAnimations({ subtree: true }).forEach((a) => {
      if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) return;
      const t = a.effect?.getComputedTiming();
      if (!t || !Number.isFinite(Number(t.endTime))) return;
      try { a.finish(); } catch { /* already gone */ }
    });
  });
}

function findDash(): Dash | null {
  const app = document.querySelector<HTMLElement>('.app');
  const main = app?.querySelector<HTMLElement>(':scope > .main');
  const pill = main?.querySelector<HTMLElement>('.hm-comp');
  const field = pill?.querySelector<HTMLTextAreaElement>('textarea.hm-ta');
  if (!app || !main || !pill || !field) return null;
  const sidebar = app.querySelector<HTMLElement>(':scope > .sb');
  const one = (s: string) => main.querySelector<HTMLElement>(s);
  const dots = one('.hm-dots');
  const dot = one('.hm-dot[aria-pressed="true"] i');
  const bg = one('.hm-bg');
  const shown = sidebar && getComputedStyle(sidebar).display !== 'none' ? sidebar : null;
  return {
    app, sidebar: shown, main, stage: one('.hm-stage'), bg, pill, field,
    logo: shown?.querySelector<HTMLElement>('.sb-logo') ?? null,
    geo: {
      pill: rectOf(pill), field: rectOf(field), dots: dots ? rectOf(dots) : null, dot: dot ? rectOf(dot) : null,
      sidebar: shown ? rectOf(shown) : null, main: rectOf(main), bg: bg ? rectOf(bg) : null,
    },
  };
}

/* The chat is part of the project now (its side panel), so it arrives with the project: nothing docks on its own. */
const incoming = (): { main: HTMLElement | null; dock: HTMLElement | null } => ({
  main: document.querySelector<HTMLElement>('.app > .main:not([data-flow-layer])'),
  dock: null,
});

/* ====================================================================================================
   start
   ==================================================================================================== */

/** Begin the flow from the dashboard. Returns false when it cannot run (no dashboard on screen, one already
    running): the caller then opens the project the plain way. */
export function startFlow(o: StartOpts): boolean {
  if (run || flowBusy()) return false;
  const prompt = o.prompt.trim();
  const found = findDash();
  if ((!prompt && !o.plain) || !found) return false;
  // the pill is measured and copied as it rests: a hover or focus transition still running on it is done now
  finishCss([found.pill]);
  const dash = findDash() ?? found;

  // Every start is the same short passage: the dashboard (its navigation with it) fades and the project comes up
  // under it, with the chat open on what was just typed (buildSimple). The long choreography ('full') is not used.
  const mode = (media('(max-width: 760px)') ? 'phone' : 'reduced') as FlowMode;
  const files = o.files ?? [];
  const read = analyze(prompt, { hasFootage: files.some((f) => f.type.startsWith('video/')), heroIntent: o.heroIntent });
  // a view that was chosen, not read: no words decided it, so none are underlined
  const analysis: Analysis = o.view && o.view !== read.view ? { ...read, view: o.view, matches: [], reason: o.view === 'doc' ? 'this starts with writing it down' : read.reason } : read;
  const view = o.view ?? analysis.view;
  const slow = o.slow ?? sessionSlow() ?? 1;

  const out: FlowOut = { loc: getLocation(), state: getState(), sbW: dash.geo.sidebar?.w ?? 0, mainX: dash.geo.main.x, mainW: dash.geo.main.w };
  const layer = document.createElement('div');
  layer.className = 'flow-layer';
  layer.setAttribute('aria-hidden', 'true');

  const tl = new FlowTimeline();
  tl.rate = 1 / Math.max(0.05, slow);
  let resolveReady = () => {};
  const whenReady = new Promise<void>((r) => { resolveReady = r; });
  const r: Run = {
    o: { ...o, prompt, files }, mode, analysis, view, tl, layer, dash, out,
    projectId: null, thread: null, messageId: null, openedAva: false,
    dockBefore: !!document.querySelector('.app > .ava-dock'), held: !!o.hold, watchdog: 0,
    ready: false, gateHeld: false, cancelling: false, done: false,
    afters: [], undo: [], travelers: { input: null, chip: null, edge: null },
    dest: { input: null, field: null, tab: null, rail: null },
    mountTimer: 0, whenReady, resolveReady,
  };
  run = r;

  // from here the dashboard is frozen: it keeps its address and its state until it is gone. The field locks.
  flushSync(() => set({ phase: 'letgo', view, prompt, projectId: null, layered: false, out }));
  document.body.append(layer);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('popstate', onPop);
  r.undo.push(() => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('popstate', onPop); });

  // Whatever happens to the clock (a tab that stops drawing frames, a screen that never mounts), the app is never
  // left locked: well after the flow should have ended, it is taken to its end.
  const total = (mode === 'full' ? T.end : mode === 'phone' ? T.phone.duration : T.room.duration) * Math.max(1, slow);
  r.watchdog = later(() => { if (run === r && !r.done && !r.held && !r.cancelling) finishNow(r); }, total + 2500);

  if (mode !== 'full') {
    mount(r);
    return true;
  }

  tl.duration = T.end;
  letGo(r);
  tl.cue(T.commit, () => {
    // the travelers leave at 520. If the project is not measured yet (a slow machine), the clock waits here.
    if (!r.ready) { r.gateHeld = true; tl.pause(); tl.seek(T.commit); return; }
    set({ phase: 'assemble' });
  });
  tl.cue(T.end, () => settle(r));
  if (o.hold) later(() => mount(r), 0);
  else {
    tl.play();
    // after the first frames of Phase A are with the compositor, so mounting never delays them
    r.mountTimer = later(() => mount(r), T.mount);
  }
  return true;
}

/* ====================================================================================================
   Phase A: the dashboard lets go
   ==================================================================================================== */

function letGo(r: Run) {
  const { tl, dash } = r;
  const one = (s: string) => dash.main.querySelector<HTMLElement>(s);
  const { pill, field } = dash;

  // the pill keeps the look it has now (focused) whatever happens to focus while the project mounts
  const ps = getComputedStyle(pill);
  const keep = { borderColor: pill.style.borderColor, boxShadow: pill.style.boxShadow, transition: pill.style.transition };
  pill.style.borderColor = ps.borderTopColor;
  pill.style.boxShadow = ps.boxShadow;
  pill.style.transition = 'none';
  r.undo.push(() => { if (pill.isConnected) Object.assign(pill.style, keep); });

  // 0: the send arrow becomes AVA's mark, breathing while AVA reads
  const arrow = pill.querySelector<SVGElement>('.hm-send > .ic');
  const spark = pill.querySelector<HTMLElement>('.hm-send-spark');
  if (arrow && spark) {
    const k = T.lock.duration / T.commit;
    tl.add(arrow, { opacity: [1, 0], transform: ['scale(1)', 'scale(.6)'] }, { at: T.lock.at, duration: T.lock.duration, easing: EASE.SOFT });
    tl.add(spark, { opacity: [0, 1] }, { at: T.lock.at, duration: T.lock.duration, easing: EASE.SOFT });
    tl.add(spark, [
      { transform: 'scale(.6)', offset: 0, easing: EASE.SOFT },
      { transform: 'scale(1)', offset: k, easing: 'ease-in-out' },
      // one slow swell while AVA reads (two quick pulses read as a flicker)
      { transform: 'scale(.9)', offset: k + (1 - k) * 0.5, easing: 'ease-in-out' },
      { transform: 'scale(1)', offset: 1 },
    ], { at: 0, duration: T.commit });
  }

  // Opacity always leaves on SOFT (EXIT still has a fifth left one frame before its end: a blink); EXIT is for
  // the positions only.
  // 0–200: "Would you like to", the three ways to start and the idea dots
  [one('.hm-lead'), one('.hm-start'), one('.hm-dots')].forEach((el) => {
    if (!el) return;
    tl.to(el, { opacity: 0 }, { ...T.lead, easing: EASE.SOFT });
    tl.to(el, { transform: 'translateY(-6px)' }, { ...T.lead, easing: EASE.EXIT });
  });
  // 40–320: the brand headline softens away
  const say = one('.hm-say');
  if (say) {
    tl.to(say, { opacity: 0 }, { ...T.headline, easing: EASE.SOFT });
    tl.to(say, { filter: 'blur(6px)', transform: 'scale(.985)' }, { ...T.headline, easing: EASE.EXIT });
  }
  // What sits under the hero and the left menu's contents do not leave yet: they go quiet and hold, the ghost of
  // the dashboard, and only dissolve (T.ghost) once the workspace is coming up through them. One track each, so
  // Esc plays the same thing back.
  const quiet = (el: HTMLElement, at: number, duration: number, level: number) => {
    const own = parseFloat(getComputedStyle(el).opacity);
    const o = Number.isFinite(own) ? own : 1;
    const span = T.ghost.at + T.ghost.duration - at;
    tl.add(el, [
      { opacity: o, offset: 0, easing: EASE.SOFT },
      { opacity: o * level, offset: duration / span, easing: 'linear' },
      { opacity: o * level, offset: (T.ghost.at - at) / span, easing: EASE.SOFT },
      { opacity: 0, offset: 1 },
    ], { at, duration: span });
  };
  // 60–380 (+30 each): the sections settle a few px lower as they dim
  [...dash.main.querySelectorAll<HTMLElement>('.hm-below > *')].forEach((el, i) => {
    const at = T.below.at + i * T.below.stagger;
    quiet(el, at, T.below.duration, T.below.quiet);
    tl.to(el, { transform: `translateY(${T.below.drop}px)` }, { at, duration: T.below.duration, easing: EASE.SOFT });
  });
  // 0–300: the left menu's contents dim the same way. Its edge stays (it travels in Phase B). What shares the
  // logo's row goes fully (the project's title is about to stand there), and the logo itself steps aside last.
  if (dash.sidebar) {
    [...dash.sidebar.querySelectorAll<HTMLElement>(':scope > :not(.sb-top)')].forEach((el) => quiet(el, T.sidebar.at, T.sidebar.duration, T.sidebar.quiet));
    [...dash.sidebar.querySelectorAll<HTMLElement>('.sb-top > :not(.sb-logo)')].forEach((el) => {
      tl.to(el, { opacity: 0 }, { at: T.sidebar.at, duration: T.sidebar.duration, easing: EASE.SOFT });
    });
  }

  // 140–460: the words that decided the view get a soft underline, swept in. A textarea cannot underline a range,
  // so a transparent copy of its text sits exactly on top of it and only draws the lines.
  if (r.analysis.matches.length) {
    const marks = textMirror(field, { ranges: r.analysis.matches });
    marks.classList.add('flow-marks');
    const fr = dash.geo.field;
    Object.assign(marks.style, { left: `${fr.x}px`, top: `${fr.y}px`, width: `${fr.w}px`, height: `${fr.h}px`, position: 'fixed', margin: '0' });
    r.layer.append(marks);
    // each phrase sweeps left to right as one line, though it is drawn word by word (so it stays on the compositor
    // while the project mounts): every word takes the share of the sweep its width is of the phrase
    r.analysis.matches.forEach((_, n) => {
      const words = [...marks.querySelectorAll<HTMLElement>(`[data-flow-mark="${n}"]`)].map((el) => ({ line: el.querySelector('i'), w: el.getBoundingClientRect().width }));
      const total = words.reduce((sum, x) => sum + x.w, 0) || 1;
      let done = 0;
      words.forEach(({ line, w }) => {
        if (line && w > 0) {
          tl.add(line, { transform: ['scaleX(0)', 'scaleX(1)'] }, {
            at: T.underline.at + n * T.underline.stagger + (done / total) * T.underline.duration,
            duration: Math.max(1, (w / total) * T.underline.duration),
            easing: words.length === 1 ? EASE.SOFT : 'linear',
          });
        }
        done += w;
      });
    });
    // the pill's copy carries the underlines from 520 on
    tl.hide(marks, T.commit);
  }
}

/* ====================================================================================================
   mount: the project is created and laid out under the dashboard, not drawn yet
   ==================================================================================================== */

function mount(r: Run) {
  if (r !== run || r.cancelling || r.projectId) return;
  const v = VIEWS[r.view];
  const hero = r.o.heroIntent;
  flushSync(() => {
    const me = getState().viewer.personId;
    // on the Canvas the brief is printed on the board under the title: the bare prompt there would be the same
    // sentence as AVA's first bubble beside it, readable twice
    const brief = r.o.brief ?? r.o.prompt;
    const id = actions.createProject({
      title: r.o.title ?? r.analysis.title, kind: hero?.kind ?? 'ad', aspect: hero?.aspect, brief: r.view === 'canvas' && brief.trim() === r.o.prompt ? '' : brief,
      canvas: r.view === 'canvas' || !!hero?.canvas, poster: r.o.poster, members: r.o.members, refs: r.o.refs,
      // the page keeps what was said, whichever view the project opens in
      blocks: r.o.blocks ?? (r.o.prompt ? [{ type: 'p', html: docHtml(r.o.prompt) }] : undefined),
    });
    r.projectId = id;
    // what was dropped with the message is the project's media from the first moment, whichever view opens
    const brought = (r.o.files ?? []).map((f) => f.file).filter((f): f is File => !!f);
    if (brought.length) {
      // a project that starts from footage takes the footage's shape, not the shape of an idea that was on screen
      let shaped = false;
      ingest(id, brought, UPLOADS, (u, m) => {
        if (shaped || u.kind !== 'video' || !m.aspect) return;
        shaped = true;
        actions.shapeProject(id, m.aspect);
      });
    }
    if (v.ava && !r.o.plain) {
      // the prompt is the first thing said in this project's conversation with AVA
      r.thread = threadKeyFor(getState(), id);
      r.messageId = actions.avaPush(r.thread, { role: 'user', authorId: me, text: r.o.prompt });
      // on a computer the chat is the project's side panel: it is open on arrival, with these words in it
      if (!isPhone()) side.show('chat');
    }
    navigate(v.route(id));
    set({ projectId: id, layered: true });
  });
  if (r.o.lab && r.projectId) debugIds([...debugIds(), r.projectId]);
  const inc = incoming();
  inc.main?.setAttribute('data-flow-wait', '');
  inc.dock?.setAttribute('data-flow-wait', '');

  // wait until the screen is really there (its passive effects included), then measure and build Phase B
  const t0 = performance.now();
  let stable = 0;
  const check = () => {
    if (r !== run || r.cancelling) return;
    const { main } = incoming();
    const root = main?.querySelector('.prj');
    const there = !!root && !!root.querySelector(v.root)
      && (r.mode !== 'full' || (!!root.querySelector('.ptb-tabs [aria-pressed="true"]') && !!document.querySelector(v.input)))
      && (!r.messageId || r.mode !== 'full' || !!document.querySelector(`.av-u[data-id="${r.messageId}"]`));
    stable = there ? stable + 1 : 0;
    if (stable >= 2 || performance.now() - t0 > 3000) { build(r); return; }
    later(check);
  };
  later(check);
}

/* ====================================================================================================
   Phase B: travelers and arrivals
   ==================================================================================================== */

function ctxFor(r: Run, tl: FlowTimeline, layer: HTMLElement, root: HTMLElement, dock: HTMLElement | null): ArriveCtx {
  const qa = <E extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<E>(sel)];
  return {
    tl, T, E: EASE, mode: r.mode, view: r.view, projectId: r.projectId!, prompt: r.o.prompt, files: r.o.files ?? [], analysis: r.analysis, opening: r.o.opening,
    root, header: root.querySelector<HTMLElement>('.ptb'), body: root.querySelector<HTMLElement>('.prj-body') ?? root,
    dock, dockNew: !r.dockBefore, thread: r.thread, messageId: r.messageId, dest: r.dest, dash: r.dash, layer, travelers: r.travelers,
    morph: (src, dst, o) => morph(tl, layer, src, dst, o),
    bake: (el) => bake(el),
    rect: rectOf,
    line: (box, color) => hairline(layer, 'flow-line', box, color),
    q: <E extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<E>(sel),
    qa,
    stagger: (els, props, o) => els.forEach((el, i) => tl.from(el, props, { ...o, at: o.at + i * (o.stagger ?? 0) })),
    after: (fn) => { r.afters.push(fn); },
  };
}

/** a 1px line of our own (the left edge, the header's hairline, the dock's), drawn in the travelers' layer */
function hairline(layer: HTMLElement, cls: string, box: Rect, color: string): HTMLElement {
  const el = document.createElement('div');
  el.className = cls;
  Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px`, background: color });
  layer.append(el);
  return el;
}

/** Editor and Canvas: the pink send button is never wiped off by the narrowing pill. It is lifted out of the pill's
    copy and pinned to the shell's bottom-right corner, where the composer's own send button lives; it rides there
    and dissolves into that button as the composer's content comes in. */
function carrySend(tl: FlowTimeline, h: MorphHandle, pill: HTMLElement, input: HTMLElement) {
  const real = pill.querySelector<HTMLElement>('.hm-send');
  const baked = h.src.querySelector<HTMLElement>('.hm-send');
  if (!real || !baked) return;
  const sr = rectOf(real);
  if (sr.w <= 0) return;
  const ps = getComputedStyle(pill);
  const send = baked.cloneNode(true) as HTMLElement;
  send.setAttribute('data-flow-copy', 'send');
  const st = send.style;
  st.setProperty('position', 'absolute');
  st.setProperty('margin', '0');
  st.setProperty('inset', 'auto');
  st.setProperty('right', `${h.from.x + h.from.w - sr.x - sr.w - (parseFloat(ps.borderRightWidth) || 0)}px`);
  st.setProperty('bottom', `${h.from.y + h.from.h - sr.y - sr.h - (parseFloat(ps.borderBottomWidth) || 0)}px`);
  st.setProperty('transform-origin', '50% 50%');
  baked.style.setProperty('visibility', 'hidden');
  h.shell.append(send);
  // onto the composer's own send button: centre on centre, at its size (both measured from the bottom-right corner)
  const dest = input.querySelector<HTMLElement>('.av-send, button[type="submit"]');
  const dr = dest ? rectOf(dest) : null;
  let to = 'translate(0px, 0px) scale(.85)';
  if (dr && dr.w > 0) {
    const dx = (dr.x + dr.w / 2 - h.to.x - h.to.w) - (sr.x + sr.w / 2 - h.from.x - h.from.w);
    const dy = (dr.y + dr.h / 2 - h.to.y - h.to.h) - (sr.y + sr.h / 2 - h.from.y - h.from.h);
    to = `translate(${dx}px, ${dy}px) scale(${dr.w / sr.w})`;
  }
  const end = T.inputIn.at + T.inputIn.duration;
  tl.add(send, { transform: ['translate(0px, 0px) scale(1)', to] }, { at: T.input.at, duration: end - T.input.at, easing: EASE.SOFT });
  tl.add(send, { opacity: [1, 0] }, { at: T.inputIn.at, duration: T.inputIn.duration, easing: EASE.SOFT });
}

function build(r: Run) {
  if (r !== run || r.cancelling || r.ready) return;
  const { tl, dash } = r;
  const v = VIEWS[r.view];
  const { main, dock } = incoming();
  const root = main?.querySelector<HTMLElement>('.prj');
  if (!main || !root) { abort(r); return; }

  finishCss([main, dock]);
  main.removeAttribute('data-flow-wait');
  dock?.removeAttribute('data-flow-wait');

  if (r.mode !== 'full') { buildSimple(r, main, root, dock); return; }

  const input = document.querySelector<HTMLElement>(v.input);
  const field = input?.querySelector<HTMLTextAreaElement>('textarea') ?? null;
  const tab = root.querySelector<HTMLElement>('.ptb-tabs [aria-pressed="true"]');
  const rail = v.rail ? root.querySelector<HTMLElement>(v.rail) : null;
  r.dest = { input, field, tab, rail };

  // the caret goes to the destination now, so it is measured and copied the way it will look at the swap: focused
  if (field) { caretToEnd(field); finishCss([input]); }

  /* ---------- the two layers ---------- */
  tl.show(root, T.commit);
  if (dock && !r.dockBefore) tl.show(dock, T.commit);

  /* ---------- the input → the destination input ---------- */
  if (input) {
    // the pill is copied as it will be at 520 (underlines drawn, AVA's mark in the send button)
    tl.peek(T.commit, () => {
      r.travelers.input = morph(tl, r.layer, dash.pill, input, {
        at: T.input.at, duration: T.input.duration, swapAt: T.swap,
        // x eases out of rest and leads, y holds back and lands: one arc with a single speed peak
        easeX: EASE.ARC_X, xDuration: T.input.x, easeY: EASE.ARC_Y,
        // the pill's content goes as the destination's comes: the traveler is never an empty box
        srcOut: { at: T.words.at, duration: T.words.duration, blur: 2 },
        dstIn: { at: T.inputIn.at, duration: T.inputIn.duration },
        anchor: 'br', text: v.text, ranges: r.analysis.matches,
      });
      if (v.text === 'fade' && r.travelers.input) carrySend(tl, r.travelers.input, dash.pill, input);
    });
    if (field) {
      // focusable while its box is hidden; its own text shows at the swap
      tl.step(field, 'visibility', 'visible', 'visible', 0);
      tl.step(field, 'opacity', '0', '1', T.swap);
    }
  } else {
    tl.to(dash.pill, { opacity: 0 }, { at: T.commit, duration: 200, easing: EASE.SOFT });
  }

  /* ---------- the decision chip → the active tab ---------- */
  if (tab && dash.geo.dots) {
    const tr = rectOf(tab);
    const d = dash.geo.dots;
    const fx = snapPx(d.x + d.w / 2 - tr.w / 2);
    const fy = snapPx(d.y + d.h / 2 - tr.h / 2);
    const chip = document.createElement('div');
    chip.className = 'flow-chip';
    chip.setAttribute('data-flow-traveler', 'chip');
    chip.append(bake(tab));
    Object.assign(chip.style, { left: `${fx}px`, top: `${fy}px`, width: `${tr.w}px`, height: `${tr.h}px` });
    // it grows out of the idea dot that was on
    const dot = dash.geo.dot;
    chip.style.transformOrigin = dot ? `${dot.x + dot.w / 2 - fx}px ${dot.y + dot.h / 2 - fy}px` : '50% 50%';
    r.layer.append(chip);
    r.travelers.chip = chip;
    const land = T.chip.at + T.chip.duration;
    tl.add(chip, { opacity: [0, 1] }, { ...T.chipIn, easing: EASE.SOFT });
    tl.add(chip, { transform: ['scale(.6)', 'scale(1)'] }, { ...T.chipIn, easing: EASE.ENTER });
    // One slow lift that the eye can follow (about 25px a frame at its fastest), both axes home together. It sits
    // above the input in the travelers' layer: where their paths cross it passes over the pill, never behind it.
    tl.add(chip, { top: [`${fy}px`, `${tr.y}px`] }, { ...T.chip, easing: 'cubic-bezier(.4, 0, .4, 1)' });
    tl.add(chip, { left: [`${fx}px`, `${tr.x}px`] }, { ...T.chip, easing: 'cubic-bezier(.5, 0, .3, 1)' });
    tl.hide(chip, land);
    tl.show(tab, land);
  }

  /* ---------- the left edge → the rail's edge, or off the screen ---------- */
  if (dash.sidebar && dash.geo.sidebar) {
    const sr = dash.geo.sidebar;
    const sc = getComputedStyle(dash.sidebar);
    const bw = parseFloat(sc.borderRightWidth) || 1;
    const x0 = sr.x + sr.w - bw;
    const edge = hairline(r.layer, 'flow-edge', { x: x0, y: 0, w: bw, h: window.innerHeight }, sc.borderRightColor);
    edge.setAttribute('data-flow-traveler', 'edge');
    r.travelers.edge = edge;
    const land = T.edge.at + T.edge.duration;
    tl.step(dash.sidebar, 'borderRightColor', sc.borderRightColor, 'transparent', T.commit);
    tl.between(edge, T.commit, land);
    // The edge's top end retracts under the header's line in its first 80ms, before it reaches the title that is
    // fading in where the logo was: the hairline never crosses the header band.
    const ptb0 = root.querySelector<HTMLElement>('.ptb');
    const pb = ptb0 ? rectOf(ptb0) : null;
    const top = pb ? Math.max(0, pb.y + pb.h) : 0;
    const k = Math.min(0.5, T.edgeTop.duration / T.edge.duration);
    let x1 = -bw;
    let endClip = `inset(${top}px 0px 0px 0px)`;
    if (rail) {
      const rr = rectOf(rail);
      const rc = getComputedStyle(rail);
      x1 = rr.x + rr.w - (parseFloat(rc.borderRightWidth) || 1);
      endClip = `inset(${Math.max(top, rr.y)}px 0px ${Math.max(0, window.innerHeight - rr.y - rr.h)}px 0px)`;
      tl.step(rail, 'borderRightColor', 'transparent', rc.borderRightColor, land);
    }
    tl.add(edge, { transform: ['translateX(0px)', `translateX(${x1 - x0}px)`] }, { ...T.edge, easing: EASE.SOFT });
    tl.add(edge, [
      { clipPath: 'inset(0px 0px 0px 0px)', offset: 0, easing: EASE.SOFT },
      { clipPath: `inset(${top}px 0px 0px 0px)`, offset: k, easing: EASE.SOFT },
      { clipPath: endClip, offset: 1 },
    ], { ...T.edge });
    // The edge closes the left menu: what is still drawn of it (its quiet contents) is only ever left of the line,
    // so the hairline never runs through them and the workspace is uncovered behind it. Paint only.
    tl.add(dash.sidebar, { clipPath: ['inset(0px 0px 0px 0px)', `inset(0px ${Math.max(0, x0 - x1)}px 0px 0px)`] }, { ...T.edge, easing: EASE.SOFT });
  }

  /* ---------- the header: hairline, back + title (in the logo's place), the other tabs, the right controls ---------- */
  const ptb = root.querySelector<HTMLElement>('.ptb');
  if (ptb) {
    const pr = rectOf(ptb);
    const pc = getComputedStyle(ptb);
    const bw = parseFloat(pc.borderBottomWidth) || 1;
    const land = T.header.at + T.header.duration;
    const line = hairline(r.layer, 'flow-line', { x: pr.x, y: pr.y + pr.h - bw, w: pr.w, h: bw }, pc.borderBottomColor);
    line.style.transformOrigin = '0 50%';
    tl.between(line, T.header.at, land);
    tl.add(line, { transform: ['scaleX(0)', 'scaleX(1)'] }, { at: T.header.at, duration: T.header.duration, easing: EASE.SOFT });
    tl.step(ptb, 'borderBottomColor', 'transparent', pc.borderBottomColor, land);

    // arrivals are two tracks: the position on ENTER, the opacity on SOFT (on ENTER a piece is half there in a frame)
    [...ptb.querySelectorAll<HTMLElement>('.ptb-l > *')].forEach((el) => {
      tl.from(el, { opacity: 0 }, { at: T.header.at, duration: T.header.fade, easing: EASE.SOFT });
      tl.from(el, { transform: 'translateY(4px)' }, { at: T.header.at, duration: T.header.duration, easing: EASE.ENTER });
    });
    if (dash.logo) tl.to(dash.logo, { opacity: 0 }, { ...T.logo, easing: EASE.SOFT });

    const seg = ptb.querySelector<HTMLElement>('.ptb-tabs');
    const tabs = seg ? [...seg.querySelectorAll<HTMLElement>(':scope > button')] : [];
    const on = tab ? tabs.indexOf(tab) : -1;
    // the switch's own pill first, then the other tabs outward from the active one, as the chip comes home: the
    // decision is the first tab to exist, the others appear around it
    if (seg) tl.from(seg, { opacity: 0 }, { at: T.tabs.at - 80, duration: 260, easing: EASE.SOFT });
    tabs.map((el, i) => ({ el, d: Math.abs(i - on) })).filter((x) => x.d > 0).sort((a, b) => a.d - b.d).forEach(({ el }, i) => {
      tl.from(el, { opacity: 0 }, { at: T.tabs.at + T.tabs.stagger * i, duration: T.tabs.duration, easing: EASE.SOFT });
    });
    // the controls on the right, nearest the tabs first
    [...ptb.querySelectorAll<HTMLElement>('.ptb-r > *')].filter((el) => getComputedStyle(el).display !== 'none').forEach((el, i) => {
      tl.from(el, { opacity: 0 }, { at: T.controls.at + T.controls.stagger * i, duration: T.controls.duration, easing: EASE.SOFT });
    });
  }

  /* ---------- the view's own arrival ---------- */
  const ctx = ctxFor(r, tl, r.layer, root, dock);
  try { v.arrive(ctx); } catch (e) { console.error('[flow] arrive failed', e); }

  r.ready = true;
  r.resolveReady();
  if (r.gateHeld) { r.gateHeld = false; set({ phase: 'assemble' }); tl.play(); }
}

/** reduced motion and phones: the two layers crossfade (phones: the project rises 8px). Nothing travels. */
function buildSimple(r: Run, main: HTMLElement, root: HTMLElement, dock: HTMLElement | null) {
  const { tl, dash } = r;
  const calm = media('(prefers-reduced-motion: reduce)');
  const v = VIEWS[r.view];
  const input = document.querySelector<HTMLElement>(v.input);
  // the room: the Line that was typed in is the Line at the foot of the project. It glides there, whole.
  const glide = r.mode === 'reduced' && !calm && !!dock && !!input;
  const d = r.mode === 'phone' ? T.phone.duration : glide ? T.room.duration : T.reduced.duration;
  const top = document.querySelector<HTMLElement>('.app > .top');
  const outs = [dash.main, dash.sidebar, top, document.querySelector<HTMLElement>('.tabbar')].filter((x): x is HTMLElement => !!x);
  if (glide && dock) {
    const from = dash.geo.pill;
    const to = rectOf(dock);
    const sx = to.w > 0 ? from.w / to.w : 1;
    // the field itself leaves the dashboard at once: the one on its way is the only one on screen
    dash.pill.style.visibility = 'hidden';
    r.undo.push(() => { dash.pill.style.visibility = ''; });
    dock.style.transformOrigin = '50% 100%';
    r.undo.push(() => { dock.style.transformOrigin = ''; });
    tl.from(dock, { transform: `translate(${from.x + from.w / 2 - (to.x + to.w / 2)}px, ${from.y + from.h - (to.y + to.h)}px) scale(${sx})` }, { at: 0, duration: T.room.duration, easing: EASE.TRAVEL });
    outs.forEach((el) => tl.to(el, { opacity: 0 }, { at: 0, duration: T.room.out, easing: EASE.SOFT }));
    tl.from(main, { opacity: 0 }, { at: T.room.inAt, duration: T.room.in, easing: EASE.SOFT });
  } else {
    const ins = [main, dock].filter((x): x is HTMLElement => !!x);
    outs.forEach((el) => tl.to(el, { opacity: 0 }, { at: 0, duration: d, easing: EASE.SOFT }));
    ins.forEach((el) => tl.from(el, r.mode === 'phone' ? { opacity: 0, transform: `translateY(${T.phone.rise}px)` } : { opacity: 0 }, { at: 0, duration: d, easing: EASE.SOFT }));
  }
  r.dest = { input, field: input?.querySelector('textarea') ?? null, tab: root.querySelector<HTMLElement>('.ptb-tabs [aria-pressed="true"]'), rail: null };
  // the view's tracks are for the full choreography; only what it does after settling applies here
  const still = new FlowTimeline();
  try { v.arrive(ctxFor(r, still, document.createElement('div'), root, dock)); } catch (e) { console.error('[flow] arrive failed', e); }
  still.cancel();
  tl.duration = d;
  tl.cue(d, () => settle(r));
  r.ready = true;
  r.resolveReady();
  set({ phase: 'assemble' });
  if (!r.o.hold) tl.play();
}

/* ====================================================================================================
   endings: settle, cancel (Esc), abort
   ==================================================================================================== */

/** jump to the last instant and settle (the watchdog, and the lab's settle()) */
function finishNow(r: Run) {
  if (r !== run || r.done) return;
  if (!r.ready) { abort(r); return; }
  r.tl.pause();
  r.tl.seek(r.tl.duration);
  settle(r);
}

function dispose(r: Run) {
  window.clearTimeout(r.mountTimer);
  window.clearTimeout(r.watchdog);
  r.tl.cancel();
  r.layer.remove();
  r.undo.forEach((f) => f());
  document.querySelectorAll('[data-flow-wait]').forEach((el) => el.removeAttribute('data-flow-wait'));
  if (run === r) run = null;
}

/** The clock reached its end: the dashboard unmounts, every track goes, the layout is the normal project layout
    (it already was, underneath), and the view responds. Nothing on screen changes in this instant. */
function settle(r: Run) {
  if (r.done || r !== run) return;
  r.done = true;
  flushSync(() => set({ phase: 'settled', out: null, layered: false }));
  const field = r.dest.field;
  dispose(r);
  // a start without words leaves the caret to the view (the page's title); a prompt goes on in the chat
  if (field?.isConnected && r.mode !== 'phone' && !r.o.plain) caretToEnd(field);
  // AVA opened for this project goes away with it (as the Editor's always did): back on the dashboard there is
  // one question and one field again
  if (r.openedAva && r.projectId) {
    const id = r.projectId;
    const stop = onNavigate(() => {
      if (getLocation().path.startsWith(`/p/${id}`)) return;
      stop();
      if (!getLocation().path.startsWith('/p/') && getState().avaOpen) actions.avaToggle(false);
    });
  }
  try { r.o.onSettle?.(); } catch (e) { console.error(e); }
  r.afters.forEach((fn) => { try { fn(); } catch (e) { console.error('[flow] after() failed', e); } });
}

/** Esc before 520: everything plays back, the project that was being made is taken away, the prompt is intact
    and focused. */
function cancel(r: Run) {
  if (r.cancelling || r.done || r.mode !== 'full' || r.tl.now >= T.commit) return;
  r.cancelling = true;
  window.clearTimeout(r.mountTimer);
  const { tl } = r;
  const back = () => {
    tl.pause();
    const finish = () => takeBack(r);
    if (!r.projectId || getLocation().path === r.out.loc.path) { finish(); return; }
    // the project's address was pushed at mount: step back over it, then put the dashboard back
    let done = false;
    const once = () => { if (done) return; done = true; window.removeEventListener('popstate', once); finish(); };
    window.addEventListener('popstate', once);
    window.history.back();
    later(() => {
      if (done) return;
      navigate(r.out.loc.path + r.out.loc.search + r.out.loc.hash, { replace: true });
      once();
    }, 400);
  };
  if (tl.now <= 0.5) { back(); return; }
  tl.cue(0, back, -1);
  tl.rate = -1.5 * Math.abs(tl.rate);
  tl.play();
}

/** What the views kept in this browser for projects that are gone (board, camera, folders). */
function sweepKeys(ids: string[]) {
  try {
    Object.keys(localStorage).filter((k) => k !== DEBUG_KEY && k !== 'aivideo.state' && ids.some((id) => k.includes(id))).forEach((k) => localStorage.removeItem(k));
  } catch { /* storage blocked */ }
}

/** Esc (once it has played back) and the browser's Back: what the flow made is taken away (the project, its
    conversation, its takes, AVA if it was opened for it) and the dashboard is itself again, the prompt intact and
    focused. The address is already the dashboard's when this runs.
    Two commits on purpose: first everything that changes the app's grid, while `flow-on` still holds every
    transition off; then the flow lets go. In one commit the grid's own transition would run (a jolt of the hero). */
function takeBack(r: Run) {
  if (r !== run) return;
  r.done = true;
  const id = r.projectId;
  flushSync(() => {
    if (!id) return;
    if (r.thread) actions.avaClear(r.thread);
    if (r.openedAva && getState().avaOpen) actions.avaToggle(false);
    getState().generations.filter((g) => g.projectId === id).forEach((g) => actions.deleteGeneration(g.id));
    actions.deleteProject(id);
  });
  void getComputedStyle(r.dash.app).gridTemplateColumns;
  flushSync(() => set(IDLE));
  dispose(r);
  r.resolveReady();
  if (id) {
    debugIds(debugIds().filter((x) => x !== id));
    // once now, and once more after the screen that just unmounted has saved its last state
    sweepKeys([id]);
    later(() => sweepKeys([id]), 600);
  }
  caretToEnd(r.dash.field);
  try { r.o.onCancel?.(); } catch (e) { console.error(e); }
}

/** Something else took over (a lost screen, the lab starting over): drop the flow where it stands, keep whatever
    exists. `leaving`: the project is being left too, so AVA, if it was opened for it, closes (in a commit of its
    own, before the flow lets go, so the grid does not animate). */
function abort(r: Run, leaving = false) {
  if (r !== run) return;
  r.done = true;
  if (leaving && r.openedAva && getState().avaOpen) {
    flushSync(() => actions.avaToggle(false));
    void getComputedStyle(r.dash.app).gridTemplateColumns;
  }
  flushSync(() => set({ ...IDLE, phase: snap.projectId && !leaving ? 'settled' : 'idle' }));
  dispose(r);
  r.resolveReady();
}

/** The keyboard belongs to the flow while it runs. Esc takes it back (before 520). Everything else waits: a second
    Enter or a key repeat must not reach the field that already holds the caret (the console would send the prompt
    early), and the app's own shortcuts (⌘J, ⌘K, ⌘\) must not pull a panel out from under a traveler. The
    browser keeps its shortcuts. */
function onKey(e: KeyboardEvent) {
  const r = run;
  if (!r) return;
  e.stopPropagation();
  if (e.key === 'Escape') { e.preventDefault(); cancel(r); return; }
  if (!(e.metaKey || e.ctrlKey) || /^[jk\\]$/i.test(e.key)) e.preventDefault();
}

/** The browser's Back during the flow: the person left. Same ending as Esc, at once (the address has already
    changed, so there is nothing to play back over). */
function onPop() {
  const r = run;
  if (!r || r.cancelling || r.done || !r.projectId) return;
  if (!getLocation().path.includes(r.projectId)) takeBack(r);
}

/* ====================================================================================================
   the dashboard's composer registers here so the motion lab can drive it exactly as a person would
   ==================================================================================================== */

export interface DashboardApi {
  setText(text: string): void;
  submit(o?: Pick<StartOpts, 'slow' | 'hold' | 'view' | 'lab'>): void;
}
let dashboard: DashboardApi | null = null;
export function registerDashboard(api: DashboardApi | null) { dashboard = api; }

/* ====================================================================================================
   motion lab: window.__flow
   ==================================================================================================== */

function debugIds(next?: string[]): string[] {
  try {
    if (next) {
      const uniq = [...new Set(next)];
      if (uniq.length) localStorage.setItem(DEBUG_KEY, JSON.stringify(uniq));
      else localStorage.removeItem(DEBUG_KEY);
      return uniq;
    }
    const raw = JSON.parse(localStorage.getItem(DEBUG_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}

const round = (n: number, p = 2) => Math.round(n * 10 ** p) / 10 ** p;
const box = (el: Element | null | undefined) => {
  if (!el || !el.isConnected) return null;
  const r = rectOf(el);
  return { x: round(r.x), y: round(r.y), w: round(r.w), h: round(r.h) };
};
/** what is actually drawn: 0 when hidden, else the element's opacity times every ancestor's */
function drawn(el: Element | null | undefined): number | null {
  if (!el || !el.isConnected) return null;
  if (getComputedStyle(el).visibility !== 'visible') return 0;
  let o = 1;
  for (let n: Element | null = el; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity);
  return round(o, 3);
}
const look = (el: Element | null | undefined) => {
  if (!el || !el.isConnected) return null;
  const c = getComputedStyle(el);
  return { border: c.borderTopColor, background: c.backgroundColor, shadow: c.boxShadow, radius: c.borderTopLeftRadius };
};
const visible = (el: Element | null | undefined) => (el && el.isConnected && getComputedStyle(el).visibility === 'visible' ? el : null);

function labState() {
  const r = run;
  const t = r ? round(r.tl.now, 1) : null;
  const view = r?.view ?? snap.view;
  const v = view ? VIEWS[view] : null;
  const q = <E extends Element = HTMLElement>(s: string) => document.querySelector<E>(s);
  const input = r?.dest.input ?? (v ? q(v.input) : null);
  const tab = r?.dest.tab ?? q('.prj .ptb-tabs [aria-pressed="true"]');
  const rail = r?.dest.rail ?? (v?.rail ? q(`.prj ${v.rail}`) : null);
  const railBox = rail ? rectOf(rail) : null;
  const act = document.activeElement as HTMLElement | null;
  const shell = r?.travelers.input?.shell;
  return {
    phase: r ? (r.cancelling ? 'cancelling' : r.done ? 'settled' : (t ?? 0) < T.commit ? 'letgo' : 'assemble') : snap.phase,
    t,
    duration: r ? r.tl.duration : T.end,
    mode: r?.mode ?? null,
    view,
    projectId: r?.projectId ?? snap.projectId,
    ready: r ? r.ready : null,
    paused: r ? r.tl.paused : null,
    rate: r ? r.tl.rate : null,
    analysis: r ? { view: r.analysis.view, title: r.analysis.title, matches: r.analysis.matches, reason: r.analysis.reason } : null,
    travelers: {
      input: box(visible(shell)),
      chip: r?.travelers.chip && (drawn(r.travelers.chip) ?? 0) > 0 ? box(r.travelers.chip) : null,
      edge: box(visible(r?.travelers.edge)),
    },
    dest: {
      input: box(input),
      tab: box(tab),
      edge: railBox ? { x: round(railBox.x + railBox.w - 1), y: round(railBox.y), w: 1, h: round(railBox.h) } : null,
    },
    look: { traveler: look(visible(shell)), dest: look(input) },
    shown: { pill: !!visible(r?.dash.pill), input: !!visible(input), tab: !!visible(tab) },
    opacity: {
      headline: drawn(q('.hm-say')),
      lead: drawn(q('.hm-lead')),
      below: drawn(q('.hm-below > *')),
      sidebar: drawn(q('.app > .sb > .sb-group')),
      logo: drawn(q('.app > .sb .sb-logo')),
      dots: drawn(q('.hm-bg')),
      header: drawn(q('.prj .ptb-title')),
      tabs: drawn(q('.prj .ptb-tabs')),
      stage: drawn(v ? q(v.stage.split(',').map((x) => `.prj ${x.trim()}`).join(', ')) : null),
      dock: drawn(q('.app > .ava-dock .av-head')),
      bubble: drawn(q('.app > .ava-dock .av-u')),
      chip: drawn(r?.travelers.chip),
    },
    focus: act && act !== document.body ? `${act.tagName.toLowerCase()}.${String(act.className).split(' ')[0]}` : null,
    left: {
      attributes: document.querySelectorAll('[data-flow-wait], [data-flow-layer], [data-flow-traveler], [data-flow-copy], [data-flow-text], [data-flow-mark]').length,
      layers: document.querySelectorAll('.flow-layer').length,
      classes: document.querySelectorAll('.flow-on, .flow-layered').length,
      animations: document.getAnimations().length,
      tracks: r ? r.tl.size : 0,
    },
  };
}

const until = (ok: () => boolean, ms: number) => new Promise<boolean>((resolve) => {
  const t0 = performance.now();
  const go = () => {
    if (ok()) { resolve(true); return; }
    if (performance.now() - t0 > ms) { resolve(false); return; }
    later(go, 16);
  };
  go();
});

const lab = {
  /** Start a flow from the dashboard with this prompt. { hold: true } mounts everything and stays paused at 0;
      { slow: 4 } plays at quarter speed; { view } forces a view. Resolves when Phase B is built, with state(). */
  async run(prompt: string, o: { hold?: boolean; slow?: number; view?: FlowView } = {}) {
    if (run) abort(run, true);
    if (getState().viewer.role !== 'studio') throw new Error('The flow runs for the studio viewer. Switch "View as" to Studio.');
    if (getLocation().path !== '/') navigate('/');
    const there = await until(() => !!dashboard && !!document.querySelector('.hm-comp') && !flowBusy(), 4000);
    if (!there || !dashboard) throw new Error('The dashboard did not mount.');
    dashboard.setText(prompt);
    // as a person would have it: the caret in the field, so the pill wears its focus ring
    findDash()?.field.focus({ preventScroll: true });
    await new Promise((res) => later(() => res(null), 30));
    dashboard.submit({ ...o, lab: true });
    const r = run;
    if (!r) throw new Error('The flow did not start.');
    await r.whenReady;
    return labState();
  },
  /** show any instant (pauses the clock) */
  seek(ms: number) {
    if (!run) return labState();
    run.held = true;
    run.tl.pause();
    run.tl.seek(ms);
    return labState();
  },
  /** play on from wherever the clock is; at the end it settles */
  resume() {
    const r = run;
    if (!r) return labState();
    r.held = false;
    if (r.tl.now >= r.tl.duration) settle(r);
    else {
      if (r.tl.now >= T.commit) set({ phase: 'assemble' });
      r.tl.play();
      window.clearTimeout(r.watchdog);
      r.watchdog = later(() => { if (run === r && !r.done && !r.held && !r.cancelling) finishNow(r); }, (r.tl.duration - r.tl.now) / Math.abs(r.tl.rate) + 2500);
    }
    return labState();
  },
  /** jump to the end and settle now (does not depend on frames being drawn) */
  settle() {
    if (run) finishNow(run);
    return labState();
  },
  /** what Esc does (only before 520) */
  cancel() {
    if (run) cancel(run);
    return labState();
  },
  state: labState,
  /** delete every project the lab created, in any tab */
  cleanup() {
    if (run) abort(run, true);
    const ids = debugIds();
    const here = getLocation().path;
    if (ids.some((id) => here.includes(id))) navigate('/');
    const gone: string[] = [];
    let persisted = '';
    try { persisted = localStorage.getItem('aivideo.state') ?? ''; } catch { /* storage blocked */ }
    ids.forEach((id) => {
      const s = getState();
      if (s.projects.some((p) => p.id === id)) {
        s.generations.filter((g) => g.projectId === id).forEach((g) => actions.deleteGeneration(g.id));
        actions.avaClear(threadKeyFor(s, id));
        actions.deleteProject(id);
        gone.push(id);
      } else if (!persisted.includes(id)) gone.push(id); // nowhere any more
    });
    // what the views kept for those projects in this browser (board, camera, folders). Once now, and once more
    // after the screen we just left has unmounted and saved its last state.
    const sweep = () => sweepKeys(ids);
    sweep();
    later(sweep, 600);
    const left = debugIds(ids.filter((id) => !gone.includes(id)));
    if (snap.projectId && gone.includes(snap.projectId)) set(IDLE);
    return { deleted: gone, remaining: left };
  },
  get duration() { return run ? run.tl.duration : T.end; },
  T,
};

declare global {
  interface Window { __flow?: typeof lab }
}
if (typeof window !== 'undefined') window.__flow = lab;
