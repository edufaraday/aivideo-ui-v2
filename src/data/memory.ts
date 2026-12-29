/* Memory, the way a person meets it.

   knowledge.ts holds every line AVA keeps, thousands of them. Nobody should have to face that. This file reads the
   same lines as six areas and, for each one, picks the single statement that stands for it at a level: the level's
   own words first, then what the levels around it give. That handful is what Memory opens on. Everything else is
   behind a statement (the rest of its area, then where one line came from), or one question to AVA away.

   It also changes a line the way every surface does it (the page, an answer of AVA's): rewrite, forget, hold for
   another level. Each hands back the way to undo it. */
import { actions, getState, sel } from './store';
import { factsAt, tokensRead, type Fact, type Topic } from './knowledge';
import type { State } from './types';
import { chain, levelKey, levelName, sameLevel, sentences, type Level } from '@/screens/context/model';

export type AreaId = 'brand' | 'editing' | 'client' | 'legal' | 'results' | 'team';
export interface Area { id: AreaId; name: string; topics: Topic[] }
export const AREAS: Area[] = [
  { id: 'brand', name: 'Brand', topics: ['Brand and voice'] },
  { id: 'editing', name: 'Editing', topics: ['Pacing', 'Captions and text', 'Formats'] },
  { id: 'client', name: 'Client', topics: ['Client preferences'] },
  { id: 'legal', name: 'Legal', topics: ['Legal'] },
  { id: 'results', name: 'Results', topics: ['Performance'] },
  { id: 'team', name: 'Team', topics: ['People', 'Other'] },
];
export const area = (id: AreaId) => AREAS.find((a) => a.id === id)!;
export const areaOf = (f: Pick<Fact, 'topic'>): AreaId => AREAS.find((a) => a.topics.includes(f.topic))?.id ?? 'team';

const WEEK = 7 * 86_400_000;
const fresh = (f: Fact, now = Date.now()) => !!f.at && now - Date.parse(f.at) < WEEK;

/** How near a line is to the level being read. At a project or a folder: its own words, then the folder's, then
    the organization's. At the organization: what holds for everything, then a folder's, then one project's. */
function nearness(s: State, here: Level, f: Fact): number {
  if (here.kind === 'org') return f.level.kind === 'org' ? 3 : f.level.kind === 'folder' ? 2 : 1;
  const way = chain(s, here);
  const i = way.findIndex((l) => sameLevel(l, f.level));
  return i < 0 ? 0 : i + 1;
}
/** the order of an area's lines: written or confirmed by a person first, nearest level first, then by weight */
export function ranked(s: State, here: Level, facts: Fact[]): Fact[] {
  const score = (f: Fact) => (f.real ? 1000 : 0) + nearness(s, here, f) * 100 + (f.real && fresh(f) ? 60 : 0) + f.weight;
  return [...facts].sort((a, b) => score(b) - score(a));
}

/** how many lines an area shows when it opens */
export const TOP = 6;
/** a line without its numbers and without the name it starts on: two lines of one shape say the same thing */
export const shape = (t: string) => t.toLowerCase().replace(/\d+/g, '#').replace(/^[a-zà-ÿ’']+ (?=(?:prefers|dislikes|likes|wants|asked|reads|confirmed|owns|signs|answers|is the one|found|shot)\b)/, '');
/** the first `n` of a ranked list, one per shape, the area's own statement first */
export function distinct(items: Fact[], n: number, first?: Fact): Fact[] {
  const seen = new Set<string>();
  const out: Fact[] = [];
  for (const f of first ? [first, ...items] : items) {
    const k = shape(f.text);
    if (seen.has(k) || out.includes(f)) continue;
    seen.add(k); out.push(f);
    if (out.length >= n) break;
  }
  return out;
}

export interface AreaRow {
  area: Area;
  /** the statement that stands for the area here */
  lead?: Fact;
  /** every line of the area, in the order they are shown */
  items: Fact[];
  /** the few that stand open first: the strongest, no two saying the same thing with another name or number */
  top: Fact[];
  /** learned in the last seven days */
  week: number;
}
export interface Essence {
  /** what this level is, in its own first sentence */
  head?: Fact;
  rows: AreaRow[];
  total: number;
  tokens: number;
  week: number;
}

/** What Memory opens on at a level: one sentence for what it is, and one statement for each area it knows. */
export function essence(s: State, here: Level, all: Fact[] = factsAt(s, here)): Essence {
  const own = levelKey(s, here);
  const isHead = (f: Fact) => !!f.real && f.real.inst === 0 && !f.real.entryId;
  const head = all.find((f) => f.key === own && isHead(f));
  // the first sentence of a level says what that level is: it is the page's opening there, not a thing known
  const rest = all.filter((f) => !isHead(f));
  const rows = AREAS.map((a): AreaRow => {
    const items = ranked(s, here, rest.filter((f) => a.topics.includes(f.topic)));
    // "Other" lines sit in the last area but never speak for it
    const lead = items.find((f) => f.topic !== 'Other') ?? undefined;
    return { area: a, lead, items, top: distinct(items, TOP, lead), week: items.filter((f) => fresh(f)).length };
  }).filter((r) => r.lead);
  return { head, rows, total: all.length, tokens: tokensRead(all), week: all.filter((f) => fresh(f)).length };
}

/** 1,234,000 as "1.2M", 48,200 as "48K" */
export const short = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : n >= 10_000 ? `${Math.round(n / 1000)}K` : n.toLocaleString('en-US'));

/* ---------- changing a line: the same three moves wherever the line is shown ---------- */

const flag = (what: string, on: boolean) => actions.toggleContextOff(sel.orgKey(getState()), what, on);

/** take a line out; the way back is handed over */
export function forget(f: Fact): (() => void) | null {
  const s = getState();
  if (f.real?.entryId) { const d = actions.removeContext(f.real.key, f.real.entryId); return d ? () => actions.restoreContext(f.real!.key, d) : null; }
  if (f.real) {
    const before = s.context?.[f.real.key]?.instructions ?? '';
    const parts = sentences(before);
    parts.splice(f.real.inst ?? 0, 1);
    actions.setContextInstructions(f.real.key, parts.join(' '));
    return () => actions.setContextInstructions(f.real!.key, before);
  }
  flag(`k:${f.id}`, true);
  actions.noteContext({ kind: 'removed', key: f.key, text: f.text, entryId: f.id });
  return () => { flag(`k:${f.id}`, false); actions.unnoteContext('removed', f.id); };
}

/** say a line another way. A line AVA gathered becomes one a person wrote: from then on it stands as written, and
    the record keeps what it said. Returns the id the line has afterwards (it changes when a gathered line is rewritten). */
export function rewrite(f: Fact, value: string): string | null {
  const s = getState();
  const text = value.trim().replace(/\s+/g, ' ');
  if (!text || text === f.text) return null;
  if (f.real?.entryId) { actions.editContext(f.real.key, f.real.entryId, text); return f.id; }
  if (f.real) {
    const parts = sentences(s.context?.[f.real.key]?.instructions ?? '');
    parts[f.real.inst ?? 0] = text;
    actions.setContextInstructions(f.real.key, parts.join(' '));
    return f.id;
  }
  const id = actions.addContext(f.key, { text, source: 'you', quiet: true });
  if (!id) return null;
  flag(`k:${f.id}`, true);
  actions.noteContext({ kind: 'changed', key: f.key, text, before: f.text, entryId: id, from: f.id });
  return `${f.key}:${id}`;
}

/** hold a line for another level (this project, its folder, everything); the way back is handed over */
export function holdFor(f: Fact, to: Level): { id: string; undo: () => void } | null {
  const s = getState();
  if (sameLevel(f.level, to)) return null;
  const toKey = levelKey(s, to);
  const id = actions.addContext(toKey, { text: f.text, source: 'you', ...(f.level.kind === 'project' ? { projectId: f.level.id } : {}) });
  if (!id) return null;
  const back = forget(f);
  return { id: `${toKey}:${id}`, undo: () => { actions.removeContext(toKey, id); back?.(); } };
}

/** where a level's lines can be held: the level and everything around it, widest last */
export const reach = (s: State, here: Level): Level[] => [...chain(s, here)].reverse();
export const levelWord = (s: State, l: Level) => levelName(s, l);
/** how far a line reaches, in a word: the organization's lines hold for everything */
export const reachWord = (s: State, l: Level) => (l.kind === 'org' ? 'Everything' : levelName(s, l));

/* ---------- narrowing: the same few questions the page's list and AVA's answers put to what is known ---------- */
/** a rule: a line a person wrote or confirmed, as against one AVA picked up */
export const isRule = (f: Pick<Fact, 'origin' | 'real'>) => f.origin === 'rules' || !!f.real;
export interface Narrow { area?: AreaId; q?: string; from?: string; who?: string; days?: number; doc?: string; written?: boolean }
const FEEDBACK = ['comments', 'slack', 'discord', 'whatsapp'];
/** `from` is one origin, or "feedback" (comments and the channels people write in) or "campaigns" (the ad accounts and
    every result); `who` is one person, or "client" (the client's own people and what is known of their taste). */
export function narrow(s: State, facts: Fact[], n: Narrow): Fact[] {
  const since = n.days ? Date.now() - n.days * 86_400_000 : 0;
  const words = (n.q ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const clients = n.who === 'client' ? new Set(s.people.filter((p) => p.org === s.workspaceId).map((p) => p.id)) : null;
  return facts.filter((f) =>
    (!n.area || areaOf(f) === n.area)
    && (!n.written || isRule(f))
    && (!n.from || (n.from === 'feedback' ? FEEDBACK.includes(f.origin) : n.from === 'campaigns' ? f.topic === 'Performance' : f.origin === n.from))
    && (!n.who || (clients ? (!!f.src.who && clients.has(f.src.who)) || f.topic === 'Client preferences' : f.src.who === n.who))
    && (!n.doc || f.src.doc === n.doc)
    && (!since || (!!f.at && Date.parse(f.at) >= since))
    && (!words.length || words.every((w) => f.hay.includes(w))));
}
/** a narrowing as the address of Memory's list at a level */
export function narrowTo(levelId: string | undefined, n: Narrow): string {
  const q = new URLSearchParams();
  if (levelId) q.set('in', levelId);
  q.set('view', 'list');
  Object.entries(n).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== false) q.set(k, String(v)); });
  return `/memory?${q.toString()}`;
}
/** the level a key stands for */
export const levelOfKey = (s: State, key: string): Level => (sel.folder(s, key) ? { kind: 'folder', id: key } : sel.project(s, key) ? { kind: 'project', id: key } : { kind: 'org' });

/* ---------- the dial: everything known at a level, drawn as one ring ----------
   Six arcs, one for each area, clockwise from the top. Along an arc time runs clockwise: each mark is a stretch of
   days, and its length is how much was learned then. So the ring shows at a glance where AVA knows most, and its
   growing edge (what is new) is where each arc ends. A mark keeps the lines behind it: the pointer over it reads the
   strongest one, an answer of AVA's lights the marks it drew on, a source lights the marks it fed. */
export const SLOTS = 40;
export interface DialTick {
  n: number;
  /** of those, how many are this level's own (the rest come from the levels around it) */
  own: number;
  fresh: boolean;
  /** the line that speaks for the mark */
  lead?: Fact;
  ids: string[];
  from: Set<string>;
  /** the days it stands for */
  t0: number; t1: number;
}
export interface DialArc { area: Area; ticks: DialTick[]; n: number; week: number; lead?: Fact }
export interface Dial { arcs: DialArc[]; max: number; total: number; week: number; head?: Fact }

export function dial(s: State, here: Level, all: Fact[] = factsAt(s, here)): Dial {
  const now = Date.now();
  const DAY = 86_400_000;
  const own = levelKey(s, here);
  const isHead = (f: Fact) => !!f.real && f.real.inst === 0 && !f.real.entryId;
  const head = all.find((f) => f.key === own && isHead(f));
  const rest = all.filter((f) => !isHead(f));
  let oldest = now - 60 * DAY;
  rest.forEach((f) => { const t = Date.parse(f.at); if (Number.isFinite(t) && t < oldest) oldest = t; });
  const span = Math.min(now - oldest, 365 * DAY);
  const score = (f: Fact) => (f.real ? 1000 : 0) + (f.key === own ? 100 : 0) + f.weight;
  let max = 1;
  const arcs = AREAS.map((a): DialArc => {
    const items = rest.filter((f) => a.topics.includes(f.topic));
    const ticks: DialTick[] = Array.from({ length: SLOTS }, (_, i) => ({ n: 0, own: 0, fresh: false, ids: [], from: new Set<string>(), t0: now - span + (i * span) / SLOTS, t1: now - span + ((i + 1) * span) / SLOTS }));
    items.forEach((f) => {
      const t = Date.parse(f.at);
      const age = Number.isFinite(t) ? Math.max(0, now - t) : span;
      const k = ticks[Math.max(0, Math.min(SLOTS - 1, Math.floor((1 - age / span) * SLOTS)))];
      k.n++;
      if (here.kind === 'org' || f.key === own) k.own++;
      if (fresh(f, now)) k.fresh = true;
      k.ids.push(f.id);
      k.from.add(f.origin);
      if (isRule(f)) k.from.add('written');
      if (f.topic !== 'Other' && (!k.lead || score(f) > score(k.lead))) k.lead = f;
    });
    ticks.forEach((k) => { if (k.n > max) max = k.n; });
    const order = ranked(s, here, items);
    return { area: a, ticks, n: items.length, week: items.filter((f) => fresh(f, now)).length, lead: order.find((f) => f.topic !== 'Other') };
  });
  return { arcs, max, total: all.length, week: all.filter((f) => fresh(f, now)).length, head };
}

/* ---------- what feeds a level, by the names people look for ---------- */
const REF_KINDS = ['character', 'style', 'voice', 'product', 'brand'];
/** References: the Library's reusable resources AVA draws on here. Everything the team keeps, at the organization;
    what the projects use, in a folder or a project. */
export function referencesAt(s: State, here: Level): State['library'] {
  const shared = (id?: string) => !id || !sel.libraryById(s, id)?.ownerId;
  const items = s.library.filter((i) => i.workspaceId === s.workspaceId && REF_KINDS.includes(i.kind) && shared(i.libraryId));
  if (here.kind === 'org') return items;
  const ids = new Set(here.kind === 'project' ? [here.id] : s.projects.filter((p) => p.folderId === here.id).map((p) => p.id));
  return items.filter((i) => i.usedIn.some((id) => ids.has(id)));
}
/** the three ways AVA learns from the work itself */
export const WORK = ['comments', 'talks', 'renders'];
