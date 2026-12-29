/* AVA's engine. A scripted but state-aware copilot: it reads the store, shows each step it takes, streams its answer,
   and changes things only through the store's named actions (generate, setNoteStatus, simulateDelivery, reply…).
   No model runs in this prototype; each plan below is what AVA does with the same tools a real one would have.

   Streaming text lives here, outside the app store, so a reply that types itself out re-renders one message,
   not the whole app. It is written to the store once, when the sentence is finished. */
import { generate as widgetOf, needsOf, type Made } from '@/screens/home/widgets/generate';
import { RANKS, viewData } from '@/screens/home/widgets/view';
import { nameOf as widgetName } from '@/screens/home/widgets/model';
import { ADS, feed, integration, isConnected, placeSaid, placesOf, sourceId } from '@/data/integrations';
import { useSyncExternalStore } from 'react';
import { actions, docText, fmtAgoLong, fmtDue, fmtTime, getState, KIND_LABEL, sel } from '@/data/store';
import { media, POOLS } from '@/data/seed';
import type { AvaMessage, AvaPart, AvaRef, AvaStep, AvaStepKind, Aspect, Board, DocBlock, GenKind, IntegrationId, Library, LibraryItem, MomentLine, MomentRef, Note, Place, Project, ProjectKind, State, Talk, Version, Widget } from '@/data/types';
import { change, figure, fmtChange, fmtMetric, METRICS, series, shareOut, type MetricId } from '@/data/metrics';
import { readTask, teamOf } from '@/screens/tasks/read';
import { applyGroup, finishOrganize, messyFolders, planOrganize, startUndo, undoOrganize } from './organize';
import { getLocation, match, routes } from '@/app/router';
import { notePlan } from './notes';
import { draftBrief } from './draft';
import { boardOf } from '@/screens/project/canvas/boardPort';
import { compOf, endOf, lenOf, mainTrack, tracksOf } from '@/screens/project/video/comp';
import { commitOutside } from '@/screens/project/video/history';
import { isEdit, planEdit } from './edits';
import { editorFor, momentText, spotOf } from './stills';
import { adsLast, adsMaking, adsPlan, adsUnclear, adStarter, type AdsKit } from '@/ads/plans';
import { campaigns, folderOf, nameOf, propose, summaryOf } from '@/ads/model';
import { freezeEarlier } from '@/ads/actions';
import { memoryPlan, type MemKit } from './memory';

/* ====================================================================================================
   threads
   ==================================================================================================== */

const PROJECT_ROUTES = ['/p/:id', '/p/:id/doc', '/p/:id/canvas', '/p/:id/present'];

export function projectIdFromPath(path: string): string | undefined {
  for (const r of PROJECT_ROUTES) {
    const m = match(r, path);
    if (m) return m.id;
  }
  return undefined;
}

/** One thread per project (or 'home'). Client teams get their own thread on the same project, so the studio's
    conversation (which can quote studio-only notes) never reaches them. */
/** The thread in front of the person: in a project, the conversation that is open there (the project's first one
    is keyed by the project's id, any other by `<project id>/<chat id>`). */
export function threadKeyFor(s: State, projectId?: string): string {
  const p = projectId ? sel.project(s, projectId) : undefined;
  const at = p ? s.chatAt?.[p.id] : undefined;
  const base = p ? (at && p.chats?.some((c) => c.id === at) ? `${p.id}/${at}` : p.id) : 'home';
  return s.viewer.role === 'studio' ? base : `${base}~${sel.me(s).org}`;
}

export function projectOfThread(thread: string): string | undefined {
  const base = thread.split('~')[0].split('/')[0];
  return base === 'home' || isTalk(base) ? undefined : base;
}

/** A conversation that is not a project (yet) has a thread of its own, keyed by its id (c_…). */
export const isTalk = (thread: string) => thread.startsWith('c_');
/** the thread of a conversation nobody has said anything in yet */
export const NEW_TALK = 'c_new';

/** The place a person is looking at when they speak to AVA outside a project: a Library folder, a board. "This
    folder" and "this board" mean that one. */
export function placeNow(s: State = getState()): Place | undefined {
  const { path } = getLocation();
  const lib = match('/library/:id', path) ?? match('/library/:id/item/:item', path);
  if (lib && s.libraries.some((l) => l.id === lib.id)) return { kind: 'library', id: lib.id };
  const board = match('/tasks/:id', path);
  if (board && (s.boards ?? []).some((b) => b.id === board.id)) return { kind: 'board', id: board.id };
  return undefined;
}

/** the id of the folder or board in view, when there is one */
const hereId = (): string | undefined => { const p = placeNow(); return p && p.kind !== 'memory' ? p.id : undefined; };

/* ====================================================================================================
   models (the chip in the composer)
   ==================================================================================================== */

export type AvaModel = 'Smartest' | 'Fastest' | 'Most creative';
export const MODELS: { value: AvaModel; hint: string }[] = [
  { value: 'Smartest', hint: 'Best answers' },
  { value: 'Fastest', hint: 'Quick replies' },
  { value: 'Most creative', hint: 'Bolder ideas' },
];
const SPEED: Record<AvaModel, number> = { Smartest: 1, Fastest: 0.5, 'Most creative': 1.15 };
const MODEL_KEY = 'aivideo.ava.model';

/** the model each person picked last; a per-person convenience, so it lives in this browser */
export function readModel(): AvaModel {
  try {
    const v = localStorage.getItem(MODEL_KEY);
    const hit = MODELS.find((m) => m.value === v);
    if (hit) return hit.value;
  } catch { /* storage blocked: use the default */ }
  return 'Smartest';
}
export function saveModel(m: AvaModel) {
  try { localStorage.setItem(MODEL_KEY, m); } catch { /* storage blocked: it still applies to this session */ }
}

/* ====================================================================================================
   live state: streaming text and running threads (subscribed to by the dock only)
   ==================================================================================================== */

const liveText = new Map<string, string>();
const runs = new Map<string, Run>();
const subs = new Set<() => void>();
const emitLive = () => subs.forEach((f) => f());
function subscribeLive(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

/** the text of a message while AVA is still typing it; undefined once it is in the store */
export function useLiveText(id: string): string | undefined {
  return useSyncExternalStore(subscribeLive, () => liveText.get(id), () => liveText.get(id));
}
export function useRunning(thread: string): boolean {
  return useSyncExternalStore(subscribeLive, () => runs.has(thread), () => runs.has(thread));
}

/* ====================================================================================================
   runs
   ==================================================================================================== */

const CANCEL = Symbol('ava-cancel');
export const STOPPED = 'Stopped';

interface Run {
  thread: string;
  /** the message steps and text are going into now */
  cur: string;
  ids: string[];
  pending: Map<number, () => void>;
  cancelled: boolean;
  speed: number;
  /** undone if the run is stopped before it finishes (e.g. notes put "With Claude") */
  undo: (() => void)[];
}

function wait(run: Run, ms: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (run.cancelled) { reject(CANCEL); return; }
    const id = window.setTimeout(() => { run.pending.delete(id); resolve(); }, Math.max(0, ms));
    run.pending.set(id, () => { window.clearTimeout(id); reject(CANCEL); });
  });
}

function cancelRun(run: Run) {
  if (run.cancelled) return;
  run.cancelled = true;
  const p = [...run.pending.values()];
  run.pending.clear();
  p.forEach((f) => f());
}

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const jitter = (a: number, b: number) => a + Math.random() * (b - a);
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
const findMsg = (thread: string, id: string): AvaMessage | undefined => getState().ava[thread]?.find((m) => m.id === id);

function ensureAlive(run: Run) {
  if (run.cancelled) throw CANCEL;
  if (!findMsg(run.thread, run.cur)) { cancelRun(run); throw CANCEL; }
}

/** stream one paragraph (or a few) into the thread */
async function say(run: Run, text: string) {
  ensureAlive(run);
  let id = run.cur;
  const m = findMsg(run.thread, id)!;
  let base = '';
  // text always sits above a message's steps and what it shows, so text that comes after either starts a new message
  if (m.steps?.length || m.parts?.length) {
    id = actions.avaPush(run.thread, { role: 'ava', text: '', streaming: true });
    run.cur = id;
    run.ids.push(id);
  } else if (m.text) base = m.text + '\n\n';
  const full = base + text.trim();
  if (!reduced()) {
    const units = text.trim().match(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\)|\S+)(\s*)/g) ?? [text];
    let acc = '';
    for (let i = 0; i < units.length; i += 3) {
      acc += units.slice(i, i + 3).join('');
      liveText.set(id, base + acc);
      emitLive();
      await wait(run, 40);
    }
  }
  actions.avaPatch(run.thread, id, { text: full });
  liveText.delete(id);
  emitLive();
}

type StepPatch = Partial<Pick<AvaStep, 'label' | 'detail' | 'media'>>;
interface StepOpts {
  detail?: string;
  doneDetail?: string;
  media?: string[];
  ms?: number;
  /** do real work while the step shows as running; may update the step, returns the final patch */
  work?: (set: (p: StepPatch) => void) => Promise<StepPatch | void>;
}

async function step(run: Run, kind: AvaStepKind, running: string, done: string, o: StepOpts = {}) {
  ensureAlive(run);
  const msgId = run.cur;
  let cur: AvaStep = { id: uid('st'), kind, label: running, detail: o.detail, media: o.media, status: 'running' };
  actions.avaStep(run.thread, msgId, cur);
  let final: StepPatch = {};
  if (o.work) {
    final = (await o.work((p) => { ensureAlive(run); cur = { ...cur, ...p }; actions.avaStep(run.thread, msgId, cur); })) ?? {};
  } else {
    await wait(run, (o.ms ?? jitter(500, 1200)) * run.speed);
  }
  ensureAlive(run);
  actions.avaStep(run.thread, msgId, { ...cur, label: done, detail: o.doneDetail ?? o.detail, ...final, status: 'done' });
  await wait(run, 120 * run.speed);
}

/** Put something to look at under the message being written: frames, a cut, a comparison (data/types AvaPart). */
function show(run: Run, part: AvaPart): { msg: string; i: number } {
  ensureAlive(run);
  const m = findMsg(run.thread, run.cur)!;
  const parts = [...(m.parts ?? []), part];
  actions.avaPatch(run.thread, run.cur, { parts });
  return { msg: run.cur, i: parts.length - 1 };
}
/** change what was shown while it is still being made: a sheet gains frames as they land */
function reshow(run: Run, at: { msg: string; i: number }, part: AvaPart) {
  ensureAlive(run);
  const m = findMsg(run.thread, at.msg);
  if (m?.parts) actions.avaPatch(run.thread, at.msg, { parts: m.parts.map((x, n) => (n === at.i ? part : x)) });
}

function finish(run: Run, extra: Pick<AvaMessage, 'link' | 'suggestions'>) {
  ensureAlive(run);
  const patch: Partial<AvaMessage> = {};
  if (extra.link) patch.link = extra.link;
  if (extra.suggestions?.length) patch.suggestions = extra.suggestions;
  if (Object.keys(patch).length) actions.avaPatch(run.thread, run.cur, patch);
}

function finalize(run: Run, stopped: boolean) {
  if (runs.get(run.thread) === run) runs.delete(run.thread);
  // a newer message took over this thread: its question and answer are already below, so no "Stopped." after them
  const superseded = runs.has(run.thread);
  if (stopped) run.undo.forEach((f) => { try { f(); } catch { /* the thing it undoes is gone */ } });
  const msgs = getState().ava[run.thread] ?? [];
  run.ids.forEach((id, i) => {
    const live = liveText.get(id);
    liveText.delete(id);
    const m = msgs.find((x) => x.id === id);
    if (!m) return;
    const patch: Partial<AvaMessage> = { streaming: false };
    let text = live !== undefined && live.length > m.text.length ? live : m.text;
    if (m.steps?.some((x) => x.status === 'running')) patch.steps = m.steps.map((x) => (x.status === 'running' ? { ...x, status: 'done' as const, detail: STOPPED } : x));
    // "Stopped." reads after the work it interrupted, so it never sits above a message's steps
    const last = stopped && i === run.ids.length - 1;
    if (last && !m.steps?.length) text = text ? `${text}\n\nStopped.` : 'Stopped.';
    if (text !== m.text) patch.text = text;
    actions.avaPatch(run.thread, id, patch);
    if (last && m.steps?.length && !superseded) actions.avaPush(run.thread, { role: 'ava', text: 'Stopped.' });
  });
  emitLive();
}

/** Send a message to AVA in a thread. AVA answers in the same thread. */
export function avaSend(thread: string, raw: string, opts: { model?: AvaModel; t?: number; refs?: AvaRef[] } = {}) {
  const text = raw.trim();
  const points = opts.refs?.length ? opts.refs : undefined;
  // a line can be nothing but what it points at: a moment, a shot
  if (!text && !points) return;
  const prev = runs.get(thread);
  if (prev) cancelRun(prev);
  const s = getState();
  actions.avaPush(thread, { role: 'user', authorId: s.viewer.personId, text, ...(points ? { refs: points } : null) });
  const id = actions.avaPush(thread, { role: 'ava', text: '', steps: [], streaming: true });
  const run: Run = { thread, cur: id, ids: [id], pending: new Map(), cancelled: false, speed: SPEED[opts.model ?? 'Smartest'] ?? 1, undo: [] };
  runs.set(thread, run);
  emitLive();
  void (async () => {
    let stopped = false;
    try {
      await wait(run, jitter(380, 700) * run.speed);
      await route(makeCtx(run, text, opts.t, points));
    } catch (e) {
      if (e === CANCEL) stopped = true;
      else {
        console.error(e);
        try { await say(run, 'Something went wrong on my side. Try that again?'); } catch { /* stopped meanwhile */ }
      }
    } finally {
      finalize(run, stopped);
    }
  })();
}

/** AVA speaks first in a thread (nothing was asked just now): the typing dots, then the text typed out, then its
    suggestions. Used when AVA explains something it did on its own, like why a new project opened in a view. */
export function avaReply(thread: string, raw: string, extra: Pick<AvaMessage, 'link' | 'suggestions'> = {}, opts: { model?: AvaModel; delay?: number } = {}) {
  const text = raw.trim();
  if (!text) return;
  const prev = runs.get(thread);
  if (prev) cancelRun(prev);
  const id = actions.avaPush(thread, { role: 'ava', text: '', steps: [], streaming: true });
  const run: Run = { thread, cur: id, ids: [id], pending: new Map(), cancelled: false, speed: SPEED[opts.model ?? 'Smartest'] ?? 1, undo: [] };
  runs.set(thread, run);
  emitLive();
  void (async () => {
    let stopped = false;
    try {
      await wait(run, opts.delay ?? 420);
      await say(run, text);
      finish(run, extra);
    } catch (e) {
      if (e === CANCEL) stopped = true;
      else console.error(e);
    } finally {
      finalize(run, stopped);
    }
  })();
}

/** Stop whatever AVA is doing in a thread. What it already did stays done. */
export function avaStop(thread: string) {
  const r = runs.get(thread);
  if (r) cancelRun(r);
}

/** Start over: stops AVA, clears the thread and any draft waiting for a yes. Returns the old thread, for Undo. */
export function avaNewChat(thread: string): AvaMessage[] {
  avaStop(thread);
  pending.delete(thread);
  const old = getState().ava[thread] ?? [];
  actions.avaClear(thread);
  return old;
}

export function avaRestore(thread: string, msgs: AvaMessage[]) {
  if ((getState().ava[thread] ?? []).length) return false;
  msgs.forEach(({ createdAt, ...m }) => {
    // the chat may have been cleared mid-reply: what was running then comes back as stopped, not spinning forever
    const steps = m.steps?.map((x) => (x.status === 'running' ? { ...x, status: 'done' as const, detail: STOPPED } : x));
    const text = m.streaming && !m.text && !steps?.length ? 'Stopped.' : m.text;
    const id = actions.avaPush(thread, { ...m, steps, text, streaming: false });
    actions.avaPatch(thread, id, { createdAt });
  });
  return true;
}

/** After a reload, a reply that was mid-way has no run behind it any more: settle it. */
export function settleOrphans() {
  const s = getState();
  Object.entries(s.ava).forEach(([thread, msgs]) => {
    if (runs.has(thread)) return;
    msgs.forEach((m) => {
      if (!m.streaming) return;
      const steps = m.steps?.map((x) => (x.status === 'running' ? { ...x, status: 'done' as const, detail: STOPPED } : x));
      actions.avaPatch(thread, m.id, { streaming: false, steps, text: m.text || 'Stopped.' });
    });
  });
}

/* ====================================================================================================
   words
   ==================================================================================================== */

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const num = (n: number) => (n >= 0 && n < WORDS.length ? WORDS[n] : String(n));
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const Num = (n: number) => cap(num(n));
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const uniq = <T,>(xs: T[]) => [...new Set(xs)];
const shortTitle = (p: Project) => p.title.split(':')[0].trim();
const firstSentences = (x: string, n = 1) => (x.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [x]).slice(0, n).join('').trim();
const trimTo = (x: string, n: number) => (x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x);
const tcText = (n: { t: number; tEnd?: number }) => (n.tEnd !== undefined ? `${fmtTime(n.t)}–${fmtTime(n.tEnd)}` : fmtTime(n.t));
const link = (label: string, to: string) => `[${label}](${to})`;
const noteLink = (s: State, n: Note) => link(tcText(n), routes.project(n.projectId, { v: sel.version(s, n.versionId)?.n, t: n.t, note: n.id }));
const projectLink = (p: Project) => link(p.title, routes.project(p.id));
const personShort = (s: State, id: string) => sel.person(s, id).short;

function noteNames(s: State, notes: Note[]): string {
  const parts = notes.slice(0, 3).map((n) => `${personShort(s, n.authorId)} ${fmtTime(n.t)}`);
  return parts.join(' · ') + (notes.length > 3 ? ` · +${notes.length - 3}` : '');
}

function byline(s: State, v: Version): string {
  if (v.by === 'claude') return v.via === 'AVA' ? 'made by AVA' : `Claude${v.via ? `, via ${v.via}` : ''}`;
  return sel.person(s, v.by).name;
}

function brandSkill(s: State, wsId: string): LibraryItem | undefined {
  const skills = sel.library(s, 'skill', wsId);
  return skills.find((i) => i.tags.includes('always')) ?? skills.find((i) => /brand/i.test(i.name));
}

function findProject(s: State, lower: string): Project | undefined {
  const ps = sel.projects(s);
  return ps.find((p) => lower.includes(p.title.toLowerCase())) ?? ps.find((p) => { const k = shortTitle(p).toLowerCase(); return k.length > 3 && lower.includes(k); });
}

function countIn(lower: string): number | undefined {
  const d = /(?<![v\d:.$])\b(\d{1,2})\b(?![-\s]?(?:s\b|sec|second|%|:|\/))/.exec(lower);
  if (d) return Number(d[1]);
  const w = new RegExp(`\\b(${WORDS.slice(1).join('|')})\\b`).exec(lower);
  return w ? WORDS.indexOf(w[1]) : undefined;
}

/* ====================================================================================================
   routing a message to a plan
   ==================================================================================================== */

interface Ctx {
  run: Run;
  /** the message without @[…] and /[…] references */
  text: string;
  lower: string;
  refs: LibraryItem[];
  client: boolean;
  /** the project this thread belongs to */
  here?: Project;
  /** the video on screen when the message was sent: "the notes" and "the next version" are about that one */
  tl?: string;
  /** playhead from the URL, for drafting a note at the current moment */
  t?: number;
  /** the person attached the video's comments as context (the badge above the composer) */
  comments?: boolean;
  /** this thread is a conversation without a project */
  talk?: Talk;
  /** the place it is about: what is on screen now, else where the conversation started */
  place?: Place;
  /** what the line points at: the frames that sat in the field when it was sent */
  points: AvaRef[];
  /** the moment it points at */
  at?: MomentRef;
  /** the footage and pictures it points at */
  footage: Footage[];
}
type Footage = Extract<AvaRef, { k: 'media' }>;

const REF_RE = /([@/])\[([^\]]+)\]/g;

/** The video a person is looking at: the tab in the address while they are inside that project. A project holds
    several videos, and a question asked beside one of them is about that one, not about the first. */
function onScreen(s: State, projectId?: string): string | undefined {
  if (!projectId) return undefined;
  const loc = getLocation();
  const at = match('/p/:id', loc.path) ?? match('/p/:id/:view', loc.path);
  if (at?.id !== projectId) return undefined;
  const tl = sel.timeline(s, new URLSearchParams(loc.search).get('tl'));
  return tl?.projectId === projectId ? tl.id : undefined;
}
/** the video an answer is about, in a project: the one on screen when it was asked there, else the project's first */
const videoOf = (s: State, c: Ctx, p: Project) => (c.tl && sel.timeline(s, c.tl)?.projectId === p.id ? c.tl : sel.mainTimeline(s, p.id)?.id);
/** a link to a version of that video; the first video needs no name in the address */
const toVersion = (s: State, p: Project, tl: string | undefined, n: number) => routes.project(p.id, { tl: tl && tl !== sel.mainTimeline(s, p.id)?.id ? tl : undefined, v: n });

function makeCtx(run: Run, raw: string, t?: number, points: AvaRef[] = []): Ctx {
  const s = getState();
  // "Using these notes on v4:" + one line per note, then a blank line and what the person asked
  const cm = COMMENTS_RE.exec(raw);
  const comments = !!cm;
  if (cm) raw = raw.slice(cm[0].length);
  const refs: LibraryItem[] = [];
  for (const m of raw.matchAll(REF_RE)) {
    const it = sel.library(s).find((i) => i.name === m[2] && (m[1] === '/' ? i.kind === 'skill' : true));
    if (it && !refs.includes(it)) refs.push(it);
  }
  const text = raw.replace(REF_RE, ' ').replace(/\s+/g, ' ').trim();
  const own = projectOfThread(run.thread);
  // v2 calls notes "comments": both words reach the same answers
  const lower = text.toLowerCase().replace(/[’']/g, "'").replace(/\bcomments\b/g, 'notes').replace(/\bcomment\b/g, 'note');
  const talk = isTalk(run.thread) ? sel.talk(s, run.thread) : undefined;
  const at = points.find((r): r is Extract<AvaRef, { k: 'moment' }> => r.k === 'moment');
  const video = points.find((r): r is Extract<AvaRef, { k: 'video' }> => r.k === 'video');
  // The project a line is about: this thread's own. In a conversation with no project it is the video the line
  // points at, and after that the one the conversation pointed at last, so "and what changed in it?" still lands.
  const earlier = own || at || video ? undefined : [...(s.ava[run.thread] ?? [])].reverse().flatMap((m) => m.refs ?? []).find((r): r is Exclude<AvaRef, Footage> => r.k !== 'media');
  const pid = own ?? at?.projectId ?? video?.projectId ?? earlier?.projectId;
  const pointedTl = at ? at.tl ?? sel.version(s, at.versionId)?.timelineId : video?.tl;
  return {
    run, text, lower, refs, client: s.viewer.role !== 'studio', here: pid ? sel.project(s, pid) : undefined,
    // "a comment here" means the moment pointed at, else where the playhead is (the render's, or the Editor's)
    tl: pointedTl ?? onScreen(s, pid), t: at?.t ?? t ?? (pid ? editorFor({ projectId: pid })?.t : undefined), comments, talk, place: placeNow(s) ?? talk?.place,
    points, at, footage: points.filter((r): r is Footage => r.k === 'media'),
  };
}

/** the comments block the composer puts in front of a message when the person adds them as context */
export const COMMENTS_RE = /^Using these [^:\n]*(?:notes?|comments?)[^:\n]*:\n((?:.+\n?)*?)(?:\n|$)/;

async function route(c: Ctx) {
  const L = c.lower;
  const pend = pending.get(c.run.thread);
  if (pend && /^(?:(?:post|add|send|publish) (?:it|this|that|the (?:reply|note))|yes|yep|do it|go ahead|ok|okay|sure)\b/.test(L)) return doPending(c, pend);
  // the person moved on: a later "ok" must not post a draft they have stopped looking at
  pending.delete(c.run.thread);
  if (c.refs.length) await readRefs(c);
  if (!L) return c.points.length ? aboutPoints(c) : aboutRefs(c);
  // things AVA does anywhere, project or not
  // (when the last thing changed in this conversation was a campaign, "undo" is the ads reader's: it means that change)
  if (/^(undo|put (it|them|that|everything) back(?! on)|take (it|that) (back|off))\b/.test(L) && undoers.has(c.run.thread) && !adsLast.has(c.run.thread)) return undoLast(c);
  if (!c.client) {
    if (HOME_RE.test(L)) return addToHome(c);
    const seen = VIEW_RE.test(L) ? viewAsked(c) : null;
    if (seen) return showView(c, seen);
    if (TASK_RE.test(L)) return makeTask(c);
    if (BOARD_RE.test(L) && boardFor(c)) return boardStatus(c);
  }
  // what AVA knows: asked, taught, corrected and forgotten in words (ava/memory.ts). Before the ads reader, which
  // would take "what from our previous campaigns are you considering?" for a question about one campaign.
  if (!c.client && await memoryPlan({ thread: c.run.thread, text: c.text, lower: L, talk: c.talk, place: c.place, here: c.here, client: c.client }, memKit(c))) return;
  // Two lines can name ads, or a folder of ads, without being about running them: a folder put in order by its
  // name ("Organize Spring shoot", which AVA itself offers), and concepts drawn from what the best ads share.
  if (!c.client && /^(?:please |can you |could you |ava,? )*(?:organi[sz]e|tidy(?: up)?|sort out|clean up)\b/.test(L) && getState().libraries.some((l) => l.workspaceId === getState().workspaceId && L.includes(l.name.toLowerCase()))) return organize(c);
  if (!c.client && /\bconcepts?\b/.test(L) && BEST_ADS_RE.test(L)) return adsInsight(c);
  // ads: a campaign is prepared, reviewed, launched, read and changed from a conversation (ads/plans.ts)
  if (!c.client && !projectOfThread(c.run.thread) && await adsPlan({ thread: c.run.thread, text: c.text, lower: L, talk: c.talk, place: c.place, refs: c.refs }, adsKit(c))) return;
  if (/\b(organi[sz]e|tidy|sort out|clean up|structure)\b/.test(L) && /\b(library|folders?|uploads?|uploaded|assets?|files?|footage|everything|this|here|there)\b/.test(L)) return organize(c);
  // the folder on screen, or one the line names: its name, and what is in it
  if (!c.client) {
    const here = c.place?.kind === 'library' ? sel.libraryById(getState(), c.place.id) : undefined;
    const to = here ? RENAME_FOLDER_RE.exec(c.text.replace(/\s+/g, ' ').trim())?.[1]?.trim() : undefined;
    if (here && to) return renameFolder(c, here, to);
    const said = folderSaid(getState(), L);
    const lib = said ?? here;
    const ask = lib && (said || !findProject(getState(), L)) ? folderAsk(L, !!said) : undefined;
    if (lib && ask) return aboutFolder(c, lib, ask);
  }
  // a place the organization connected, named in the line: read there, and act on what it says
  if (FEED_RE.test(L)) return feedbackFrom(c);
  if (BEST_ADS_RE.test(L)) return adsInsight(c);
  // an ad to be made is a video, not a question about the account that runs ads
  if (AD_RE.test(L) && !adsMaking(L)) return adAccount(c);
  if (TEAM_RE.test(L)) return teamPerformance(c);
  // A line that points at a moment or at footage is about that: an edit when it asks for one. With a moment, what
  // is left after the questions a moment can be asked (its comments, what changed) is talk about what is there.
  const pointing = !!c.at || c.footage.length > 0;
  if (isEdit(L, pointing)) return edit(c);
  if (c.at) {
    if (/\b(draft|write|leave|add)\b.*\b(reply|note|answer|response)\b|\breply to\b/.test(L)) return draft(c);
    if (/\b(next version|make v\d+)\b/.test(L)) return nextVersion(c);
    if (/\b(changed|what's new|since v\d+|differen\w*|diff|compare|side by side)\b/.test(L)) return changes(c);
    if (/\b(summari[sz]e|summary|recap|open notes|what's open|still open)\b/.test(L)) return summary(c);
    if (!/\b(generat\w*|more like)\b/.test(L)) return aboutMoment(c);
  }
  if (c.footage.length && !/\b(generat\w*|more like)\b/.test(L)) return aboutPoints(c);
  // a conversation that is not a project yet: making something is an offer to become one
  if (c.talk && !c.client) {
    if (MAKE_RE.test(L) && !NOT_MAKE_RE.test(L)) return offerProject(c);
    if (/\b(ideas?|brainstorm\w*|angles?|hooks?|concepts?|inspiration|what (should|could) we (make|post|do))\b/.test(L)) return ideas(c);
  }
  if (/\bopen\b.*\b(doc|brief|page|canvas|editor|library|storage|directions)\b/.test(L)) return openPlace(c);
  if (/\b(write|draft|outline|finish)\b.*\b(brief|doc|page|script|rest)\b/.test(L) && !/\b(reply|note|answer|response)\b/.test(L)) return writeBrief(c);
  // only the comments: say what they ask for
  if (c.comments && !L) return summary(c);
  if (/\b(?:send|ship|share)\b.*\b(?:review|approval|sign-?off)\b|\b(?:send|ship)\b(?!.*\b(?:notes?|reply|message|email|comments?|update|invoice|brief|doc|link|files?)\b).*\bto (?:the |our |my )?clients?\b|\bsend\b.*\b(v\d+ to|it to|this to)\b|\bshare (it |this |v\d+ )?with\b/.test(L)) return sendForReview(c);
  if (/\bnext version\b|\bmake v\d+\b|\bv\d+ from\b|\b(address|fix|from|apply) (the |these |those |all )?(open )?notes\b/.test(L)) return nextVersion(c);
  if (/\b(draft|write)\b.*\b(reply|note|answer|response)\b|\breply to\b/.test(L)) return draft(c);
  if (/\bapprov|\bwhen i choose\b|\bchoose one\b/.test(L)) return approveInfo(c);
  if (/\bdirections?\b/.test(L)) return directions(c);
  if (/\bvoices?\b|\bvoice-?over\b|\bnarrator\b/.test(L)) return voice(c);
  if (/\b(changed|what's new|since v\d+|differen\w*|diff|compare|side by side|against v\d+)\b/.test(L)) return changes(c);
  if (/\b(summari[sz]e|summary|recap|open notes|what's open|still open|notes)\b/.test(L)) return summary(c);
  if (!NOT_MAKE_RE.test(L) && /\b(start|new project|kick off)\b|\b(ad|explainer|video) for\b/.test(L)) return startProject(c);
  if (/\b(generat\w*|b-?roll|images?|shots?|frames?|clips?|props?|stills?|scenes?)\b|\bmore like these\b/.test(L)) return generate(c);
  if (/\b(needs? me|need you|today|waiting|priorit\w*|what should i|status|working on|in progress)\b/.test(L)) return status(c);
  if (c.refs.length) return aboutRefs(c);
  if (c.comments) return /\b(fix|address|apply|do|cut|change|make)\b/.test(L) ? nextVersion(c) : summary(c);
  return help(c);
}

/** what the plans for ads are given to work with: the same steps, words and parts every plan here uses */
const adsKit = (c: Ctx): AdsKit => ({
  say: (text) => say(c.run, text),
  step: (kind, running, done, o) => step(c.run, kind, running, done, o),
  show: (part) => { show(c.run, part); },
  finish: (extra) => finish(c.run, extra),
  wait: (ms) => wait(c.run, ms * c.run.speed),
  alive: () => ensureAlive(c.run),
});

const memKit = (c: Ctx): MemKit => ({
  say: (text) => say(c.run, text),
  step: (kind, running, done, o) => step(c.run, kind, running, done, o),
  show: (part) => { show(c.run, part); },
  finish: (extra) => finish(c.run, extra),
  undo: (what, run) => { undoers.set(c.run.thread, { what, run }); },
  project: (lower) => findProject(getState(), lower),
});

/** AVA writes on the project's page */
async function writeBrief(c: Ctx) {
  const p = await needProject(c, false, (x) => `Write the brief for ${shortTitle(x)}`);
  if (!p) return;
  await step(c.run, 'read', 'Reading the page', 'Read the page', { ms: jitter(400, 700) });
  const n = draftBrief(p.id);
  await step(c.run, 'edit', 'Writing the outline', `Wrote ${n} lines in the Doc`, { ms: 240 * n + 200 });
  await answer(c, 'There’s a first outline on the page: the deliverables and a to-do list. Give a task to someone with **@** and a day, and it shows up on their Home.', { link: { label: 'Open the Doc', to: routes.doc(p.id) } });
}

async function answer(c: Ctx, text: string, extra: Pick<AvaMessage, 'link' | 'suggestions'> = {}) {
  await say(c.run, text);
  finish(c.run, extra);
}

/** the project an intent is about: the one this thread is in, or one named in the message */
async function needProject(c: Ctx, preferNamed: boolean, ask: (p: Project) => string): Promise<Project | undefined> {
  const s = getState();
  const named = findProject(s, c.lower);
  const p = preferNamed ? named ?? c.here : c.here ?? named;
  if (p) return p;
  const opts = uniq([...sel.needsMe(s), ...sel.projects(s)]).slice(0, 3);
  await answer(c, 'Which project? Open it and ask again, or name it in your message.', { suggestions: opts.map(ask) });
  return undefined;
}

/* ---------- the plans ---------- */

async function readRefs(c: Ctx) {
  for (const r of c.refs.slice(0, 3)) {
    const k = KIND_LABEL[r.kind].one.toLowerCase();
    await step(c.run, 'library', `Reading ${k}: ${r.name}`, `Read ${k}: ${r.name}`, { ms: jitter(450, 800) });
  }
}

async function aboutRefs(c: Ctx) {
  const s = getState();
  if (!c.refs.length) return help(c);
  const lines = c.refs.map((r) => {
    const used = r.usedIn.map((id) => sel.project(s, id)).filter((p): p is Project => !!p).map(shortTitle);
    return `- **${r.name}** · ${KIND_LABEL[r.kind].one}. ${firstSentences(r.description, 2)}${used.length ? ` Used in ${list(used)}.` : ''}`;
  });
  await answer(c, `Here’s what the Library says:\n\n${lines.join('\n')}`, { link: { label: `Open ${c.refs[0].name}`, to: routes.libraryItem(c.refs[0].id) } });
}

async function openPlace(c: Ctx) {
  const L = c.lower;
  const p = c.here ?? findProject(getState(), L);
  // Storage is the place for every folder and file; Library is the folder in it for what is used again
  if (/\bstorage\b/.test(L)) return answer(c, 'Here’s Storage.', { link: { label: 'Open Storage', to: routes.library() } });
  if (/library/.test(L)) return answer(c, 'Here’s Library, the folder of Storage for what you use again.', { link: { label: 'Open Library', to: '/library/shelf' } });
  if (!p) return answer(c, 'Open a project first, or name it in your message.');
  if (/\b(doc|brief|page|script)\b/.test(L)) return answer(c, `Here’s the Doc for ${p.title}.`, { link: { label: 'Open the Doc', to: routes.doc(p.id) } });
  if (/playground/.test(L)) {
    if (c.client) return decline(c);
    // the Playground is part of the Canvas now: the prompt box is in its Media panel, and what it makes lands on the board
    return answer(c, `What you make for ${p.title} is made on its Canvas now: the prompt box is in the Media panel there.`, { link: { label: 'Open the Canvas', to: routes.canvas(p.id) } });
  }
  if (/canvas/.test(L) && !c.client) return answer(c, `Here’s the Canvas for ${p.title}.`, { link: { label: 'Open the Canvas', to: routes.canvas(p.id) } });
  if (/directions|canvas/.test(L)) return answer(c, `Here are the directions for ${p.title}.`, { link: { label: 'Open the directions', to: routes.present(p.id) } });
  return answer(c, `Here’s the Editor for ${p.title}.`, { link: { label: 'Open the Editor', to: routes.project(p.id) } });
}

function clientSuggestions(c: Ctx): string[] {
  const s = getState();
  if (!c.here) return ['What needs me today?', 'Which directions are waiting on me?'];
  const v = sel.visibleVersions(s, c.here.id).at(-1);
  if (!v) return ['Summarise the directions', 'What needs me today?'];
  return ['Summarise the open comments', ...(v.n > 1 ? [`What changed since v${v.n - 1}?`] : []), 'What happens when I approve?'];
}

async function decline(c: Ctx) {
  await answer(c, 'That’s the studio’s side: they generate and edit, and I don’t change the cut for client teams. I can summarise the comments, explain what changed between versions, or draft a comment for the studio.', { suggestions: clientSuggestions(c) });
}

async function help(c: Ctx) {
  const s = getState();
  if (c.client) {
    return answer(c, `I can summarise the comments, explain what changed between versions and draft a comment for the studio${c.here ? '' : ', on any project you name'}. The studio makes the changes.`, { suggestions: clientSuggestions(c) });
  }
  // a line about ads that nothing could read gets one short question (ads/plans.ts), never a refusal
  if (!projectOfThread(c.run.thread) && await adsUnclear({ thread: c.run.thread, text: c.text, lower: c.lower, talk: c.talk, place: c.place, refs: c.refs }, adsKit(c))) return;
  // asked from Memory: say what can be asked there, in the page's own words
  if (c.place?.kind === 'memory') {
    return answer(c, 'I did not follow that one. Here I can tell you what I know and where each thing came from, show the rules, files, integrations and references behind it, and remember or forget something when you say so.', { suggestions: ['What have you learned this month?', 'What files have you read?', 'Which integrations are connected?'] });
  }
  if (c.talk) {
    return answer(c, 'I did not follow that one. What I can do here: put a folder of videos on Meta as ads and read how each one does, look at the ad account, tell you how the team is doing, put a folder in Storage in order, tell you what needs you, and draft a brief when this turns into a video. Which of those is it closest to?', { suggestions: starters(s, c.run.thread).slice(0, 3) });
  }
  if (c.here) {
    return answer(c, `I work inside ${c.here.title}. Ask me to summarise the comments, make the next version from them, generate shots onto the Canvas, write the brief, draft a reply, or send the cut for review.`, { suggestions: starters(s, c.run.thread).slice(0, 3) });
  }
  return answer(c, 'I work inside AIVideo. I can tell you what needs you, start a project from one line, find or make a voice, and check on any project by name.', { suggestions: starters(s, c.run.thread).slice(0, 3) });
}

/* ---------- a line that points: at a moment, at footage, at a video ---------- */

/** the notes of a list of moments: each one where it is, who it is from and what it asks for */
function momentsOf(s: State, notes: Note[], tl: string | undefined, studioOnly = false): MomentLine[] {
  return notes.map((n) => {
    const who = personShort(s, n.authorId);
    const last = n.replies.filter((r) => r.authorId !== 'claude').at(-1);
    const mark = n.status === 'claude' ? 'With Claude' : n.visibility === 'studio' && !studioOnly ? 'Studio only' : n.drawing ? 'Drawing' : undefined;
    return {
      at: { projectId: n.projectId, tl, versionId: n.versionId, t: n.t, tEnd: n.tEnd },
      by: n.authorId, noteId: n.id, mark,
      text: `${cap(notePlan(n, who).gist)}.${last ? ` ${personShort(s, last.authorId)} added: “${trimTo(last.body, 60)}”` : ''}`,
    };
  });
}

/** A moment was pointed at and the line is talk, not an order: say what is there, and what can be done with it. */
async function aboutMoment(c: Ctx) {
  const s = getState();
  const at = c.at!;
  const sp = spotOf(s, at);
  if (!sp) return answer(c, 'That video is gone, so there is no moment to look at.');
  const p = sp.project;
  const t = Math.max(0, Math.min(at.t, Math.max(0, sp.len - 0.05)));
  const end = at.tEnd ?? t;
  const clip = sp.clip;
  const over = tracksOf(sp.comp, 'text').flatMap((x) => x.clips).filter((x) => t < endOf(x) && end >= x.start);
  const near = sel.openNotes(s, p.id, sp.timeline?.id).filter((n) => (n.tEnd ?? n.t) >= t - 2.5 && n.t <= end + 2.5);
  const when = momentText(at);
  await step(c.run, 'read', `Looking at ${when}`, `Looked at ${when}`, { detail: clip?.label, ms: jitter(420, 700) });
  const L: string[] = [];
  L.push(clip
    ? `${when} is in **${clip.label}**, which runs ${fmtTime(clip.start)}–${fmtTime(endOf(clip))}${at.versionId && sp.version ? ` in v${sp.version.n}` : ''}.${over.length ? ` ${list(over.slice(0, 2).map((x) => `“${x.label}”`))} ${over.length === 1 ? 'is' : 'are'} on screen there.` : ''}`
    : `${when} of ${p.title}: nothing is cut there yet.`);
  L.push(near.length ? `${Num(near.length)} open ${plural(near.length, 'comment sits', 'comments sit')} on it:` : 'Nobody has commented on it.');
  await say(c.run, L.join(' '));
  if (near.length) show(c.run, { k: 'moments', items: momentsOf(s, near, sp.timeline?.id) });
  // what the person said about it can be left there as a comment; the cut itself is one sentence away
  const said = c.text.replace(/[.?!\s]+$/, '');
  const asks = /\?\s*$/.test(c.text) || /^(what|which|who|why|how|is|are|does|do|can|could|should|when|where)\b/.test(c.lower);
  const sugs: string[] = [];
  if (said && !asks && said.length <= 120) sugs.push(`Draft a comment at ${fmtTime(t)}: ${said.charAt(0).toLowerCase()}${said.slice(1)}`);
  if (!c.client && clip && !at.versionId) {
    sugs.push(`Trim “${clip.label}” by half a second`);
    // a split is offered where there is something on both sides of it
    if (t - clip.start > 0.6 && endOf(clip) - t > 0.6) sugs.push(`Split at ${fmtTime(t)}`);
  }
  if (near.length && !sugs.length) sugs.push('Summarise the open comments');
  finish(c.run, { suggestions: sugs.slice(0, 3) });
}

/** A line that is only what it points at, or footage with no order: say what it is and what it can become. */
async function aboutPoints(c: Ctx) {
  if (c.at) return aboutMoment(c);
  const s = getState();
  const shots = c.footage;
  if (shots.length) {
    const one = shots.length === 1;
    const x = shots[0];
    const what = one ? `“${trimTo(x.name, 48)}” is a ${x.kind === 'video' ? `clip${x.duration ? ` of ${Math.round(x.duration)} s` : ''}` : x.kind === 'image' ? 'picture' : 'sound'}.` : `${Num(shots.length)} things to work with.`;
    if (c.client) return answer(c, `${what} The studio places footage in the cut; I can pass on a comment about it.`);
    const p = c.here;
    const first = p ? mainTrack(compOf(s, p, sel.timeline(s, videoOf(s, c, p))))?.clips[0] : undefined;
    return answer(c, `${what} Tell me where ${one ? 'it goes' : 'they go'} and ${one ? 'it is' : 'they are'} in the cut: at the end, after a clip you name, at a time, or in place of a shot.`, {
      suggestions: p ? ['Put this at the end of the cut', ...(first ? [`Replace ${first.label} with this`] : []), 'Generate 4 more like these'].slice(0, 3) : [],
    });
  }
  const v = c.points.find((r) => r.k === 'video');
  const p = v && v.k === 'video' ? sel.project(s, v.projectId) : undefined;
  if (!p) return help(c);
  const tl = videoOf(s, c, p);
  const latest = sel.visibleVersions(s, p.id, tl).at(-1);
  const open = sel.openNotes(s, p.id, tl);
  show(c.run, { k: 'videos', items: [{ projectId: p.id, tl, lead: sel.statusLabel(s, p), text: latest ? `v${latest.n} · ${fmtTime(latest.duration)} · ${open.length ? `${num(open.length)} open ${plural(open.length, 'comment')}` : 'no open comments'}` : 'No render yet' }] });
  await answer(c, 'What about it? Point at a moment of it, or ask.', {
    suggestions: latest ? [open.length ? `Summarise the comments on ${shortTitle(p)}` : `What changed in ${shortTitle(p)}?`, ...(latest.n > 1 ? [`Compare v${latest.n - 1} and v${latest.n} of ${shortTitle(p)}`] : [])] : [],
  });
}

/* ---------- edits: a sentence changes the timeline, and the answer is the cut itself ---------- */

async function edit(c: Ctx) {
  if (c.client) return decline(c);
  const p = await needProject(c, false, (x) => `Close the gaps in ${shortTitle(x)}`);
  if (!p) return;
  const tl = sel.timeline(getState(), videoOf(getState(), c, p));
  if (!tl) return answer(c, `${p.title} has no timeline yet. Open its Editor and put footage on it first.`, { link: { label: 'Open the Editor', to: routes.project(p.id) } });
  const read = () => {
    const before = compOf(getState(), p, tl);
    const ed = editorFor({ projectId: p.id, tl: tl.id });
    // a moment of an older render is not a place on today's timeline
    const at = c.at && c.at.projectId === p.id && !c.at.versionId ? c.at : undefined;
    return { before, plan: planEdit(before, { lower: c.lower, text: c.text, at, media: c.footage, playhead: ed ? ed.t : undefined }) };
  };
  let { before, plan } = read();
  if ('miss' in plan) return answer(c, plan.miss, { suggestions: plan.suggestions });
  await step(c.run, 'edit', plan.doing, plan.did, { detail: `${tl.name} · ${fmtTime(lenOf(before), true)}`, doneDetail: `${tl.name} · ${fmtTime(lenOf(plan.after), true)}`, ms: jitter(520, 820) });
  ensureAlive(c.run);
  // the timeline can move while the step shows: the change is made to what is there now
  if (JSON.stringify(compOf(getState(), p, tl)) !== JSON.stringify(before)) {
    ({ before, plan } = read());
    if ('miss' in plan) return answer(c, plan.miss, { suggestions: plan.suggestions });
  }
  const after = plan.after;
  commitOutside(tl.id, before, after);
  await say(c.run, plan.say);
  show(c.run, { k: 'cut', projectId: p.id, tl: tl.id, what: plan.what, from: plan.from, to: plan.to, before, after });
  const thread = c.run.thread, msgId = c.run.cur;
  undoers.set(thread, {
    what: 'The cut',
    run: () => {
      const cur = getState().comps?.[tl.id];
      if (!cur || JSON.stringify(cur) !== JSON.stringify(after)) return false;
      commitOutside(tl.id, after, before);
      const m = findMsg(thread, msgId);
      if (m?.parts) actions.avaPatch(thread, msgId, { parts: m.parts.map((x) => (x.k === 'cut' && x.tl === tl.id && !x.undone ? { ...x, undone: true } : x)) });
      return true;
    },
  });
  finish(c.run, {});
}

/* ---------- notes ---------- */

async function summary(c: Ctx) {
  const p = await needProject(c, true, (x) => `Summarise the comments on ${shortTitle(x)}`);
  if (!p) return;
  const s = getState();
  const tl = videoOf(s, c, p);
  const v = sel.visibleVersions(s, p.id, tl).at(-1);
  if (!v) {
    if (sel.directions(s, p.id).length) return directions(c);
    return answer(c, `${p.title} has no version yet, so there’s nothing to comment on.${c.client ? '' : ' Generate the first pieces on the Canvas.'}`, c.client ? {} : { suggestions: ['Generate 4 b-roll shots'] });
  }
  const open = sel.openNotes(s, p.id, tl);
  await step(c.run, 'read', `Reading the comments on v${v.n}`, open.length ? `Read ${open.length} open ${plural(open.length, 'comment')} on v${v.n}` : `Read the comments on v${v.n}`, { detail: open.length ? noteNames(s, open) : undefined });
  if (!open.length) {
    const resolved = sel.notes(s, p.id, v.id).length;
    return answer(c, `Nothing is open on v${v.n} of ${p.title}.${resolved ? ` All ${num(resolved)} ${plural(resolved, 'comment')} on it ${resolved === 1 ? 'is' : 'are'} fixed or resolved.` : ''}`, {
      suggestions: c.client ? clientSuggestions(c) : v.n > 1 ? [`What changed since v${v.n - 1}?`, 'Generate 4 b-roll shots'] : ['Generate 4 b-roll shots'],
    });
  }

  const orgOf = (n: Note) => { const o = sel.person(s, n.authorId).org; return o === 'studio' || o === 'guest' ? o : 'reviewers'; };
  const orgs = uniq(open.map(orgOf)).sort((a, b) => (a === 'studio' ? 1 : b === 'studio' ? -1 : 0));
  const orgName = (o: string) => (o === 'studio' ? 'the studio' : o === 'guest' ? 'guests' : 'reviewers');
  const counts = orgs.map((o) => `${num(open.filter((n) => orgOf(n) === o).length)} from ${orgName(o)}`);
  // Each comment is a moment: where, who and what it asks for, with its frame, and pressing one plays it. The
  // words only say how many there are and which one cannot wait.
  const onlyStudio = !c.client && open.every((n) => n.visibility === 'studio');
  const legal = open.find((n) => /legal/i.test(sel.person(s, n.authorId).title));
  const firstClient = open.find((n) => sel.isClientAuthor(s, n.authorId));
  const L = [
    `${Num(open.length)} open ${plural(open.length, 'comment')} on v${v.n}${orgs.length > 1 ? `: ${list(counts)}` : ''}.`,
    onlyStudio ? `Only the studio sees ${open.length === 1 ? 'it' : 'them'}.` : '',
    legal && !c.client ? `${personShort(s, legal.authorId)}’s is a legal line, so it has to be in v${v.n + 1}.` : '',
  ];
  await say(c.run, L.filter(Boolean).join(' '));
  show(c.run, { k: 'moments', items: momentsOf(s, orgs.flatMap((o) => open.filter((n) => orgOf(n) === o)), tl, onlyStudio) });
  finish(c.run, {
    suggestions: c.client
      ? clientSuggestions(c).filter((x) => !/^Summarise/.test(x))
      : ['Make the next version from the comments', ...(firstClient ? [`Draft a reply to ${personShort(s, firstClient.authorId)}`] : []), ...(v.n > 1 ? [`What changed since v${v.n - 1}?`] : [])],
  });
}

async function changes(c: Ctx) {
  const p = await needProject(c, true, (x) => `What changed in ${shortTitle(x)}?`);
  if (!p) return;
  const s = getState();
  const tl = videoOf(s, c, p);
  const vs = sel.visibleVersions(s, p.id, tl);
  const newest = vs.at(-1);
  if (!newest) return answer(c, `${p.title} has no version yet.`, {});
  // "compare v1 and v3" names both ends; one number is where to start from; none means the one before the latest
  const asked = [...c.lower.matchAll(/\bv(\d+)\b/g)].map((m) => Number(m[1]));
  const latest = (asked.length >= 2 ? vs.find((v) => v.n === Math.max(asked[0], asked[1])) : undefined) ?? newest;
  const from = asked.length >= 2 ? Math.min(asked[0], asked[1]) : asked.length ? asked[0] : latest.n - 1;
  if (from >= latest.n) return answer(c, `v${latest.n} is the latest${c.client ? ' version you can see' : ''}, so nothing has changed since.`, { suggestions: ['Summarise the open comments'] });
  const newer = vs.filter((v) => v.n > from && v.n <= latest.n);
  const base = vs.find((v) => v.n === from);
  if (from >= 1) await step(c.run, 'read', `Comparing v${from} with v${latest.n}`, `Compared v${from} with v${latest.n}`, newer.length > 1 ? { detail: `${newer.length} versions` } : {});
  else await step(c.run, 'read', `Reading v${latest.n}`, `Read v${latest.n}`);
  const L: string[] = [];
  const shown: { t?: number; text: string }[] = [];
  newer.forEach((v) => {
    // with both renders on the page each change is a place to look at; without, it is a line under its version
    if (!base) L.push('', `**v${v.n}** · ${fmtAgoLong(v.createdAt)} · ${byline(s, v)}`);
    const ch = sel.versionChanges(s, v);
    if (!ch.length) { if (base) shown.push({ text: `${newer.length > 1 ? `v${v.n}: s` : 'S'}mall fixes from the studio.` }); else L.push('- Small fixes from the studio.'); }
    ch.forEach((x) => {
      const n = x.noteId ? s.notes.find((q) => q.id === x.noteId) : undefined;
      const t = x.text.replace(/\s+$/, '');
      const stop = /[.!?]$/.test(t) ? '' : '.';
      if (base) shown.push({ t: n?.t, text: `${t}${stop}${n ? ` For ${personShort(s, n.authorId)}.` : ''}` });
      else L.push(`- ${t}${stop}${n ? ` For ${personShort(s, n.authorId)}’s note at ${noteLink(s, n)}.` : ''}`);
    });
  });
  const lead = base
    ? `${Num(shown.length)} ${plural(shown.length, 'thing')} changed from v${from} to v${latest.n}${newer.length > 1 ? `, over ${num(newer.length)} versions` : ''}.`
    : from >= 1 ? (newer.length === 1 ? `One new version since v${from}.` : `${Num(newer.length)} versions since v${from}.`) : `${p.title} has one version so far.`;
  L.unshift(lead);
  await say(c.run, L.join('\n'));
  if (base) show(c.run, { k: 'compare', projectId: p.id, a: base.id, b: latest.id, changes: shown.sort((x, y) => (x.t ?? 1e9) - (y.t ?? 1e9)) });
  finish(c.run, {
    link: base ? { label: 'Open both with their comments', to: `${toVersion(s, p, tl, latest.n)}&compare=${from}` } : { label: `Open v${latest.n}`, to: toVersion(s, p, tl, latest.n) },
    suggestions: c.client ? ['Summarise the open comments', 'What happens when I approve?'] : ['Summarise the open comments'],
  });
}

async function nextVersion(c: Ctx) {
  if (c.client) return decline(c);
  const p = await needProject(c, false, (x) => `Make the next version of ${shortTitle(x)} from the comments`);
  if (!p) return;
  let s = getState();
  const tl = videoOf(s, c, p);
  const v = sel.latest(s, p.id, tl);
  if (!v) return answer(c, `${p.title} has no version yet, so there are no comments to work from. Generate the first pieces on the Canvas.`, { link: { label: 'Open the Canvas', to: routes.canvas(p.id) } });
  const open = sel.openNotes(s, p.id, tl);
  if (!open.length) return answer(c, `There are no open comments on v${v.n}, so there’s nothing to make yet.`, { suggestions: ['Generate 4 b-roll shots', ...(v.n > 1 ? [`What changed since v${v.n - 1}?`] : [])] });
  const next = v.n + 1;
  const brand = brandSkill(s, p.workspaceId);
  const legal = open.some((n) => /tax|price|\$|legal|disclaim/i.test(n.body)) ? sel.library(s, 'skill', p.workspaceId).find((i) => /legal/i.test(i.name)) : undefined;
  const style = sel.library(s, 'style', p.workspaceId).find((i) => i.usedIn.includes(p.id));

  await say(c.run, `On it. I’ll make v${next} from the ${num(open.length)} open ${plural(open.length, 'comment')} on v${v.n}${brand ? ` and follow ${brand.name}` : ''}.`);
  await step(c.run, 'read', `Reading the comments on v${v.n}`, `Read ${open.length} ${plural(open.length, 'comment')} on v${v.n}`, { detail: noteNames(s, open) });

  // the notes are being worked on now; put them back if this is stopped before v{next} lands
  const moved = open.filter((n) => n.status === 'open');
  moved.forEach((n) => actions.setNoteStatus(n.id, 'claude'));
  c.run.undo.push(() => moved.forEach((n) => { if (getState().notes.find((x) => x.id === n.id)?.status === 'claude') actions.setNoteStatus(n.id, 'open'); }));

  if (brand) await step(c.run, 'library', `Reading skill: ${brand.name}`, `Read skill: ${brand.name}`);
  if (legal) await step(c.run, 'library', `Reading skill: ${legal.name}`, `Read skill: ${legal.name}`, { ms: jitter(400, 700) });

  // the frames come from this project's own Playground; a project with too few borrows from the shared prop pool
  const own = sel.generations(s, p.id).filter((g) => g.status === 'ready' && g.kind !== 'audio' && (g.poster || g.kind === 'image')).map((g) => (g.poster || g.src) as string);
  const pics = own.length >= 6 ? own : uniq([...own, ...POOLS.image]);
  const k = Math.min(pics.length, own.length >= 8 ? 8 : 6);
  if (k) {
    // the frames land on the page one by one, as a sheet to look through and point at
    const sheet = show(c.run, { k: 'frames', gens: [], srcs: [] });
    await step(c.run, 'generate', `Generating ${k} frames`, `Generated ${k} frames`, {
      detail: `Nano Banana Pro${style ? ` · ${style.name}` : ''}`,
      work: async () => {
        for (let i = 0; i < k; i++) {
          await wait(c.run, jitter(110, 220) * c.run.speed);
          reshow(c.run, sheet, { k: 'frames', gens: [], srcs: pics.slice(0, i + 1) });
        }
      },
    });
  }
  for (const n of open) {
    const who = personShort(s, n.authorId);
    const plan = notePlan(n, who);
    await step(c.run, 'edit', plan.doing, plan.did, { detail: `${tcText(n)} · ${who}`, ms: jitter(450, 900) });
  }
  await step(c.run, 'render', `Rendering v${next}`, `Rendered v${next}`, { detail: `${fmtTime(v.duration)} · ${sel.timeline(s, tl)?.aspect ?? p.aspect} · 1080p`, ms: 1500 });

  ensureAlive(c.run);
  const id = actions.simulateDelivery(p.id, 'AVA', tl);
  c.run.undo = [];
  s = getState();
  const nv = sel.version(s, id);
  if (!nv) return answer(c, 'The render didn’t finish. Try again in a moment.');
  const clients = uniq(open.filter((n) => sel.isClientAuthor(s, n.authorId)).map((n) => personShort(s, n.authorId)));
  const internal = open.filter((n) => n.visibility === 'studio');
  const one = open.length === 1;
  const L = [one ? `v${nv.n} is ready, with one change for ${personShort(s, open[0].authorId)}’s comment.` : `v${nv.n} is ready: ${num(open.length)} changes, one for each comment.`];
  if (internal.length) L.push(`${list(uniq(internal.map((n) => personShort(s, n.authorId))))}’s studio-only ${plural(internal.length, 'note is', 'notes are')} in too; only the studio sees ${internal.length === 1 ? 'it' : 'them'}.`);
  L.push(`I replied under ${one ? 'the' : 'each'} comment${clients.length ? ` so ${list(clients)} can check and resolve ${one ? 'it' : 'them'}` : ''}.`);
  // asked from another thread, the follow-ups name the project so they land on it
  const of = c.here?.id === p.id ? '' : `${shortTitle(p)} `;
  await say(c.run, L.join(' '));
  show(c.run, { k: 'slate', versionId: nv.id });
  finish(c.run, { suggestions: [of ? `What changed in ${of}since v${v.n}?` : `What changed since v${v.n}?`, `Send ${of}v${nv.n} for review`] });
}

async function sendForReview(c: Ctx) {
  if (c.client) return decline(c);
  const p = await needProject(c, false, (x) => `Send the latest ${shortTitle(x)} for review`);
  if (!p) return;
  const s = getState();
  const tl = videoOf(s, c, p);
  const v = sel.latest(s, p.id, tl);
  if (!v) return answer(c, `${p.title} has no version to send yet.`);
  const video = sel.timeline(s, tl);
  if ((video?.approvedVersionId ?? p.approvedVersionId) === v.id) return answer(c, `v${v.n} is already approved.`);
  if ((video ? video.reviewVersionId : p.reviewVersionId) === v.id) return answer(c, `v${v.n} is already what the link shows.`, { suggestions: ['Summarise the open comments'] });
  actions.requestReview(p.id, v.id);
  const reviewers = p.members.map((id) => sel.person(s, id)).filter((x) => x.role === 'client').map((x) => x.short);
  await answer(c, `v${v.n} is what the link shows now.${reviewers.length ? ` ${list(reviewers)} will find it on their Home, ready to watch and leave notes.` : ''}`, p.shareId ? { link: { label: 'See what they see', to: routes.share(p.shareId) } } : {});
}

/* ---------- drafts that wait for a yes ---------- */

type Pending =
  | { kind: 'reply'; noteId: string; body: string }
  | { kind: 'note'; projectId: string; versionId: string; t: number; body: string; visibility: 'everyone' | 'studio' };
const pending = new Map<string, Pending>();

async function draft(c: Ctx) {
  const p = await needProject(c, false, (x) => `Draft a reply on ${shortTitle(x)}`);
  if (!p) return;
  const s = getState();
  const tl = videoOf(s, c, p);
  const v = sel.visibleVersions(s, p.id, tl).at(-1);
  if (!v) return answer(c, `${p.title} has no version to comment on yet.`);

  if (/\b(reply|answer|respon\w*)\b/.test(c.lower)) {
    const open = sel.openNotes(s, p.id, tl);
    const named = s.people.find((x) => x.id !== 'claude' && new RegExp(`\\b${x.short.toLowerCase()}\\b`).test(c.lower));
    const target = named
      ? open.filter((n) => n.authorId === named.id).at(-1) ?? sel.notes(s, p.id).filter((n) => n.authorId === named.id).at(-1)
      : open.filter((n) => n.authorId !== s.viewer.personId).at(-1);
    if (!target) return answer(c, named ? `${named.short} has no comments on ${p.title}.` : `There’s no open comment to reply to on v${v.n}.`);
    const who = personShort(s, target.authorId);
    await step(c.run, 'read', `Reading ${who}’s comment`, `Read ${who}’s comment at ${tcText(target)}`, { ms: jitter(450, 750) });
    const nextN = (sel.latest(s, p.id, tl)?.n ?? v.n) + 1;
    const body = c.client ? `Thanks ${who}, that works for us.` : `Thanks ${who}. In v${nextN} we’ll ${notePlan(target, who).reply}.`;
    pending.set(c.run.thread, { kind: 'reply', noteId: target.id, body });
    return answer(c, `Here’s a reply to ${who}’s comment at ${noteLink(s, target)}:\n\n> ${body}\n\nPost it under the comment, or tell me what to change.`, { suggestions: ['Post this reply'] });
  }

  const colon = c.text.search(/:\s/);
  const what = colon >= 0 ? c.text.slice(colon + 2) : /\b(?:that|saying|about)\s+(.+)$/i.exec(c.text)?.[1] ?? '';
  const content = what.trim().replace(/^["“]|["”]$/g, '');
  if (!content) return answer(c, 'Tell me what to say and where, for example: “Draft a comment at 0:44: the price needs to be bigger.”');
  const tm = /\b(\d{1,2}):(\d{2})\b/.exec(c.text.slice(0, colon >= 0 ? colon + 1 : undefined));
  const t = Math.min(v.duration, tm ? Number(tm[1]) * 60 + Number(tm[2]) : c.t ?? 0);
  const body = cap(content.replace(/\s+$/, '')) + (/[.!?]$/.test(content) ? '' : '.');
  const visibility = c.client ? 'everyone' : 'studio';
  pending.set(c.run.thread, { kind: 'note', projectId: p.id, versionId: v.id, t, body, visibility });
  await answer(c, `Here’s the comment for v${v.n} at ${link(fmtTime(t), routes.project(p.id, { v: v.n, t }))}:\n\n> ${body}\n\n${c.client ? 'Everyone on the project will see it, including the studio.' : 'Studio only: just the studio will see it.'}`, { suggestions: ['Add this comment'] });
}

async function doPending(c: Ctx, pend: Pending) {
  pending.delete(c.run.thread);
  const s = getState();
  if (pend.kind === 'reply') {
    const n = s.notes.find((x) => x.id === pend.noteId);
    if (!n) return answer(c, 'That comment is gone, so I didn’t post the reply.');
    actions.reply(n.id, pend.body);
    return answer(c, `Posted under ${personShort(s, n.authorId)}’s comment.`, { link: { label: 'Open the comment', to: routes.project(n.projectId, { v: sel.version(s, n.versionId)?.n, t: n.t, note: n.id }) } });
  }
  const v = sel.version(s, pend.versionId);
  if (!v) return answer(c, 'That version is gone, so I didn’t add the comment.');
  const id = actions.addNote({ projectId: pend.projectId, versionId: pend.versionId, t: pend.t, body: pend.body, visibility: pend.visibility });
  await answer(c, `Added at ${fmtTime(pend.t)} on v${v.n}.`, { link: { label: 'Open the comment', to: routes.project(pend.projectId, { v: v.n, t: pend.t, note: id }) } });
}

/** the studio asking about approval: where each cut stands with the client (the client approves, never AVA) */
async function approvalStatus(c: Ctx) {
  const s = getState();
  const p = findProject(s, c.lower) ?? c.here;
  if (p) {
    const v = sel.latest(s, p.id);
    if (!v) return answer(c, `${p.title} has no version yet, so there’s nothing to approve.`);
    const approved = sel.version(s, p.approvedVersionId);
    if (approved?.id === v.id) return answer(c, `v${v.n} of ${p.title} is approved.`);
    const before = approved ? `v${approved.n} is approved. ` : '';
    if (p.reviewVersionId === v.id) {
      const changes = sel.status(s, p) === 'changes';
      return answer(c, `${before}v${v.n} of ${p.title} is out for review. ${changes ? 'They left notes, so it needs another version before they approve.' : 'They approve it from their side.'}`, changes ? { suggestions: [`Summarise the comments on ${shortTitle(p)}`] } : {});
    }
    return answer(c, `${before}v${v.n} of ${p.title} hasn’t been sent for review yet. Once it is, reviewers can approve it from the same page.`, { suggestions: [c.here?.id === p.id ? `Send v${v.n} for review` : `Send ${shortTitle(p)} v${v.n} for review`] });
  }
  const ps = sel.projects(s);
  const approved = ps.filter((x) => sel.status(s, x) === 'approved');
  const review = ps.filter((x) => sel.status(s, x) === 'review');
  // asked to do it ("tag these as approved", "ship these to the client for approval"): whose step it is comes first
  const asked = !/\?\s*$/.test(c.text) && /^(?:please |can you |could you |ava,? )*(?:ship|send|share|tag|mark|set|make|get|put|approve)\b/.test(c.lower);
  const L = [
    asked ? 'Approving is the client’s step. They do it from their side, on a version you sent them for review, and I never mark anything approved.' : '',
    approved.length ? `Approved so far: ${list(approved.map(projectLink))}.` : 'Nothing is approved yet.',
  ].filter(Boolean);
  if (review.length) L.push(`Waiting on their approval: ${list(review.map(projectLink))}.`);
  return answer(c, L.join(' '));
}

async function approveInfo(c: Ctx) {
  if (!c.client) return /\bchoose\b/.test(c.lower) ? directions(c) : approvalStatus(c);
  const s = getState();
  const p = c.here ?? findProject(s, c.lower);
  if (/choose/.test(c.lower) || (p && !sel.visibleVersions(s, p.id).length && sel.directions(s, p.id).length)) {
    const chosen = p ? sel.directions(s, p.id).find((d) => d.status === 'chosen') : undefined;
    if (chosen) return answer(c, `${chosen.code} ${chosen.title} is already chosen${chosen.chosenBy ? ` by ${personShort(s, chosen.chosenBy)}` : ''}. The studio produces from it; you can still change your mind from the directions page.`, p ? { link: { label: 'Open the directions', to: routes.present(p.id) } } : {});
    return answer(c, 'When you choose a direction, the studio hears right away and starts producing from it. Until then you can like and comment on every one, and you can change your mind later.', p ? { link: { label: 'Open the directions', to: routes.present(p.id) } } : {});
  }
  if (!p) return answer(c, 'When you approve a version, the studio hears right away and the project shows it as approved. Open a project and use Approve at the top right.');
  const v = sel.version(s, p.reviewVersionId);
  if (!v) return answer(c, `Nothing on ${p.title} is waiting for your approval yet. The studio sends a version when it’s ready.`);
  if (p.approvedVersionId === v.id) return answer(c, `v${v.n} of ${p.title} is approved. If something still needs to change, leave a comment and the studio will pick it up.`);
  const open = sel.openNotes(s, p.id).length;
  const studio = p.members.map((id) => sel.person(s, id)).filter((x) => x.org === 'studio').map((x) => x.short).slice(0, 2);
  await answer(c, `When you approve v${v.n}, ${studio.length ? list(studio) : 'the studio'} hear right away and ${p.title} shows “v${v.n} approved”.${open ? ` Your ${num(open)} open ${plural(open, 'comment')} stay on v${v.n} for the record.` : ''} Use Approve v${v.n} at the top right when you’re ready; I don’t approve for you.`, { suggestions: ['Summarise the open comments'] });
}

/* ---------- directions ---------- */

async function directions(c: Ctx) {
  const s = getState();
  const p = findProject(s, c.lower) ?? c.here;
  if (p && sel.directions(s, p.id).length && !/\b(waiting|need)\b/.test(c.lower)) {
    const ds = sel.directions(s, p.id);
    await step(c.run, 'read', `Reading ${ds.length} directions`, `Read ${ds.length} directions`, { detail: ds.map((d) => d.code).join(' · ') });
    const chosen = ds.find((d) => d.status === 'chosen');
    const L = [chosen ? `${chosen.code} ${chosen.title} is chosen${chosen.chosenBy ? `, by ${personShort(s, chosen.chosenBy)}${chosen.chosenAt ? ` ${fmtAgoLong(chosen.chosenAt)}` : ''}` : ''}.` : `${Num(ds.length)} directions on ${p.title}, none chosen yet.`, ''];
    ds.forEach((d) => {
      const likes = d.likes.map((id) => personShort(s, id));
      const last = d.comments.at(-1);
      L.push(`- **${d.code} ${d.title}**: ${firstSentences(d.rationale)}${likes.length ? ` Liked by ${list(likes)}.` : ''}${last ? ` ${personShort(s, last.authorId)}: “${trimTo(last.body, 70)}”` : ''}${d.status === 'passed' ? ' Passed.' : ''}`);
    });
    return answer(c, L.join('\n'), { link: c.client ? { label: 'Open the directions', to: routes.present(p.id) } : { label: 'Open the Canvas', to: routes.canvas(p.id) }, suggestions: c.client && !chosen ? ['What happens when I choose one?'] : [] });
  }
  const waiting = sel.projects(s).filter((x) => { const ds = sel.directions(s, x.id); return ds.length && !ds.some((d) => d.status === 'chosen'); });
  await step(c.run, 'search', 'Checking projects', `Checked ${sel.projects(s).length} projects`, { ms: jitter(500, 800) });
  if (!waiting.length) return answer(c, `No directions are waiting ${c.client ? 'on you' : 'for a pick'} right now.`);
  const L = [`${c.client ? 'Waiting on you' : 'Waiting for a pick'}:`, ''];
  waiting.forEach((x) => {
    const ds = sel.directions(s, x.id);
    const liked = ds.filter((d) => d.likes.length).map((d) => `${list(d.likes.map((id) => personShort(s, id)))} ${d.likes.length === 1 ? 'likes' : 'like'} ${d.code}`);
    L.push(`- ${link(x.title, routes.present(x.id))}: ${ds.length} directions.${liked.length ? ` ${cap(list(liked))}.` : ''}`);
  });
  await answer(c, L.join('\n'), { link: { label: c.client ? 'Open the directions' : `Open ${shortTitle(waiting[0])}`, to: c.client ? routes.present(waiting[0].id) : routes.canvas(waiting[0].id) } });
}

/* ---------- generating: what AVA makes lands in the project's media (the From AVA folder), and on the board when it is open ---------- */

function cleanPrompt(text: string): string {
  return text
    .replace(/^(?:(?:please|ava|can you|could you|would you)[,\s]+)*(?:generate|make|create|give me|render|draw|do)\s+/i, '')
    .replace(new RegExp(`\\b(?:\\d{1,2}|${WORDS.slice(1).join('|')})\\b\\s*`, 'i'), '')
    .replace(/\b(?:more )?like (?:these|those|this|that)\b/i, '')
    .replace(/\b(?:for|in|on) (?:this|the) (?:concept|project|video|cut|edit)\b/i, '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;?!-]+$/g, '')
    .trim();
}

async function generate(c: Ctx) {
  if (c.client) return decline(c);
  const p = await needProject(c, false, (x) => `Generate 4 b-roll shots for ${shortTitle(x)}`);
  if (!p) return;
  const s = getState();
  // "draft images for Scene 2": the number names a scene on the board, not how many to make
  const sceneNo = Number(/\bscene\s*(\d{1,2})\b/i.exec(c.text)?.[1] ?? 0);
  const L = sceneNo ? c.lower.replace(/\bscenes?\s*\d{1,2}\b/g, ' ') : c.lower;
  const again = /\b(more like (these|those|this|that)|again)\b/.test(L);
  const last = again ? s.generations.find((g) => g.projectId === p.id && g.by === 'ava' && g.kind !== 'audio') : undefined;
  const saysVideo = /\b(video|clips?|b-?roll|motion|scenes?|shots?)\b/.test(L);
  const saysImage = /\b(images?|stills?|props?|photos?|pictures?|frames?|key ?art)\b/.test(L);
  const kind: GenKind = last ? last.kind : saysImage && !saysVideo ? 'image' : !saysVideo && !p.versionIds.length ? 'image' : 'video';
  const n = Math.max(1, Math.min(8, countIn(L) ?? (sceneNo ? 3 : 4)));
  const said = /\b(shots?|clips?|scenes?|images?|stills?|props?|frames?)\b/.exec(L)?.[1];
  const many = said ? (said.endsWith('s') ? said : `${said}s`) : kind === 'video' ? 'shots' : 'images';
  const noun = n === 1 ? many.replace(/s$/, '') : many;
  const model = kind === 'video' ? 'H3 Max' : 'Nano Banana Pro';
  const style = c.refs.find((r) => r.kind === 'style') ?? sel.library(s, 'style', p.workspaceId).find((i) => i.usedIn.includes(p.id));
  const others = c.refs.filter((r) => r.kind !== 'style' && r.kind !== 'skill').map((r) => r.name);

  let prompt = last?.prompt ?? '';
  if (!prompt && sceneNo) {
    // the scene's own line on the board says what the pictures are of
    const objs = boardOf(p.id)?.getObjects() ?? [];
    const frame = objs.find((o) => o.kind === 'frame' && new RegExp(`\\bscene\\s*${sceneNo}\\b`, 'i').test(o.title));
    const line = frame && frame.kind === 'frame' ? objs.find((o) => o.kind === 'text' && o.x >= frame.x && o.x <= frame.x + frame.w && o.y >= frame.y && o.y <= frame.y + frame.h) : undefined;
    const what = line && line.kind === 'text' ? line.text.trim().split('\n')[0] : '';
    prompt = `${[`Scene ${sceneNo}${what ? ` ${what}` : ''}`, p.title, others.length ? `with ${list(others)}` : '', style ? `${style.name} style` : ''].filter(Boolean).join(', ')}.`;
  }
  if (!prompt) {
    const cleaned = cleanPrompt(c.text);
    const generic = !cleaned || /^(?:new |more |some )?(?:b-?roll|shots?|clips?|images?|stills?|props?|frames?|scenes?)(?: (?:shots?|clips?|images?))?$/i.test(cleaned);
    const subject = generic ? (kind === 'video' ? `B-roll for ${p.title}` : `Key images for ${p.title}`) : cap(cleaned);
    prompt = `${[subject, others.length ? `with ${list(others)}` : '', style ? `${style.name} style` : ''].filter(Boolean).join(', ')}.`;
  }

  if (style) await step(c.run, 'library', `Reading style: ${style.name}`, `Read style: ${style.name}`, { ms: jitter(450, 800) });
  ensureAlive(c.run);
  const ids = actions.generate({ projectId: p.id, kind, prompt, model, aspect: p.aspect, count: n, folder: 'From AVA', by: 'ava' });
  let ready = 0;
  // the sheet is on the page before the first one lands, and fills in as they do
  show(c.run, { k: 'frames', gens: ids });
  await step(c.run, 'generate', `Generating ${n} ${noun}`, `Generated ${n} ${noun}`, {
    detail: `${model} · ${kind === 'image' ? 'square' : p.aspect} · “${trimTo(prompt, 48)}”`,
    work: async (set) => {
      const t0 = Date.now();
      let seen = '';
      let m: string[] = ids.map(() => '');
      while (Date.now() - t0 < 15000) {
        await wait(c.run, 600);
        const st = getState();
        m = ids.map((id) => { const g = st.generations.find((x) => x.id === id); return g && g.status === 'ready' ? g.poster || g.src : ''; });
        ready = m.filter(Boolean).length;
        const key = m.join('|');
        if (key !== seen) { seen = key; set({ label: `Generating ${n} ${noun} · ${ready} ready` }); }
        if (ready === n) break;
      }
      return { label: ready === n ? `Generated ${n} ${noun}` : `${ready} of ${n} ${many} ready` };
    },
  });
  // with the project's board on screen they landed on it (the Canvas places what is made while it is open), as
  // well as in the media panel; anywhere else they wait in the panel
  const onBoard = kind !== 'audio' && !!boardOf(p.id);
  const inScene = onBoard && sceneNo > 0 && !last;
  const nextScene = inScene && (boardOf(p.id)?.getObjects() ?? []).some((o) => o.kind === 'frame' && new RegExp(`\\bscene\\s*${sceneNo + 1}\\b`, 'i').test(o.title)) ? sceneNo + 1 : 0;
  const where = inScene ? `in Scene ${sceneNo}` : onBoard ? 'on the board' : 'in the project’s media, under From AVA';
  const next = `Mark ${n === 1 ? 'it' : 'one'} and tell me where it goes, or ask for more like it.`;
  await answer(c, ready === n ? `${Num(n)} ${noun} ${n === 1 ? 'is' : 'are'} ${where}. ${next}` : `${Num(ready)} of ${num(n)} ${many} are ready ${where}. The rest will land there in a moment.`, {
    suggestions: nextScene ? [`Draft images for Scene ${nextScene}`] : [`Generate ${n} more like these`],
  });
}

/* ---------- Library: voices ---------- */

const VOICE_WORDS: Record<string, string[]> = {
  calm: ['calm', 'warm', 'unhurried', 'even', 'clear', 'smooth', 'credible'],
  explainer: ['explainer', 'lesson', 'lessons', 'numbers', 'clear', 'narrator'],
  energetic: ['energetic', 'quick', 'bright', 'fast', 'casual', 'upbeat'],
  young: ['teen', 'kid', 'young', 'bright'],
  ugc: ['ugc', 'creator', 'casual', 'quick'],
};
const VOICE_ADJ = ['calm', 'warm', 'bright', 'energetic', 'deep', 'friendly', 'playful', 'serious', 'confident', 'soft', 'upbeat', 'young'];
const VOICE_ROLE = ['explainer', 'narrator', 'host', 'teen', 'creator', 'ad', 'lesson', 'trailer'];

async function voice(c: Ctx) {
  const s = getState();
  const L = c.lower;
  const voices = sel.library(s, 'voice');
  const words = uniq(L.split(/[^a-z-]+/).filter((w) => w.length > 2 && !['find', 'voice', 'voices', 'for', 'the', 'and', 'with', 'that', 'create', 'make', 'new', 'one', 'our', 'need'].includes(w)));
  const query = words.join(' ') || 'any';

  if (/\b(create|make|new|design|clone)\b/.test(L) || !voices.length) {
    if (c.client) return decline(c);
    return createVoice(c, words);
  }

  const terms = uniq(words.flatMap((w) => VOICE_WORDS[w] ?? [w]));
  const scored = voices
    .map((v) => {
      const hay = `${v.name} ${v.description} ${v.tags.join(' ')}`.toLowerCase();
      return { v, score: terms.reduce((a, t) => a + (hay.includes(t) ? 1 : 0), 0) };
    })
    .sort((a, b) => b.score - a.score);
  const hits = scored.filter((x) => x.score > 0).slice(0, 2).map((x) => x.v);
  const picks = hits.length ? hits : voices.slice(0, 2);
  await step(c.run, 'library', `Searching Voices for “${query}”`, `Searched ${voices.length} ${plural(voices.length, 'voice')}`, { detail: picks.map((v) => v.name).join(' · ') });
  const lines = picks.map((v) => {
    const used = v.usedIn.map((id) => sel.project(s, id)).filter((p): p is Project => !!p).map(shortTitle);
    return `- ${link(v.name, routes.libraryItem(v.id))}: ${firstSentences(v.description)}${used.length ? ` Used in ${list(used)}.` : ''}`;
  });
  const intro = hits.length ? `${hits.length === 1 ? 'One voice fits' : `${Num(hits.length)} voices fit`}${words.length ? ` a ${query}` : ''}:` : `Nothing in Voices matches “${query}” closely. The nearest:`;
  await answer(c, `${intro}\n\n${lines.join('\n')}${c.client ? '' : '\n\nIf neither is right, make a new one in the Library: describe it, then audition takes before you keep it.'}`, {
    link: { label: 'Open Voices', to: routes.library('voice') },
    suggestions: c.client ? [] : [`Create a new ${words.filter((w) => VOICE_ADJ.includes(w) || VOICE_ROLE.includes(w)).join(' ') || 'calm explainer'} voice`],
  });
}

async function createVoice(c: Ctx, words: string[]) {
  const adj = words.filter((w) => VOICE_ADJ.includes(w));
  const role = words.filter((w) => VOICE_ROLE.includes(w));
  const name = cap([...adj, ...role].join(' ') || 'New voice');
  const calm = adj.some((a) => ['calm', 'warm', 'soft', 'serious', 'deep'].includes(a));
  const lively = adj.some((a) => ['bright', 'energetic', 'playful', 'upbeat', 'young'].includes(a));
  const settings = calm ? { stability: 0.72, style: 0.2, speed: 0.96 } : lively ? { stability: 0.45, style: 0.55, speed: 1.06 } : { stability: 0.6, style: 0.3, speed: 1 };
  const audio = media.audio(calm ? 'narrator' : lively ? 'voice_creator' : 'voice_host');
  const p = c.here;
  await step(c.run, 'think', 'Designing the voice', `Designed a ${adj.join(', ') || 'neutral'} voice`, { detail: `Stability ${settings.stability} · Style ${settings.style} · Speed ${settings.speed}` });
  ensureAlive(c.run);
  const id = actions.addLibraryItem({
    kind: 'voice', name,
    description: `${cap(adj.join(', ') || 'Neutral')} voice${role.length ? ` for ${role.join(' and ')}s` : ''}. Made with AVA from “${trimTo(c.text, 80)}”. Audition takes before using it.`,
    audio, tags: ['AVA', ...role], usedIn: p ? [p.id] : [],
    voice: { accent: 'US', settings, takes: [] },
  });
  await step(c.run, 'library', 'Adding it to Voices', `Added “${name}” to Voices`, { ms: jitter(400, 700) });
  await answer(c, `**${name}** is in Voices. Open it to write a line and audition takes; keep the one you like and it’s ready for any project.`, { link: { label: 'Open the voice', to: routes.libraryItem(id) } });
}

/* ---------- new projects ---------- */

async function startProject(c: Ctx) {
  if (c.client) return decline(c);
  const x = specFrom(c);
  if (x.product && !c.refs.includes(x.product)) await step(c.run, 'library', `Reading product: ${x.product.name}`, `Read product: ${x.product.name}`, { ms: jitter(450, 800) });
  if (x.brand) await step(c.run, 'library', `Reading skill: ${x.brand.name}`, `Read skill: ${x.brand.name}`, { ms: jitter(450, 800) });
  await step(c.run, 'think', 'Writing the brief', 'Wrote the brief and started the project', { detail: x.detail });
  ensureAlive(c.run);
  const id = actions.createProject({ title: x.title, kind: x.kind, aspect: x.aspect, brief: x.brief, canvas: true, poster: x.product?.images[0] });
  await answer(c, `Started **${x.title}**. The brief is on its page:\n\n> ${x.brief}`, { link: { label: 'Open the Doc', to: routes.doc(id) }, suggestions: ['Generate 4 images'] });
}

/* ---------- what needs you ---------- */

async function status(c: Ctx) {
  const s = getState();
  const L = c.lower;
  const ps = sel.projects(s);
  await step(c.run, 'search', `Checking ${ps.length} ${plural(ps.length, 'project')}`, `Checked ${ps.length} ${plural(ps.length, 'project')}`, { ms: jitter(500, 900) });
  const needs = sel.needsMe(s);
  const out: string[] = [];
  const line = (p: Project, extra = '') => `- ${link(p.title, needsLink(s, p, c.client))}: ${sel.statusLabel(s, p)}.${extra}`;

  if (c.client) {
    const working = ps.filter((p) => !needs.includes(p) && sel.status(s, p) === 'progress');
    out.push(needs.length ? `${Num(needs.length)} ${plural(needs.length, 'thing needs', 'things need')} you:` : 'Nothing needs you right now.');
    if (needs.length) out.push('', ...needs.map((p) => line(p)));
    if (working.length) out.push('', `The studio is working on ${list(working.map((p) => link(p.title, routes.project(p.id))))}.`);
    return answer(c, out.join('\n'), needs[0] ? { link: { label: `Open ${shortTitle(needs[0])}`, to: needsLink(s, needs[0], true) } } : {});
  }

  // a campaign with a change waiting for a yes needs them as much as a project does
  const ads = campaigns(s).flatMap((k) => { const p = k.auto ? undefined : propose(s, k).p; return p ? [{ k, p }] : []; });
  // their own tasks first, by day: the same list Home shows
  const mine = sel.needs(s).flatMap((n) => (n.kind === 'task' ? [n] : []));
  if (mine.length) {
    out.push(`${Num(mine.length)} ${plural(mine.length, 'task is', 'tasks are')} yours:`, '', ...mine.map((n) => {
      const due = fmtDue(n.block.due);
      const to = n.block.target?.view === 'canvas' ? routes.canvas(n.project.id) : n.block.target?.view === 'editor' ? routes.project(n.project.id, { tl: n.block.target.tl }) : routes.doc(n.project.id, n.block.id);
      return `- ${link(docText(n.block.html), to)}, in ${n.project.title}${due ? `. ${due.late ? 'Was due' : 'Due'} ${/^[A-Z][a-z]+day$|^Dec|^Jan/.test(due.label) && !['Today', 'Tomorrow', 'Yesterday'].includes(due.label) ? due.label : due.label.toLowerCase()}` : ''}.`;
    }), '');
  }

  const waiting = ps.filter((p) => { const st = sel.status(s, p); return st === 'review' || (st === 'concept' && sel.directions(s, p.id).length > 0 && !sel.directions(s, p.id).some((d) => d.status === 'chosen')); });
  const working = ps.filter((p) => p.working);
  const waitingFirst = /\bwaiting\b/.test(L) && !/\b(me|you)\b/.test(L);
  const waitLines = waiting.map((p) => line(p));
  if (waitingFirst) {
    out.push(waiting.length ? `${Num(waiting.length)} ${plural(waiting.length, 'project is', 'projects are')} waiting for review:` : 'Nothing is waiting for review right now.');
    if (waiting.length) out.push('', ...waitLines);
    if (needs.length) out.push('', `And ${num(needs.length)} ${plural(needs.length, 'needs', 'need')} you: ${list(needs.map((p) => link(p.title, routes.project(p.id))))}.`);
  } else {
    out.push(needs.length ? `${Num(needs.length)} ${plural(needs.length, 'project needs', 'projects need')} you:` : mine.length ? 'No project is waiting on you beyond those.' : ads.length ? 'No project needs you right now.' : 'Nothing needs you right now.');
    if (needs.length) {
      // the projects that need you are shown as themselves, each with what is newest on it; the rest is said after
      await say(c.run, out.join('\n'));
      out.length = 0;
      show(c.run, { k: 'videos', items: needs.map((p) => {
        const newest = sel.openNotes(s, p.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        return { projectId: p.id, lead: sel.statusLabel(s, p), text: newest ? `Newest from ${personShort(s, newest.authorId)}, ${fmtAgoLong(newest.createdAt)}` : undefined };
      }) });
    }
    if (waiting.length) out.push('Waiting for review:', ...waitLines);
  }
  if (working.length) out.push(...(out.length ? [''] : []), ...working.map((p) => `${p.working!.by === 'claude' ? 'Claude' : sel.person(s, p.working!.by).short} is working on ${link(p.title, routes.project(p.id))}: ${p.working!.what.charAt(0).toLowerCase()}${p.working!.what.slice(1)}.`));
  if (ads.length) out.push(...(out.length ? [''] : []), ...ads.map(({ k, p }) => `On Meta, ${link(nameOf(s, k), k.talkId ? routes.talk(k.talkId) : routes.library(k.libraryId))} has a change waiting for your yes. ${p.text}`));
  const first = waitingFirst ? waiting[0] ?? needs[0] : needs[0];
  if (out.length) await say(c.run, out.join('\n'));
  finish(c.run, {
    link: first && (waitingFirst || !needs.length) ? { label: `Open ${shortTitle(first)}`, to: needsLink(s, first, false) } : undefined,
    suggestions: needs[0] ? [`Summarise the comments on ${shortTitle(needs[0])}`] : [],
  });
}

function needsLink(s: State, p: Project, client: boolean): string {
  if (!sel.visibleVersions(s, p.id).length && sel.directions(s, p.id).length) return client ? routes.present(p.id) : routes.canvas(p.id);
  return routes.project(p.id);
}

/* ====================================================================================================
   conversations: what AVA does with no project around it
   ==================================================================================================== */

// "campaign" alone is also a board, a brief or an idea ("plan a holiday campaign"): it is the ad account's only with a word that says so
const AD_RE = /\b(ad account|ads? (account|performance|spend|results|manager)|meta ads?|facebook ads?|roas|cpa|ctr|ad spend|campaigns|(?:ad|ads|meta|facebook|instagram|paid|lead|leads|sales|awareness|traffic) campaign|campaign (?:performance|results|spend|budget)|which (ad|creative)s?|best.performing|(ad|creative)s? (is|are) (working|performing|tiring|fatigu\w*))\b/;
const TEAM_RE = /\b(team|everyone|studio|we)\b.*\b(perform\w*|doing|output|deliver\w*|velocity|productiv\w*|workload|busy)\b|\b(perform\w*|workload|output)\b.*\bteam\b|\bhow many (videos|renders)\b|\bwho (delivered|made|is (busy|free))\b/;
/** what a line can ask to have made: the things that are videos */
const VIDEO_WORDS = 'videos?|ads?|advert|spot|reel|explainer|ugc|lesson|trailer|teaser|clips?|shorts|promo|commercial|film|animation|tutorial';
const MAKE_RE = new RegExp(
  '\\b(start|new project|kick off)\\b|\\b(ad|explainer|video) for\\b'
  + `|\\b(make|build|create|produce|generate|design|film|record|animate|put together|come up with|cut|write|draft|outline|storyboard|pitch|shoot|launch|plan (?:a|an|the|our|my|some))\\b.*\\b(${VIDEO_WORDS}|script|storyboard|concept|campaign|directions?|brief|something|content)\\b`
  // asked for without a verb of making: "I need a 15-second teaser for the holiday sale", "how about a video on saving?", "another ad for Family Hub"
  + `|\\b(?:(?:how|what) about|(?:i|we)(?:'d| would)? (?:need|want|like)|let.?s (?:do|have)|give me|get me|can (?:i|we) (?:get|have)) (?:a|an|some|another|one more)\\b.*\\b(${VIDEO_WORDS})\\b`
  + `|^(?:an? )?(?:new|another) (?:[a-z0-9'-]+ ){0,3}(?:${VIDEO_WORDS})\\b`,
);
/** a line that sends, shares, opens or asks about something that exists is not a request to make something new */
const NOT_MAKE_RE = /^(?:please |can you |could you |ava,? )*(?:send|share|ship|open|show|summari[sz]e|(?:tag|mark) (?:it|this|these|those|that|them|all|every|v\d+|as)|what(?! about)|how(?! about)|where|who|when|which|why(?! not| don.?t)|is|are|was|were|does|did|do|has|have)\b/;

/* ---------- tasks: a task is a project on a board, so AVA makes one by making the project and placing it ---------- */

const TASK_RE = /^(?:please |can you |could you |ava,? )*(?:create|add|make|file|log|start|open)\b[^.?!]*\btask\b|^(?:new )?task\s*[:,-]|\bput\b[^.?!]*\bon (?:the|this|a|my|our) (?:[\w ]+ )?board\b|\b(?:make|turn) (?:it|this|that) (?:into )?a task\b/;
const BOARD_RE = /\bwho has what\b|\b(?:what(?:'s| is)|anything|which (?:tasks?|videos?) (?:is|are)) (?:late|overdue|stuck|unassigned)\b|\b(?:where|how) (?:does|do|is|are) (?:the |this |our )?(?:[\w ]+ )?(?:board|production|pipeline)\b|\b(?:board|pipeline)\b.*\b(?:stand|status|late|overdue|summar\w*)\b|\bsummari[sz]e (?:the |this )?(?:[\w ]+ )?board\b/;
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** the board a sentence is about: one it names, the one on screen, the one this project is on, else the first */
function boardFor(c: Ctx, orFirst = true): Board | undefined {
  const s = getState();
  const boards = sel.boards(s);
  const named = [...boards].sort((a, b) => b.name.length - a.name.length).find((b) => c.lower.includes(b.name.toLowerCase()));
  return named ?? (c.place?.kind === 'board' ? sel.board(s, c.place.id) : undefined) ?? (c.here?.task ? sel.board(s, c.here.task.boardId) : undefined) ?? (orFirst ? boards[0] : undefined);
}

async function makeTask(c: Ctx) {
  const s = getState();
  const people = teamOf(s.people);
  let board = boardFor(c);
  // "put this on the board", said inside a project: the project becomes the task
  const itself = /\b(?:put|add|move) (?:it|this|that|this project|the project)\b|\b(?:make|turn) (?:it|this|that) (?:into )?a task\b/.test(c.lower);
  if (itself && c.here) {
    if (!board) { const id = actions.createBoard('Video production', ['Brief', 'In production', 'In review', 'Done']); board = sel.board(getState(), id)!; }
    const was = c.here.task ? { ...c.here.task } : null;
    const col = board.columns[0];
    await step(c.run, 'edit', `Putting it on ${board.name}`, `Put it on ${board.name}`, { ms: jitter(400, 650) });
    ensureAlive(c.run);
    const pid = c.here.id, bid = board.id;
    actions.moveTask(pid, bid, col.id);
    undoers.set(c.run.thread, { what: c.here.title, run: () => { if (was) actions.moveTask(pid, was.boardId, was.col, was.order); else actions.removeTask(pid); } });
    return answer(c, `**${c.here.title}** is a task on ${link(board.name, routes.tasks(board.id))} now, in **${col.name}**. It is the same project: the chip beside its name moves it along.`, { suggestions: ['Undo that'] });
  }

  // what the task is: the sentence without its lead, its board, who and when
  let t = c.text.trim().replace(/[.!]+$/, '');
  t = t.replace(/^(?:please |can you |could you |ava,? )*(?:create|add|make|file|log|start|open)\s+(?:(?:a|an|the|one|new|video|another)\s+)*task\b\s*/i, '').replace(/^(?:new )?task\b\s*/i, '');
  if (board) t = t.replace(new RegExp(`\\b(?:on|to|in|onto)\\s+(?:the\\s+|our\\s+|my\\s+)?${esc(board.name)}(?:\\s+board)?\\b`, 'i'), ' ');
  t = t.replace(/\b(?:on|to|in|onto)\s+(?:the|this|our|my)\s+board\b/i, ' ').replace(/\s+/g, ' ').replace(/^[\s:,\-–]+/, '').trim();
  let assigneeId: string | undefined;
  const who = (re: RegExp) => {
    const m = re.exec(t);
    if (!m) return false;
    const name = m[1].toLowerCase();
    const x = name === 'me' || name === 'myself' ? people.find((q) => q.id === s.viewer.personId) : people.find((q) => q.short.toLowerCase() === name || q.name.split(' ')[0].toLowerCase() === name);
    if (!x) return false;
    assigneeId = x.id;
    t = `${t.slice(0, m.index)} ${t.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim();
    return true;
  };
  void (who(/^for ([\p{L}]+)\b[:,]?\s*/u) || who(/(?:^|\s)@([\p{L}]+)/u) || who(/[,;]?\s*(?:and )?(?:assign(?:ed)? (?:it )?to|give it to|owner:?)\s+([\p{L}]+)\b/iu) || who(/\s+for ([\p{L}]+)(?=\s+(?:by|due|before|today|tomorrow|next week)\b|$)/iu));
  t = t.replace(/^(?:to|that says|called|named|titled)\s+/i, '').replace(/^["“](.+)["”]$/, '$1').trim();
  const read = readTask(t, people);
  const draft = c.talk?.draft;
  // "make it a task" in a conversation where a brief was drafted: the task is that brief
  const title = read.title.trim() && !/^(it|this|that)$/i.test(read.title.trim()) ? read.title.trim() : draft?.title ?? '';
  if (!title) return answer(c, 'What is the task? Say it in a line, with a name and a day if you like.', { suggestions: [`Create a task for ${people.find((x) => x.id !== s.viewer.personId)?.short ?? 'me'} to cut a 15-second teaser by Friday`] });
  if (!board) {
    await step(c.run, 'edit', 'Starting a board', 'Started the board Video production', { ms: jitter(350, 600) });
    ensureAlive(c.run);
    board = sel.board(getState(), actions.createBoard('Video production', ['Brief', 'In production', 'In review', 'Done']))!;
  }
  const col = board.columns[0];
  await step(c.run, 'edit', `Adding it to ${board.name}`, `Added a task to ${board.name}`, { ms: jitter(450, 700), detail: col.name });
  ensureAlive(c.run);
  const brief = draft && title === draft.title ? draft.brief : '';
  const person = assigneeId ? sel.person(s, assigneeId) : undefined;
  const pid = actions.createTask(board.id, col.id, { title, brief, assigneeId, due: read.due ?? undefined, kind: draft && title === draft.title ? draft.kind : undefined, aspect: draft && title === draft.title ? draft.aspect : undefined });
  if (!pid) return answer(c, 'I could not add that task. Try it from the board.', { link: { label: `Open ${board.name}`, to: routes.tasks(board.id) } });
  undoers.set(c.run.thread, { what: title, run: () => { actions.deleteProject(pid); } });
  const due = fmtDue(read.due);
  await answer(c, `**${title}** is on ${link(board.name, routes.tasks(board.id))}, in **${col.name}**${person ? `, with ${person.id === s.viewer.personId ? 'you' : person.short}` : ''}${due ? `, due ${/^(Today|Tomorrow|Yesterday)$/.test(due.label) ? due.label.toLowerCase() : due.label}` : ''}.\n\nThe task is a project: ${brief ? 'the brief is on its page' : 'its page is ready for the brief'}, with a first to-do list, and its Canvas and Editor are there when the work starts.`, {
    link: { label: brief ? 'Open its brief' : 'Write its brief', to: routes.doc(pid) },
    suggestions: ['Undo that', ...(person ? [] : ['Who has what on this board?'])],
  });
}

/** where a board stands: what each column holds, what is late, what nobody has */
async function boardStatus(c: Ctx) {
  const s = getState();
  const board = boardFor(c);
  if (!board) return help(c);
  await step(c.run, 'read', `Reading ${board.name}`, `Read ${board.name}`, { ms: jitter(450, 700) });
  const cards = sel.cards(s, board.id);
  const done = new Set(board.columns.filter((x) => x.done).map((x) => x.id));
  const open = cards.filter((p) => !done.has(p.task!.col));
  const late = open.filter((p) => fmtDue(p.task!.due)?.late);
  const nobody = open.filter((p) => !p.task!.assigneeId);
  const task = (p: Project) => link(p.title, routes.doc(p.id));
  if (/\bwho has what\b|\bwho\b/.test(c.lower)) {
    const by = new Map<string, Project[]>();
    open.forEach((p) => { const k = p.task!.assigneeId ?? ''; by.set(k, [...(by.get(k) ?? []), p]); });
    const lines = [...by.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || b[1].length - a[1].length)
      .map(([id, ps]) => `- **${id ? (id === s.viewer.personId ? 'You' : sel.person(s, id).short) : 'Nobody yet'}** · ${list(ps.map(task))}`);
    return answer(c, open.length ? `On ${link(board.name, routes.tasks(board.id))}, ${num(open.length)} ${plural(open.length, 'task is', 'tasks are')} open:\n\n${lines.join('\n')}` : `Nothing is open on ${link(board.name, routes.tasks(board.id))}.`, { link: hereId() === board.id ? undefined : { label: `Open ${board.name}`, to: routes.tasks(board.id) } });
  }
  const lines = board.columns.map((col) => {
    const xs = cards.filter((p) => p.task!.col === col.id);
    return `- **${col.name}** · ${xs.length}${xs.length && !col.done ? `: ${list(xs.slice(0, 3).map(task))}${xs.length > 3 ? ` and ${num(xs.length - 3)} more` : ''}` : ''}`;
  });
  const notes = [
    late.length ? `${Num(late.length)} ${plural(late.length, 'is', 'are')} past ${plural(late.length, 'its', 'their')} day: ${list(late.map(task))}.` : 'Nothing is late.',
    nobody.length ? `${Num(nobody.length)} ${plural(nobody.length, 'has', 'have')} nobody on ${plural(nobody.length, 'it', 'them')} yet: ${list(nobody.slice(0, 3).map(task))}.` : '',
  ].filter(Boolean).join(' ');
  await answer(c, `${link(board.name, routes.tasks(board.id))} has ${num(cards.length)} ${plural(cards.length, 'task')}, ${num(open.length)} still open.\n\n${lines.join('\n')}\n\n${notes}`, {
    link: hereId() === board.id ? undefined : { label: `Open ${board.name}`, to: routes.tasks(board.id) },
    suggestions: ['Who has what on this board?'],
  });
}

/* ---------- Home: a widget is asked for in a sentence ---------- */

/* Something to look at, asked for in a sentence: someone's tasks, the styles a person made, the renders of a month,
   what the team did. The answer is the widget the same sentence makes on Home, and it can be kept there. Comments,
   campaigns and files keep the answers they already have (moments, the ads reader, folders). */
const VIEW_RE = /^(?:please |can you |could you |ava,? )*(?:show me|list|give me|display|see|find|track|what are|what is|which|what did|what has|what have|where (?:do|does|is|are)|how far)\b/;
const lastView = new Map<string, Omit<Widget, 'id'>>();
function viewAsked(c: Ctx): Made | null {
  const made = widgetOf(c.text, getState());
  const v = made?.draft.kind === 'view' ? made.draft.view : undefined;
  if (!made || !v || made.draft.also) return null;
  const named = !!v.who || /@/.test(c.lower);
  const ok = v.source === 'tasks' ? named || !!v.days || !!v.state
    : v.source === 'things' ? v.thing !== 'file' && v.thing !== 'brand' && (named || !!v.days || /\b(?:latest|newest|recent)\b/.test(c.lower))
    : v.source === 'renders' || v.source === 'projects' ? named
    // where every project stands: asked of projects by name, never of a campaign this conversation is about
    : v.source === 'progress' ? /\bprojects?\b|\bvideos?\b|\beverything\b/.test(c.lower) && !adsLast.has(c.run.thread)
    // the ad account's videos by their results: the same answer the widget gives. Inside a conversation about one
    // campaign the ads reader answers for that campaign, and with Meta not connected it says what is missing
    : v.source === 'adVideos' ? !adsLast.has(c.run.thread) && !needsOf(getState(), made.draft).length
    : v.source === 'activity';
  return ok ? made : null;
}
async function showView(c: Ctx, made: Made) {
  const s = getState();
  const w = made.draft;
  const d = viewData(s, w.view!);
  const n = d.items.length;
  await step(c.run, 'search', 'Looking it up', n ? `Found ${n} ${n === 1 ? d.unit[0] : d.unit[1]}` : 'Looked it up', { ms: jitter(450, 700) });
  ensureAlive(c.run);
  const note = made.notes.length ? `${made.notes.join('. ')}. ` : '';
  const order = w.view!.source === 'tasks' ? (w.view!.state === 'done' ? 'the last one finished first' : 'the soonest first') : w.view!.source === 'progress' ? 'what is due soonest first' : w.view!.source === 'activity' ? 'the latest first' : 'the newest first';
  const ranked = w.view!.source === 'adVideos';
  const by = ranked ? (RANKS.find((r) => r.id === (w.view!.cols?.[0] ?? 'results'))?.label ?? 'Conversions') : '';
  await say(c.run, !n ? `${note}${d.empty}`
    : ranked ? `${note}**${widgetName(s, w)}** ${d.span === 'this month' ? d.span : `in ${d.span}`}, by ${/^[A-Z]{2,}/.test(by) ? by : by.toLowerCase()}.`
    : `${note}**${widgetName(s, w)}**${d.span ? `, the last ${d.span}` : ''}${n > 1 ? `, ${order}` : ''}.`);
  if (n) show(c.run, { k: 'view', size: w.size === 's' ? 'm' : w.size, view: w.view! });
  if (n) lastView.set(c.run.thread, w); else lastView.delete(c.run.thread);
  finish(c.run, { suggestions: n ? ['Put it on my Home'] : [] });
}

const HOME_RE = /\b(?:add|put|pin|show|track|keep|create|make|build|give me)\b.*\b(?:(?:to|on|in) (?:my |the )?(?:home ?page|home|dashboard)|widget)\b/;
const METRIC_WORDS: [MetricId, RegExp][] = [
  ['delivered', /\b(?:videos? )?deliver\w*|\bvideos? (?:a|per|each|every) day\b|\boutput\b/],
  ['renders', /\brenders?\b/],
  ['tasks', /\btasks? (?:done|completed|finished|closed)\b/],
  ['resolved', /\b(?:notes?|feedback) (?:resolved|closed|addressed)\b|\bresolved (?:notes?|feedback)\b|\bresolved\b/],
  ['comments', /\bnotes?\b|\bfeedback\b/],
  ['approved', /\bapprov\w*/],
  ['spend', /\b(?:ad )?spend\b|\bspent\b/],
  ['roas', /\broas\b|\breturn on ad\b/],
  ['ctr', /\bctr\b|\bclick.?through\b/],
  ['cpa', /\bcpa\b|\bcost per\b/],
];

/** the widget a sentence asks for (read the same way Home's own widget maker reads it) */
export function widgetFrom(lower: string, _boards: Board[]): Omit<Widget, 'id'> | null {
  return widgetOf(lower, getState())?.draft ?? null;
}

async function addToHome(c: Ctx) {
  const s = getState();
  const w = widgetFrom(c.text, sel.boards(s)) ?? lastView.get(c.run.thread) ?? null;
  if (!w) return answer(c, 'What should it show? Say it the way you would ask a person: a number day by day (videos delivered, comments, ad spend), a board, or a list of anything here, such as the active tasks of someone on the team, the latest styles, or the campaigns that are running with their spend.', { suggestions: ['Add videos delivered per day next to comments to my Home', 'Add the ad account to my Home', 'Add what is next for me to my Home'] });
  const mine = sel.home(s).widgets;
  const same = mine.find((x) => x.kind === w.kind && x.metric === w.metric && x.compare === w.compare && (x.days ?? 7) === (w.days ?? 7) && x.boardId === w.boardId && JSON.stringify([x.view ?? null, x.also ?? null]) === JSON.stringify([w.view ?? null, w.also ?? null]));
  const what = w.kind === 'metric'
    ? `**${METRICS[w.metric!].label}** per day${w.compare ? `, next to **${METRICS[w.compare].label.toLowerCase()}**` : ''}, over the last ${w.days} days`
    : w.kind === 'ads' ? 'the **ad account**: spend, ROAS and the creative carrying it'
    : w.kind === 'rank' ? `**${METRICS[w.metric!].label}** by person, over the last ${w.days} days`
    : w.kind === 'board' ? `**${sel.board(s, w.boardId)?.name ?? 'the board'}**, column by column`
    : w.kind === 'view' ? `**${widgetName(s, w)}**`
    : '**Up next**: what is yours, by day';
  if (same) return answer(c, `That one is already on your Home: ${what}.`, { link: { label: 'Open Home', to: routes.home() } });
  await step(c.run, 'edit', 'Adding a widget to your Home', 'Added a widget to your Home', { ms: jitter(450, 700) });
  ensureAlive(c.run);
  const id = actions.addWidget(w);
  const waits = needsOf(getState(), w);
  undoers.set(c.run.thread, { what: 'Your Home', run: () => { actions.removeWidget(id); } });
  await answer(c, `It is on your Home: ${what}.${w.kind === 'metric' && !w.compare ? ' Ask for a second number and I will stand it beside this one.' : ''}${waits.length ? ` It is waiting for **${waits.map((i) => integration(i).name).join(' and ')}**: connect it from the widget and it fills in.` : ''}\n\nIts size and what it shows change from the widget itself.`, {
    link: { label: 'Open Home', to: routes.home() },
    suggestions: ['Undo that'],
  });
}

/** what the last thing AVA did in a thread takes back */
type Undoer = { what: string; run: () => boolean | void };
/** what AVA can take back, by conversation. A new one is the last thing done there, so "undo" means it again and
    not a campaign change from before it. */
const undoers = new (class extends Map<string, Undoer> { set(thread: string, u: Undoer) { adsLast.delete(thread); return super.set(thread, u); } })();

async function undoLast(c: Ctx) {
  const u = undoers.get(c.run.thread);
  if (!u) return help(c);
  undoers.delete(c.run.thread);
  await step(c.run, 'library', 'Putting everything back', 'Put everything back', { ms: jitter(500, 800) });
  ensureAlive(c.run);
  if (u.run() === false) return answer(c, `${u.what} has changed since, so I left it alone. In the Editor, ⌘Z takes it back step by step.`);
  await answer(c, `Done. ${u.what} is the way it was before I touched it.`);
}

const folderLink = (l: Library) => link(l.name, routes.library(l.id));

/** "Organize everything I just uploaded to this folder": sections and folders, nothing renamed, nothing deleted */
/* ---------- a folder: what is in it, and its name ---------- */

type FolderAsk = 'what' | 'long' | 'new' | 'who';
const RENAME_FOLDER_RE = /^(?:please |can you |could you |ava,? )*(?:rename (?:this|the|that) folder(?: to| as)?|call (?:this|that) folder) ["“']?(.{1,60}?)["”']?[.!]?$/i;

/** a Library folder the line names, the longest name first */
const folderSaid = (s: State, L: string) => s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId))
  .sort((a, b) => b.name.length - a.name.length).find((l) => L.includes(l.name.toLowerCase()));

/** a question about what a folder holds: its files, how long they run, the newest, who added them */
function folderAsk(L: string, named: boolean): FolderAsk | undefined {
  if (/\b(?:comments?|notes?|brief|doc|board|campaigns?|account|tasks?)\b/.test(L)) return undefined;
  if (/\bwho (?:uploaded|added|made|put|shot|filmed)\b/.test(L)) return 'who';
  if (/\b(?:newest|oldest)\b|\b(?:which|what)(?:['’]s| is| one is)? (?:the )?(?:latest|most recent|last one)\b|\bwhen (?:were|was) (?:these|they|this|it|those) (?:uploaded|added|made)\b/.test(L)) return 'new';
  if (/\bhow long (?:are|is) (?:these|those|they|this one|each|all|everything|the (?:videos?|clips?|files?|creatives?|ones?)|[a-z]+ (?:videos?|clips?|files?))\b|\b(?:longest|shortest)\b|\b(?:runtime|running time)\b/.test(L)) return 'long';
  if (/\bwhat(?:['’]s| is| do we have| have we got)? (?:in|inside) (?:(?:this|the|that|my|our) )?(?:folder|here|there|it)\b|\bwhat are these\b|\bsummari[sz]e\b.*\b(?:folder|these|here|this)\b|\bhow many (?:videos?|files?|images?|clips?|things|creatives|items|assets)\b|\blist (?:the |these |all |everything)/.test(L)) return 'what';
  if (named && /\bwhat(?:['’]s| is| do we have)? (?:in|inside)\b|\bsummari[sz]e\b|\bhow many\b/.test(L)) return 'what';
  return undefined;
}

async function aboutFolder(c: Ctx, lib: Library, ask: FolderAsk) {
  const s = getState();
  await step(c.run, 'read', `Looking through ${lib.name}`, `Looked through ${lib.name}`, { ms: jitter(500, 800) });
  const items = s.library.filter((i) => i.libraryId === lib.id);
  const inside = s.libraries.filter((l) => l.parentId === lib.id);
  if (!items.length) return answer(c, inside.length ? `${lib.name} holds no files of its own, only ${inside.length === 1 ? 'the folder' : 'the folders'} ${list(inside.map(folderLink))}.` : `${lib.name} is empty.`);
  const label = (i: LibraryItem) => (i.kind !== 'file' ? KIND_LABEL[i.kind].one.toLowerCase() : i.file?.type === 'video' ? 'video' : i.file?.type === 'image' ? 'image' : i.file?.type === 'audio' ? 'audio file' : 'other file');
  const labels = uniq(items.map(label));
  const kinds = list(labels.map((k) => { const n = items.filter((i) => label(i) === k).length; return `${num(n)} ${plural(n, k)}`; }));
  const name = (i: LibraryItem) => `“${link(i.name, routes.libraryItem(i.id))}”`;
  const who = (id: string) => (id === s.viewer.personId ? 'you' : personShort(s, id));
  /** "2 days ago", "yesterday", or "on Dec 11" */
  const at = (iso: string) => { const x = fmtAgoLong(iso); return /^[A-Z][a-z]{2} \d/.test(x) ? `on ${x}` : x; };
  const byAge = [...items].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const newest = byAge[0];
  const oldest = byAge[byAge.length - 1];
  // what runs: the videos, or the audio in a folder without any
  const secs = (i: LibraryItem) => Math.round(i.file?.duration ?? 0);
  const runs = (type: 'video' | 'audio') => items.filter((i) => i.file?.type === type && secs(i) > 0);
  const noun = runs('video').length ? 'video' : 'audio file';
  const timed = (runs('video').length ? runs('video') : runs('audio')).sort((x, y) => secs(y) - secs(x));
  const only = timed.length === items.length;
  const total = fmtTime(Math.round(timed.reduce((n, i) => n + (i.file?.duration ?? 0), 0)));
  const same = timed.length > 1 && secs(timed[0]) === secs(timed[timed.length - 1]);
  const count = (p: string) => items.filter((i) => i.by === p).length;
  const people = uniq(items.map((i) => i.by)).sort((x, y) => count(y) - count(x));
  const when = at(newest.createdAt);
  /** they all came in together, as far as the page tells time */
  const together = items.length > 1 && at(oldest.createdAt) === when;

  if (ask === 'long') {
    if (!timed.length) return answer(c, `Nothing in ${lib.name} has a length. It holds ${kinds}.`);
    if (timed.length === 1) return answer(c, `${name(timed[0])} runs ${fmtTime(secs(timed[0]))}.`);
    if (same) return answer(c, `All ${num(timed.length)} ${only ? '' : `${noun}s `}run ${fmtTime(secs(timed[0]))}, ${total} in all.`);
    return answer(c, `The longest ${only ? '' : `${noun} `}is ${name(timed[0])} at ${fmtTime(secs(timed[0]))}, the shortest ${name(timed[timed.length - 1])} at ${fmtTime(secs(timed[timed.length - 1]))}. Together they run ${total}.`);
  }
  if (ask === 'new') {
    return answer(c, items.length === 1
      ? `${name(newest)} is the only one here. ${cap(who(newest.by))} added it ${when}.`
      : together ? `They all came in ${when}${people.length === 1 ? `, from ${who(people[0])}` : ''}. The last one added is ${name(newest)}.`
      : `The newest is ${name(newest)}: ${who(newest.by)} added it ${when}. The oldest is ${name(oldest)}, added ${at(oldest.createdAt)}.`);
  }
  const by = people.length === 1
    ? `${cap(who(people[0]))} added ${items.length === 1 ? 'it' : ask === 'who' ? `all ${num(items.length)}` : 'them'}${items.length === 1 || together ? ` ${when}` : `, the newest ${when}`}.`
    : `${people.length > 3 && ask !== 'who' ? `${Num(people.length)} people added them` : cap(list(people.map((p, i) => `${who(p)} ${i ? '' : 'added '}${num(count(p))}`)))}. The newest is ${name(newest)}, from ${who(newest.by)}, ${when}.`;
  if (ask === 'who') return answer(c, by);

  const filed = lib.sections.map((sec) => ({ title: sec.title, n: items.filter((i) => i.sectionId === sec.id).length })).filter((x) => x.n);
  const out = [filed.length > 1
    ? `**${lib.name}** holds ${labels.length > 2 ? `${items.length} items` : kinds}, under ${list(filed.map((x) => `${x.title} (${num(x.n)})`))}.`
    : `**${lib.name}** holds ${kinds}${items.length <= 6 ? `: ${list(items.map(name))}` : ''}.`];
  if (inside.length) out.push(`Inside it ${inside.length === 1 ? 'is the folder' : 'are the folders'} ${list(inside.map(folderLink))}.`);
  if (timed.length === 1) out.push(`${items.length === 1 ? 'It' : timed[0].name} runs ${fmtTime(secs(timed[0]))}.`);
  else if (same) out.push(`Each ${only ? '' : `${noun} `}runs ${fmtTime(secs(timed[0]))}.`);
  else if (timed.length) out.push(`${only ? 'They run' : `The ${noun}s run`} from ${fmtTime(secs(timed[timed.length - 1]))} to ${fmtTime(secs(timed[0]))}, ${total} in all.`);
  out.push(by);
  await answer(c, out.join(' '));
}

async function renameFolder(c: Ctx, lib: Library, name: string) {
  const was = lib.name;
  if (name.toLowerCase() === was.toLowerCase()) return answer(c, `It is already called ${was}.`);
  await step(c.run, 'library', 'Renaming the folder', 'Renamed the folder', { ms: jitter(350, 600) });
  ensureAlive(c.run);
  actions.renameLibrary(lib.id, name);
  undoers.set(c.run.thread, { what: was, run: () => { actions.renameLibrary(lib.id, was); } });
  await answer(c, `This folder is **${name}** now. It was ${was}.`, { suggestions: ['Undo that'] });
}

async function organize(c: Ctx) {
  if (c.client) return decline(c);
  const s = getState();
  const L = c.lower;
  const mine = s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId));
  const named = [...mine].sort((a, b) => b.name.length - a.name.length).find((l) => L.includes(l.name.toLowerCase()));
  const lib = named ?? (c.place?.kind === 'library' ? sel.libraryById(s, c.place.id) : undefined);
  if (!lib) {
    const messy = messyFolders(s);
    return answer(c, messy.length ? 'Which folder? These have the most waiting to be filed.' : 'Which folder? Open it in Storage and ask me there, or name it.', { suggestions: messy.map((l) => `Organize ${l.name}`), link: messy.length ? undefined : { label: 'Open Storage', to: routes.library() } });
  }
  await step(c.run, 'read', `Looking through ${lib.name}`, `Looked through ${lib.name}`, { ms: jitter(600, 900) });
  const plan = planOrganize(getState(), lib.id);
  if (!plan || !plan.count) {
    const secs = lib.sections.map((x) => x.title);
    return answer(c, secs.length ? `${folderLink(lib)} is already in order: everything sits under ${list(secs.map((x) => `**${x}**`))}. Nothing is waiting to be filed.` : `${folderLink(lib)} is empty. Drop files into it and ask me again.`, { link: { label: `Open ${lib.name}`, to: routes.library(lib.id) } });
  }
  const undo = startUndo(lib.id);
  c.run.undo.push(() => undoOrganize(lib.id, undo));
  for (let i = 0; i < plan.groups.length; i++) {
    const g = plan.groups[i];
    const n = g.items.length + g.folders.reduce((a, f) => a + f.items.length, 0);
    const what = `${n} ${plural(n, 'thing')}${g.folders.length ? `, ${num(g.folders.length)} ${plural(g.folders.length, 'folder')}` : ''}`;
    await step(c.run, 'library', `Making a section: ${g.title}`, `${g.title}: ${what}`, { ms: jitter(520, 820) });
    ensureAlive(c.run);
    applyGroup(plan, i, undo);
  }
  ensureAlive(c.run);
  finishOrganize(plan);
  undoers.set(c.run.thread, { what: lib.name, run: () => undoOrganize(lib.id, undo) });
  const folders = plan.groups.flatMap((g) => g.folders);
  const lines = plan.groups.map((g) => {
    const n = g.items.length + g.folders.reduce((a, f) => a + f.items.length, 0);
    return `- **${g.title}** · ${n}${g.folders.length ? `, with ${list(g.folders.map((f) => `${f.name} (${f.items.length})`))} in ${plural(g.folders.length, 'a folder of its own', 'folders of their own')}` : ''}`;
  });
  await answer(c, `${folderLink(lib)} is in order: ${num(plan.count)} ${plural(plan.count, 'item')} in ${num(plan.groups.length)} ${plural(plan.groups.length, 'section')}${folders.length ? ` and ${num(folders.length)} ${plural(folders.length, 'folder')}` : ''}.\n\n${lines.join('\n')}\n\nI only moved things. Nothing was renamed or deleted.`, {
    link: hereId() === lib.id ? undefined : { label: `Open ${lib.name}`, to: routes.library(lib.id) },
    suggestions: ['Undo that'],
  });
}

const SAMPLE = 'These are sample numbers: the Meta Ads connection is not set up in this prototype.';

async function adAccount(c: Ctx) {
  const s = getState();
  const ws = sel.workspace(s);
  /* nothing is said about a source that is not connected */
  if (!isConnected(s, 'meta')) {
    return answer(c, 'I cannot see the ad account yet: **Meta Ads** is not connected. Connect it once for the organization and I can read the spend, the results and which videos carry them.', {
      link: { label: 'Connect Meta Ads', to: '/context?tab=integrations&at=meta' },
      suggestions: ['How is the team doing this week?', 'What needs me today?'],
    });
  }
  await step(c.run, 'search', 'Reading the ad account', 'Read 7 days of the ad account', { ms: jitter(700, 1000), detail: 'Sample numbers' });
  const f = (id: Parameters<typeof series>[0]) => figure(id, series(id, 7, ws.id));
  const wk = (id: Parameters<typeof series>[0]) => `${fmtChange(change(id, 7, ws.id))} on the week before`;
  const cuts = sel.projects(s).filter((p) => p.versionIds.length).slice(0, 2);
  const best = cuts[0], tired = cuts[1];
  await say(c.run, 'The ad account, last 7 days.');
  show(c.run, { k: 'figures', items: [
    { label: 'Spend', value: fmtMetric('spend', f('spend')), note: wk('spend') },
    { label: 'ROAS', value: fmtMetric('roas', f('roas')), note: wk('roas') },
    { label: 'Cost per result', value: fmtMetric('cpa', f('cpa')), note: wk('cpa') },
  ] });
  if (best) show(c.run, { k: 'videos', items: [
    { projectId: best.id, lead: 'Carrying the account', text: `ROAS ${fmtMetric('roas', f('roas') * 1.4)} after 12 days` },
    ...(tired ? [{ projectId: tired.id, lead: 'Tiring', text: 'CTR down 31% since Monday' }] : []),
  ] });
  // what runs from the Library is part of the account: the campaign itself, with what there is to decide on it
  const live = campaigns(s).filter((x) => x.status === 'live' && x.day > 0).at(-1);
  if (live) {
    const lib = folderOf(s, live);
    await say(c.run, `${lib ? folderLink(lib) : 'One campaign'} is running from Storage.${propose(s, live).p ? ' There is a change to decide on it.' : ''}`);
    freezeEarlier(c.run.thread, live.id, summaryOf(s, live));
    show(c.run, { k: 'campaign', id: live.id });
  }
  await answer(c, `${best && !live ? `I would remix ${shortTitle(best)} into two new openers before the tired one drags the average down.\n\n` : ''}${SAMPLE}`, {
    suggestions: ['Add the ad account to my Home', best ? `Draft a brief to remix ${shortTitle(best)}` : 'How is the team doing this week?', 'How is the team doing this week?'].filter((x, i, a) => a.indexOf(x) === i),
  });
}

const FEED_RE = /\b(slack|discord|whats ?app)\b|#[a-z][\w-]{2,}/;
const BEST_ADS_RE = /\b(best|top|winning|strongest)\b.*\bads?\b|\bads?\b.*\b(best|top|insights?|worked|working)\b|\b(analy[sz]e|study|learn from)\b.*\bads?\b/;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** "Review the latest client feedback in our Slack channel and apply those corrections to this video": read the
    channel where it lives, show what was asked as moments of the video, and (when asked) put them on the render
    as comments and make the next version from them. */
async function feedbackFrom(c: Ctx) {
  let s = getState();
  const L = c.lower;
  const id: IntegrationId = /discord/.test(L) ? 'discord' : /whats ?app/.test(L) ? 'whatsapp' : /slack/.test(L) ? 'slack' : (['slack', 'discord', 'whatsapp'] as IntegrationId[]).find((x) => isConnected(s, x) && placesOf(s, x).some((p) => L.includes(p.toLowerCase()))) ?? 'slack';
  const i = integration(id);
  if (!isConnected(s, id)) {
    return answer(c, `I cannot read **${i.name}** yet: it is not connected. Connect it once for the organization, choose the ${i.place}s I may read, and I can fetch what was said there and act on it.`, {
      link: { label: `Connect ${i.name}`, to: `/context?tab=sources&at=${id}` }, suggestions: c.here ? ['Summarise the open comments'] : ['What needs me today?'],
    });
  }
  const place = placeSaid(s, id, c.text);
  if (!place) return answer(c, `Every ${i.place} of ${i.name} is switched off, so there is nothing I may read there.`, { link: { label: `Open ${i.name}`, to: `/context?tab=sources&at=${id}` } });
  const said = feed(id, place);
  await step(c.run, 'read', `Reading ${place} in ${i.name}`, `Read ${place}: ${said.length} ${plural(said.length, 'message')}`, { ms: jitter(650, 950), detail: list(uniq(said.map((m) => personShort(s, m.who)))) });
  // the video the feedback is about: this one, else the one the messages themselves point at
  const p = c.here ?? sel.project(s, said.find((m) => m.projectId)?.projectId ?? '');
  // in a conversation, what was read and the video it is about stay in mind: the side of the conversation shows them
  if (c.talk) { actions.talkConnect(c.talk.id, { kind: 'source', id: sourceId(id, place) }); if (p) actions.talkConnect(c.talk.id, { kind: 'project', id: p.id }); }
  const mine = p ? said.filter((m) => m.projectId === p.id) : [];
  if (!p || !mine.length) {
    return answer(c, `The latest in ${place}:\n\n${said.slice(0, 4).map((m) => `- **${personShort(s, m.who)}**: ${m.text}`).join('\n')}\n\n${c.here ? `None of it is about ${c.here.title}.` : 'Name a project and I will check what applies to it.'}`, { suggestions: c.here ? ['Summarise the open comments'] : ['What needs me today?'] });
  }
  const tl = videoOf(s, c, p);
  const v = sel.latest(s, p.id, tl);
  const have = sel.notes(s, p.id);
  const fresh = mine.filter((m) => !have.some((n) => n.body === m.text));
  const names = list(uniq(mine.map((m) => personShort(s, m.who))));
  await say(c.run, `${Num(mine.length)} ${plural(mine.length, 'correction')} for ${p.title}${v ? ` since v${v.n}` : ''}, from ${names}.${fresh.length === mine.length ? ' None of them is on the render yet.' : ''}`);
  show(c.run, { k: 'moments', items: mine.map((m): MomentLine => ({ at: { projectId: p.id, tl, versionId: v?.id, t: m.t ?? 0 }, by: m.who, text: m.text, mark: i.name })) });
  const apply = /\b(apply|fix|address|make|correct\w*|implement|do (it|them|those|these))\b/.test(L);
  if (!apply || c.client || !v) {
    return finish(c.run, { suggestions: c.client || !v ? [] : [`Apply the ${place} feedback to ${shortTitle(p)}`, 'Summarise the open comments'] });
  }
  // they go on the render as comments, each under its author's name, so the record of this video is in one place
  fresh.forEach((m) => actions.addNote({ projectId: p.id, versionId: v.id, t: m.t ?? 0, body: m.text, by: m.who }));
  s = getState();
  if (fresh.length) await step(c.run, 'edit', `Putting them on v${v.n} as comments`, `Put ${fresh.length} ${plural(fresh.length, 'comment')} on v${v.n}`, { ms: jitter(400, 650), detail: `From ${place}` });
  c.here = p;
  return nextVersion(c);
}

/** "Analyze our best-performing Meta ads and use those insights to develop three new creative concepts" */
async function adsInsight(c: Ctx) {
  const s = getState();
  const id: IntegrationId = /tiktok/.test(c.lower) ? 'tiktok' : 'meta';
  const i = integration(id);
  if (!isConnected(s, id)) {
    return answer(c, `I cannot see the ads yet: **${i.name}** is not connected. Connect it once for the organization and I can read what each ad spent, what it brought, and where people stopped watching.`, {
      link: { label: `Connect ${i.name}`, to: `/context?tab=sources&at=${id}` }, suggestions: ['How is the team doing this week?', 'What needs me today?'],
    });
  }
  const place = placeSaid(s, id, c.text) ?? i.account;
  const account = placeSaid(s, id, c.text) ?? placesOf(s, id)[0];
  if (c.talk && account) actions.talkConnect(c.talk.id, { kind: 'source', id: sourceId(id, account) });
  await step(c.run, 'search', `Reading ${place} on ${i.name}`, `Read 30 days of ${ADS.length} ads`, { ms: jitter(700, 1000), detail: 'Sample numbers' });
  await say(c.run, `Your ${num(ADS.length)} best ads of the last 30 days.`);
  show(c.run, { k: 'videos', items: ADS.filter((a) => sel.project(s, a.projectId)).map((a) => ({ projectId: a.projectId, lead: `Hook ${pct(a.hook)} · hold ${pct(a.hold)} · ${a.results} results`, text: a.why })) });
  await step(c.run, 'think', 'Looking for what they share', 'Found what they share', { ms: jitter(700, 1100) });
  const share = 'What they share: a face or a question in the first second, the number on screen before it is said, and captions that carry the story with the sound off.';
  if (!/\b(concepts?|ideas?|creatives?|new (ads?|videos?)|develop|briefs?)\b/.test(c.lower)) {
    return answer(c, share, { suggestions: ['Develop three new concepts from our best ads', 'How is the ad account doing?'] });
  }
  await answer(c, `${share}\n\nThree concepts built on that:\n\n- **The question first.** A teen asks the camera where their $20 went, in second one. The answer is the app, by second four.\n- **The receipt.** One real week of spending counts up on screen, each number before the narrator says it. It ends on what was saved.\n- **Sound off.** A parent and a teen text each other. The whole story is captions and the app, with no voice at all.\n\nSay which one and I will draft its brief.`, {
    suggestions: ['Draft a brief for the first one', 'How is the ad account doing?'],
  });
}

async function teamPerformance(c: Ctx) {
  const s = getState();
  const team = s.people.filter((x) => x.org === 'studio' && x.role === 'studio' && x.id !== 'claude' && x.id !== 'ava').slice(0, 5);
  await step(c.run, 'search', 'Counting what the team delivered', `Counted 7 days of work by ${num(team.length)} people`, { ms: jitter(700, 1000) });
  const ws = s.workspaceId;
  const delivered = figure('delivered', series('delivered', 7, ws));
  const before = figure('delivered', series('delivered', 7, ws, 7));
  const diff = delivered - before;
  const per = shareOut(delivered, team.map((x) => x.id), `${ws}:delivered`);
  const waiting = sel.projects(s).filter((p) => sel.status(s, p) === 'review');
  const open = sel.projects(s).reduce((n, p) => n + sel.openNotes(s, p.id).length, 0);
  await say(c.run, 'The team, last 7 days.');
  show(c.run, { k: 'figures', items: [
    { label: 'Videos delivered', value: String(delivered), note: diff === 0 ? 'the same as the week before' : `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than the week before` },
    { label: `${plural(open, 'Comment')} still open`, value: String(open) },
    { label: 'Waiting for a client', value: String(waiting.length) },
  ] });
  show(c.run, { k: 'people', unit: 'Videos delivered', items: [...team].sort((a, b) => per[b.id] - per[a.id]).map((x) => ({ personId: x.id, value: per[x.id] })) });
  await answer(c, `${waiting.length ? `Waiting for a client: ${list(waiting.slice(0, 3).map(projectLink))}.\n\n` : ''}Sample numbers: deliveries are not counted for real in this prototype.`, {
    suggestions: ['Add videos delivered per day to my Home', 'What needs me today?'],
  });
}

async function ideas(c: Ctx) {
  const s = getState();
  const product = c.refs.find((r) => r.kind === 'product') ?? sel.library(s, 'product').find((x) => c.lower.includes(x.name.toLowerCase())) ?? sel.library(s, 'product')[0];
  const host = sel.library(s, 'character')[0];
  if (product) await step(c.run, 'library', `Reading product: ${product.name}`, `Read product: ${product.name}`, { ms: jitter(450, 800) });
  const about = product ? product.name : 'the next video';
  await answer(c, `Three ways in for ${about}:\n\n- **Before and after.** The same week twice: once without it, once with it. One cut down the middle.\n- **One question, one answer.** A teen asks, a parent answers, fifteen seconds${host ? `. ${host.name.split(',')[0]} could carry it` : ''}.\n- **The number on screen.** One price, one saving, held for two seconds so nobody has to pause.\n\nSay which one and I will draft the brief. This stays a conversation until you want a workspace for it.`, {
    suggestions: [`Draft a brief for the first one${product ? `, for ${product.name}` : ''}`, 'How is the ad account doing?'],
  });
}

/** what a line asks to be made: the same reading startProject uses */
/** What the person said it is about, in their own words, when the line names no product from the Library:
    "a video about allowance" is about allowance, "an ad for the holidays" is for the holidays, and "start the
    spring campaign" names the thing itself. A kind of video alone ("an ad", "a 30-second explainer") names nothing. */
function subjectOf(text: string): { about?: string; said?: string; prep?: 'about' | 'for'; thing?: string } {
  const t = text.replace(/\s+/g, ' ').trim().replace(/[.?!]+$/, '').replace(/^(?:how|what) about\s+/i, '')
    .replace(/\b\d{1,3}\s*-?\s*(?:s|secs?|seconds?)\b/gi, ' ')
    .replace(/\b(?:vertical|landscape|square|portrait|wide|9:16|16:9|1:1|4:5)\b/gi, ' ')
    .replace(/\b(?:for|on|as)\s+(?:tiktok|instagram(?:\s+(?:reels|stories))?|facebook(?:\s+(?:reels|stories))?|youtube(?:\s+shorts)?|reels|shorts|linkedin|stories)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim().replace(/[\s,]+(?:please|thanks|thank you)$/i, '');
  const whole = (x: string) => x.replace(/\s+(?:by|before|due)\s+.*$/i, '').replace(/[,;:].*$/, '').trim().slice(0, 60).trim();
  const clean = (x: string) => whole(x).replace(/^(?:the|our|my|a|an|some|new)\s+/i, '');
  const other = /^(?:review|approval|me|us|now|today|tomorrow|(?:mon|tues|wednes|thurs|fri|satur|sun)day|instagram|tiktok|youtube|meta|facebook|reels|shorts|stories|it|this|that|them)\b/i;
  const a = /\b(about|around)\s+(.+)$/i.exec(t);
  const f = a ? null : /\b(?:ads?|advert|videos?|explainer|lesson|spot|reel|teaser|trailer|script|brief|concept|storyboard|projects?|campaign|something|content|clips?|shorts|promo|commercial|film|animation|tutorial)\s+(for|on)\s+(.+)$/i.exec(t);
  const about = clean(a?.[2] ?? f?.[2] ?? '');
  if (about.length > 2 && !other.test(about)) return { about, said: whole(a?.[2] ?? f?.[2] ?? ''), prep: f?.[1].toLowerCase() === 'for' ? 'for' : 'about' };
  const named = clean(/\b(?:start|kick off|launch|plan|make|build|create|produce|generate|design|film|record|animate|put together|come up with|draft|write|outline|storyboard|pitch|shoot|cut)\s+(.+)$/i.exec(t)?.[1] ?? '');
  const left = named.replace(/\b(?:ads?|videos?|explainers?|lessons?|spots?|reels?|teasers?|trailers?|scripts?|briefs?|concepts?|storyboards?|projects?|directions?|ugc|creator|content|clips?|shorts|promos?|commercials?|films?|adverts?|animations?|tutorials?|tiktok|instagram|facebook|youtube|linkedin|meta|reels|stories|new|another|first|short|quick|one|something|anything|it|this|that|them)\b/gi, ' ').replace(/\s+/g, ' ').trim();
  return left.length > 2 && !/^(?:for|about|on|with|to|in|at|from|of)\b/i.test(left) ? { thing: named } : {};
}

function specFrom(c: Ctx) {
  const s = getState();
  const L = c.lower;
  const product = c.refs.find((r) => r.kind === 'product') ?? sel.library(s, 'product').find((x) => L.includes(x.name.toLowerCase()));
  const secs = /(\d{1,3})\s*-?\s*(?:s|sec|secs|second|seconds)\b/.exec(L)?.[1];
  const kind: ProjectKind = /\b(ugc|creator)\b/.test(L) ? 'ugc' : /\b(explainer|lesson)\b/.test(L) ? 'explainer' : /\b(concept|key ?art|directions?)\b/.test(L) ? 'concept' : 'ad';
  const kindWord: Partial<Record<ProjectKind, string>> = { ugc: 'creator UGC', explainer: 'explainer', concept: 'concept', ad: 'ad', podcast: 'podcast' };
  const aspect: Aspect = /16:9|landscape|\bwide\b/.test(L) || (/\byoutube\b/.test(L) && !/\bshorts\b/.test(L)) ? '16:9' : /1:1|square/.test(L) ? '1:1' : /4:5/.test(L) ? '4:5' : '9:16';
  const shape: Record<Aspect, string> = { '9:16': 'vertical', '16:9': 'landscape', '1:1': 'square', '4:5': 'portrait', '4:3': 'classic', '3:4': 'tall', '21:9': 'cinema' };
  const length = secs ? `${secs}-second ` : '';
  // it is called an ad only when the person called it one
  const word = kind === 'ad' && !/\bads?\b|\badvert|\bspot\b/.test(L) ? /\b(teaser|trailer|reel|promo|commercial|animation|tutorial)\b/.exec(L)?.[1] ?? 'video' : kindWord[kind] ?? 'video';
  const what = `${length}${word}`;
  const sub = product ? {} : subjectOf(c.text);
  // where it is for, when the line says so ("something for TikTok")
  const where = /\btiktok\b/.test(L) ? 'TikTok' : /\bshorts\b/.test(L) ? 'YouTube Shorts' : /\byoutube\b/.test(L) ? 'YouTube'
    : /\b(?:instagram |facebook |for |on |as )reels\b/.test(L) ? 'Reels' : /\b(?:instagram |facebook |for |on |as )stories\b/.test(L) ? 'Stories'
    : /\binstagram\b/.test(L) ? 'Instagram' : /\bfacebook\b/.test(L) ? 'Facebook' : /\blinkedin\b/.test(L) ? 'LinkedIn' : '';
  // beside a folder, "these" are its files
  const from = !product && !sub.about && !sub.thing && c.place?.kind === 'library' && /\b(?:these|those|them|this folder|here)\b/.test(L) ? sel.libraryById(s, c.place.id) : undefined;
  const title = product ? `${product.name}: ${what}` : sub.about ? `${cap(sub.about)}: ${what}` : sub.thing ? cap(sub.thing) : from ? `${from.name}: ${what}` : where ? `${where} ${what}` : cap(what);
  const brand = brandSkill(s, s.workspaceId);
  const says = sub.thing && new RegExp(`\\b${word}s?\\b`, 'i').test(sub.thing);
  const lead = product ? `${cap(what)} for ${product.name}` : sub.about ? `${cap(what)} ${sub.prep} ${sub.said ?? sub.about}` : sub.thing ? (says ? `${cap(sub.thing)}${secs ? `, ${secs} seconds` : ''}` : `${cap(sub.thing)}: a first ${what}`) : from ? `${cap(what)} from ${from.name}` : cap(what);
  const brief = [`${lead}, ${shape[aspect]}${where ? ` for ${where}` : ''}.`, product ? firstSentences(product.description, 3) : '', brand ? `Follow ${brand.name}.` : ''].filter(Boolean).join(' ');
  return { product, brand, secs, kind, aspect, title, brief, detail: `${secs ? `${secs} s · ` : ''}${shape[aspect]} · ${word}` };
}

/** In a conversation, making something is an offer: AVA drafts the brief and the conversation can become the project. */
async function offerProject(c: Ctx) {
  const talk = c.talk;
  if (!talk) return startProject(c);
  const x = specFrom(c);
  if (x.product && !c.refs.includes(x.product)) await step(c.run, 'library', `Reading product: ${x.product.name}`, `Read product: ${x.product.name}`, { ms: jitter(450, 800) });
  if (x.brand) await step(c.run, 'library', `Reading skill: ${x.brand.name}`, `Read skill: ${x.brand.name}`, { ms: jitter(450, 800) });
  await step(c.run, 'think', 'Drafting the brief', 'Drafted the brief', { detail: x.detail });
  ensureAlive(c.run);
  actions.setTalkDraft(talk.id, { title: x.title, kind: x.kind, aspect: x.aspect, brief: x.brief });
  await answer(c, `A first brief for **${x.title}**:\n\n> ${x.brief}\n\nThis is ready for a workspace. Make it a project and this conversation comes along, with the brief on its page.`, {
    link: { label: 'Make it a project', to: `${routes.talk(talk.id)}?make=project` },
  });
}

const escHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A conversation becomes a project: its page is written from what was said (the brief AVA drafted, if there is
    one, then the person's own lines), and the same conversation goes on in the project's chat. Returns the project. */
export function promoteTalk(id: string): string | null {
  const s = getState();
  const t = sel.talk(s, id);
  if (!t) return null;
  if (t.projectId && sel.project(s, t.projectId)) return t.projectId;
  avaStop(id);
  const said = (s.ava[id] ?? []).filter((m) => m.role === 'user').map((m) => m.text.replace(REF_RE, '$2').replace(/\s+/g, ' ').trim())
    .filter((x, i, a) => x.length > 12 && !/^(undo|yes|ok|okay|make it a project)\b/i.test(x) && a.indexOf(x) === i);
  const d = t.draft;
  const blocks: Omit<DocBlock, 'id'>[] = [];
  const lead = d?.brief ?? said[0] ?? '';
  if (lead) blocks.push({ type: 'p', html: escHtml(lead) });
  const rest = (d ? said : said.slice(1)).slice(0, 6);
  if (rest.length) blocks.push({ type: 'h', html: 'From the conversation' }, ...rest.map((x) => ({ type: 'li' as const, html: escHtml(x) })));
  blocks.push(
    { type: 'h', html: 'To do' },
    { type: 'task', html: 'Agree on the brief', by: s.viewer.personId },
    { type: 'task', html: 'Find the look on the Canvas', by: s.viewer.personId, target: { view: 'canvas' } },
    { type: 'task', html: 'Make the first cut in the Editor', by: s.viewer.personId, target: { view: 'editor' } },
  );
  const pid = actions.talkToProject(id, { title: d?.title, kind: d?.kind, aspect: d?.aspect, blocks, brief: lead });
  if (pid) actions.avaPush(pid, { role: 'ava', text: `This conversation is now a project. ${d ? 'The brief I drafted is' : 'What you asked for is'} on its page, and the Canvas and the Editor are ready when you are.`, link: { label: 'Open the Doc', to: routes.doc(pid) } });
  return pid;
}

/** the one line that starts ads from where the person is, or nothing when ads cannot be started from there */
export const adLine = (s: State, place?: Place): string | null => adStarter(s, place);

/** what a conversation offers before anything is said, by where it is asked */
export function freeStarters(s: State, place?: Place): string[] {
  // a folder of videos can run as ads, and one that does is asked about first
  const ad = adStarter(s, place);
  if (place?.kind === 'library') {
    const lib = sel.libraryById(s, place.id);
    const waiting = lib ? planOrganize(s, lib.id)?.count ?? 0 : 0;
    return [...(ad ? [ad] : []), waiting ? 'Organize everything in this folder' : 'Is this folder in order?', isConnected(s, 'meta') ? 'How is the ad account doing this week?' : 'How is the team doing this week?', 'What needs me today?'];
  }
  if (place?.kind === 'board') {
    const other = teamOf(s.people).find((x) => x.id !== s.viewer.personId);
    return ['Where does this board stand?', 'Who has what on this board?', `Create a task for ${other?.short ?? 'me'} to cut a 15-second teaser by Friday`];
  }
  return [...(ad ? [ad] : []), ...(isConnected(s, 'meta') ? ['How is the ad account doing this week?'] : []), 'How is the team doing this week?', 'What needs me today?', 'Organize what I just uploaded'];
}

/* ====================================================================================================
   starters: what the empty dock offers, by context
   ==================================================================================================== */

export function starters(s: State, thread: string): string[] {
  const client = s.viewer.role !== 'studio';
  const pid = projectOfThread(thread);
  const p = pid ? sel.project(s, pid) : undefined;
  if (p) {
    // what is offered is about the video on screen, as the answers are
    const tl = onScreen(s, p.id) ?? sel.mainTimeline(s, p.id)?.id;
    const video = sel.timeline(s, tl);
    const v = sel.visibleVersions(s, p.id, tl).at(-1);
    const open = sel.openNotes(s, p.id, tl);
    const dirs = sel.directions(s, p.id);
    if (client) {
      if (!v) return dirs.length ? ['Summarise the directions', 'What happens when I choose one?', 'What needs me today?'] : ['What needs me today?'];
      return ['Summarise the open comments', v.n > 1 ? `What changed since v${v.n - 1}?` : 'What needs me today?', 'What happens when I approve?', 'Draft a comment for the studio'];
    }
    if (!v) return dirs.length ? ['Summarise the directions', 'Generate 4 images for this concept', 'Which direction do people like most?', 'What needs me today?'] : ['Generate 4 images for this concept', 'Generate 4 b-roll shots', 'Find a voice for a calm explainer', 'What needs me today?'];
    if (open.length) {
      const fromClient = open.find((n) => sel.isClientAuthor(s, n.authorId));
      return ['Summarise the open comments', 'Make the next version from the comments', 'Generate 4 b-roll shots', v.n > 1 ? `What changed since v${v.n - 1}?` : fromClient ? `Draft a reply to ${sel.person(s, fromClient.authorId).short}` : 'What needs me today?'];
    }
    const sendable = (video ? video.reviewVersionId : p.reviewVersionId) !== v.id && (video?.approvedVersionId ?? p.approvedVersionId) !== v.id;
    return ['Generate 4 b-roll shots', 'Generate 4 images', v.n > 1 ? `What changed since v${v.n - 1}?` : 'What needs me today?', sendable ? `Send v${v.n} for review` : 'Find a voice for a calm explainer'];
  }
  if (!client && (isTalk(thread) || thread === 'home')) return freeStarters(s, placeNow(s) ?? sel.talk(s, thread)?.place);
  if (client) {
    const recent = sel.projects(s).find((x) => sel.visibleVersions(s, x.id).length > 1) ?? sel.projects(s).find((x) => sel.visibleVersions(s, x.id).length);
    return ['What needs me today?', 'Which directions are waiting on me?', ...(recent ? [`What changed in ${shortTitle(recent)}?`, `Summarise the comments on ${shortTitle(recent)}`] : [])];
  }
  const product = sel.library(s, 'product')[0];
  return ['What needs me today?', product ? `Start a 15-second ad for ${product.name}` : 'Start a 15-second ad', 'Find a voice for a calm explainer', 'Which projects are waiting for review?'];
}
