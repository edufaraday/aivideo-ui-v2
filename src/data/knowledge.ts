/* Everything AVA knows, as single lines.

   A line is one sentence with a topic, a place it came from and the level it holds for (the organization, a
   folder, a project). The lines people wrote and the ones kept in the store come first and stay fully editable.
   Around them this file derives, from the seed, the amount a real organization gathers over a year: thousands of
   lines out of comments, renders, conversations, documents and the channels it has connected. The set is made
   once and is the same every time, so a number on a door is the number inside. */
import { sel } from './store';
import { INTEGRATIONS, isConnected } from './integrations';
import type { IntegrationId, State } from './types';
import { chain, ctxAt, levelKey, levelName, linesOf, type Level } from '@/screens/context/model';

export const TOPICS = ['Brand and voice', 'Pacing', 'Captions and text', 'Legal', 'Formats', 'Client preferences', 'People', 'Performance', 'Other'] as const;
export type Topic = (typeof TOPICS)[number];
export type FactOrigin = 'rules' | 'comments' | 'renders' | 'talks' | 'docs' | IntegrationId;
export const isIntegration = (o: FactOrigin): o is IntegrationId => INTEGRATIONS.some((i) => i.id === o);

export interface FactSource {
  who?: string;
  quote?: string;
  versionId?: string;
  noteId?: string;
  t?: number;
  chatKey?: string;
  doc?: string;
  channel?: string;
}
export interface Fact {
  id: string;
  text: string;
  topic: Topic;
  origin: FactOrigin;
  /** the level it holds for */
  level: Level;
  key: string;
  at: string;
  weight: number;
  src: FactSource;
  /** kept in the store: edited and removed there */
  real?: { key: string; entryId?: string; inst?: number };
  review?: 'old' | 'newer';
  /** what a search reads */
  hay: string;
}

/* ---------- topics by their words ---------- */
const WORDS: [Topic, RegExp][] = [
  ['Legal', /legal|claim|tax\b|never show|disclaim|licen|rights|approved wording|percentage/i],
  ['Captions and text', /caption|headline|typeface|subtitle|font|capitals|on screen|lower third|title card/i],
  ['Formats', /1080|9:16|16:9|1:1|4:5|aspect|export|resolution|fps|safe zone|\bformat/i],
  ['Pacing', /second|intro|hook|\bpac(e|ing)\b|\bcut\b|runs \d|land at|beat|faster|slower|one idea/i],
  ['Brand and voice', /brand|logo|palette|colou?r|voice|tone|narrator|music|pink|blue|yellow/i],
  ['Client preferences', /wants|prefers|client|asked for|likes|dislikes|buyers|parents/i],
  ['Performance', /\bads?\b|spend|views|retention|click|convert|watch time|results/i],
  ['People', /review|approv|team|watched|signs off|owner|deadline/i],
];
export const topicOf = (text: string): Topic => WORDS.find(([, re]) => re.test(text))?.[0] ?? 'Other';

/* ---------- a steady source of variety ---------- */
const hash = (str: string) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
interface X { title: string; who: string; n: (a: number, b: number) => number; pick: <T>(xs: T[]) => T }
const COLORS = ['blue', 'yellow', 'lavender', 'off-white', 'deep green'];
const SHOTS = ['the kitchen take', 'the phone close-up', 'the walking shot', 'the desk scene', 'the product close-up', 'the opening question', 'the end card'];
const LINES: Record<Topic, ((x: X) => string)[]> = {
  'Brand and voice': [
    (x) => `${x.who} asked for a warmer read in ${x.title}: slower and less like an ad.`,
    (x) => `Music sits ${x.n(6, 14)} dB under the voice in ${x.title}.`,
    (x) => `The ${x.pick(COLORS)} background reads calmer than white in ${x.title}.`,
    (x) => `The logo appears once in ${x.title}, in the last ${x.n(2, 4)} seconds.`,
    (x) => `${x.title} keeps the narrator at normal speed, no pitch change.`,
    (x) => `${x.who} prefers the ${x.pick(COLORS)} accent over pink for ${x.title}.`,
    (x) => `Music under ${x.title} has no vocals.`,
  ],
  Pacing: [
    (x) => `The hook of ${x.title} lands by second ${x.n(1, 3)}.`,
    (x) => `${x.who} found ${x.pick(SHOTS)} too long: trimmed by ${x.n(2, 4)} seconds.`,
    (x) => `${x.title} should run ${x.n(15, 90)} seconds, give or take two.`,
    (x) => `Hold ${x.pick(SHOTS)} for at least ${x.n(2, 4)} seconds in ${x.title}.`,
    (x) => `No cut faster than ${x.n(8, 16)} frames in ${x.title}.`,
    (x) => `${x.title} opens on ${x.pick(SHOTS)}, not on the logo.`,
    (x) => `The product shows by second ${x.n(4, 9)} in ${x.title}.`,
  ],
  'Captions and text': [
    (x) => `Captions in ${x.title} break at ${x.n(28, 36)} characters a line.`,
    (x) => `${x.who} wants numbers in ${x.title} set larger than the words around them.`,
    (x) => `Captions stay above the lower third in ${x.title}.`,
    (x) => `One sentence on screen at a time in ${x.title}.`,
    (x) => `The headline of ${x.title} is sentence case, never capitals.`,
    (x) => `Every figure in ${x.title} stays on screen for ${x.n(2, 3)} seconds.`,
  ],
  Legal: [
    (x) => `A price in ${x.title} always carries "plus tax" under it.`,
    (x) => `${x.who} confirmed the claim in ${x.title} with legal on the ${x.n(2, 27)}th.`,
    (x) => `No real card numbers or balances appear in ${x.title}.`,
    (x) => `The saving in ${x.title} is said in dollars, never as a percentage alone.`,
    (x) => `${x.title} needs the disclaimer for ${x.n(3, 5)} seconds at the end.`,
    (x) => `Music for ${x.title} is licensed for paid social through next year.`,
  ],
  Formats: [
    (x) => `${x.title} delivers in 9:16 first, then ${x.pick(['1:1', '4:5', '16:9'])}.`,
    (x) => `Renders of ${x.title} are 1080 by 1920 at ${x.pick(['24', '25', '30'])} fps.`,
    (x) => `${x.title} needs a ${x.n(6, 15)} second cutdown for stories.`,
    (x) => `Keep the bottom ${x.n(14, 22)}% of the frame clear in ${x.title}.`,
    (x) => `${x.who} asked for a version of ${x.title} without captions burned in.`,
    (x) => `The end card of ${x.title} holds for ${x.n(2, 4)} seconds.`,
  ],
  'Client preferences': [
    (x) => `${x.who} likes ${x.pick(SHOTS)} best in ${x.title}.`,
    (x) => `${x.who} wants the app on screen sooner in ${x.title}.`,
    (x) => `${x.who} reads ${x.title} on a phone: check every render at that size.`,
    (x) => `${x.who} dislikes quick zooms: use cuts in ${x.title}.`,
    (x) => `${x.who} asked to see two options for the opening of ${x.title}.`,
    (x) => `${x.who} prefers real hands over illustrations in ${x.title}.`,
  ],
  People: [
    (x) => `${x.who} signs off ${x.title} before it goes to review.`,
    (x) => `${x.who} owns the script of ${x.title}.`,
    (x) => `Reviews of ${x.title} happen on ${x.pick(['Mondays', 'Tuesdays', 'Thursdays'])}.`,
    (x) => `${x.who} answers comments on ${x.title} within a day.`,
    (x) => `${x.who} is the one to ask about footage for ${x.title}.`,
  ],
  Performance: [
    (x) => `${x.title} got ${x.n(2, 6)}% more clicks with the app on screen in the first ${x.n(2, 4)} seconds.`,
    (x) => `The version of ${x.title} that opens on ${x.pick(SHOTS)} held viewers ${x.n(8, 31)}% longer.`,
    (x) => `Most viewers leave ${x.title} around second ${x.n(9, 26)}.`,
    (x) => `${x.title} with captions on was watched to the end ${x.n(11, 38)}% more often.`,
    (x) => `The ${x.n(6, 15)} second cut of ${x.title} did better than the long one.`,
  ],
  Other: [
    (x) => `Footage for ${x.title} lives in its own folder in Storage.`,
    (x) => `${x.who} shot extra takes for ${x.title}: use the second one.`,
    (x) => `The voice for ${x.title} was recorded on the ${x.n(2, 27)}th.`,
    (x) => `${x.title} reuses the end card of the last video.`,
  ],
};
const SAID = ['Can we make sure that ', 'For next time: ', 'Agreed in review: ', 'Please keep this: ', 'Decision: ', 'Noting it here: '];
const DOCS = ['Brief.pdf', 'Script v2.docx', 'Shot list.pdf', 'Client notes.pdf', 'Brand book 2026.pdf', 'Lesson format.pdf'];
const lower = (t: string) => (/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
const DAY = 86_400_000;

let cache: { key: string; facts: Fact[] } | null = null;
/** every derived line of the workspace, made once */
function derived(s: State): Fact[] {
  const projects = s.projects.filter((p) => p.workspaceId === s.workspaceId);
  const folders = (s.folders ?? []).filter((f) => f.workspaceId === s.workspaceId);
  const key = `${s.workspaceId}|${projects.map((p) => p.id).join(',')}|${folders.map((f) => f.id).join(',')}`;
  if (cache?.key === key) return cache.facts;
  // the studio's team and this organization's own people: nobody from another client's side
  const people = s.people.filter((x) => x.id !== 'claude' && x.id !== 'ava' && (x.org === 'studio' || x.org === s.workspaceId));
  const now = Date.now();
  const out: Fact[] = [];
  const seen = new Set<string>();
  /* each call for a level is its own batch: its own run of the dice and its own ids (the first keeps the level's) */
  const batches = new Map<string, number>();
  const make = (level: Level, title: string, n: number, mix: FactOrigin[], real: { notes: { id: string; versionId: string; t: number; authorId: string }[]; versions: string[]; chat?: string }) => {
    const k = levelKey(s, level);
    const b = batches.get(k) ?? 0;
    batches.set(k, b + 1);
    const r = rng(hash(b ? `${k}|${b}` : k));
    const where = levelName(s, level);
    for (let i = 0; i < n; i++) {
      const topic = TOPICS[Math.floor(r() * r() * TOPICS.length)];
      const person = people[Math.floor(r() * people.length)];
      const x: X = { title, who: person?.short ?? 'The team', n: (a, b) => a + Math.floor(r() * (b - a + 1)), pick: (xs) => xs[Math.floor(r() * xs.length)] };
      const said = LINES[topic][Math.floor(r() * LINES[topic].length)](x);
      const text = said.charAt(0).toUpperCase() + said.slice(1);
      const origin = mix[Math.floor(r() * mix.length)];
      const age = Math.floor(r() * r() * 420);
      const roll = r();
      if (seen.has(`${k}|${text}`)) continue;
      seen.add(`${k}|${text}`);
      // a line that opens with a person's name keeps its capital inside the quote
      const src: FactSource = { who: person?.id, quote: `${SAID[Math.floor(r() * SAID.length)]}${person?.short && text.startsWith(person.short) ? text : lower(text)}` };
      if (origin === 'comments') { const nt = real.notes[i % Math.max(1, real.notes.length)]; if (nt) { src.noteId = nt.id; src.versionId = nt.versionId || real.versions[0]; src.t = nt.t; } else src.versionId = real.versions[i % Math.max(1, real.versions.length)]; }
      else if (origin === 'renders') src.versionId = real.versions[i % Math.max(1, real.versions.length)];
      else if (origin === 'talks') src.chatKey = real.chat;
      else if (origin === 'docs') src.doc = DOCS[Math.floor(r() * DOCS.length)];
      else { const ch = INTEGRATIONS.find((g) => g.id === origin)?.channels; src.channel = ch ? ch[Math.floor(r() * ch.length)] : undefined; }
      const at = new Date(now - age * DAY - Math.floor(r() * DAY)).toISOString();
      out.push({
        id: `k_${hash(b ? `${k}|${b}|${i}` : `${k}|${i}`).toString(36)}`, text, topic, origin, level, key: k, at, src,
        weight: r() * 10 - age / 60,
        review: age > 180 && roll < 0.34 ? 'old' : roll > 0.988 ? 'newer' : undefined,
        hay: `${text} ${person?.name ?? ''} ${where} ${src.channel ?? ''} ${src.doc ?? ''}`.toLowerCase(),
      });
    }
  };
  const base: FactOrigin[] = ['comments', 'comments', 'comments', 'renders', 'talks', 'talks', 'docs'];
  // A fixed amount per project: what AVA knows about one project must not move when another is made.
  const per = 380;
  projects.forEach((p) => {
    const h = hash(p.id);
    const notes = s.notes.filter((n) => n.projectId === p.id).map((n) => ({ id: n.id, versionId: n.versionId, t: n.t, authorId: n.authorId }));
    const versions = s.versions.filter((v) => v.projectId === p.id).map((v) => v.id);
    const real = { notes, versions, chat: s.ava?.[p.id]?.length ? p.id : undefined };
    // A project nobody has worked on yet has taught AVA nothing of its own: it only inherits.
    if (!notes.length && !versions.length) return;
    const level: Level = { kind: 'project', id: p.id };
    make(level, p.title, per - 30 + (h % 60), base, real);
    make(level, p.title, 14 + (h % 12), ['slack'], real);
    make(level, p.title, 10 + (h % 9), ['discord'], real);
    make(level, p.title, 6 + (h % 6), ['meta'], real);
  });
  const none = { notes: [], versions: [] };
  folders.forEach((f) => {
    const level: Level = { kind: 'folder', id: f.id };
    make(level, `every video in ${f.name}`, 34 + (hash(f.id) % 20), ['docs', 'talks', 'comments'], none);
    make(level, `every video in ${f.name}`, 9, ['slack'], none);
    make(level, `every video in ${f.name}`, 7, ['discord'], none);
  });
  const org: Level = { kind: 'org' };
  make(org, 'every video', 96, ['docs', 'docs', 'talks'], none);
  make(org, 'every video', 64, ['slack'], none);
  make(org, 'every video', 52, ['discord'], none);
  make(org, 'every video', 30, ['meta'], none);
  cache = { key, facts: out };
  return out;
}

/** About how much was read to keep a set of lines, in tokens: a page of a document, a conversation, a render's words
    and a channel's messages are many times longer than the one line kept from them. */
export function tokensRead(facts: Fact[]): number {
  const per = (o: FactOrigin) => (o === 'docs' ? 2400 : o === 'talks' ? 1100 : o === 'renders' ? 700 : o === 'comments' ? 180 : o === 'rules' ? 24 : 900);
  return facts.reduce((n, f) => n + per(f.origin), 0);
}

const REAL: Record<string, FactOrigin> = { rules: 'rules', feedback: 'comments', talks: 'talks', files: 'docs', integrations: 'meta' };
/** the lines the store keeps at one level, as facts */
function kept(s: State, l: Level): Fact[] {
  const k = levelKey(s, l);
  const where = levelName(s, l);
  const files = ctxAt(s, l).files ?? [];
  return linesOf(s, l).map((x, i): Fact => {
    const e = x.entry;
    const note = e?.noteId ? s.notes.find((n) => n.id === e.noteId) : undefined;
    const src: FactSource = { who: e?.by, versionId: e?.versionId, noteId: e?.noteId, t: note?.t, quote: note?.body, chatKey: e?.chatKey, doc: e?.fileId ? files.find((f) => f.id === e.fileId)?.name : undefined };
    const origin = REAL[x.origin] ?? 'rules';
    return {
      id: x.id, text: x.text, topic: TOPICS.find((t) => t === e?.topic) ?? topicOf(x.text), origin, level: l, key: k, at: x.at ?? '', src,
      weight: (e ? 90 : 100) - i * 0.01,
      real: { key: k, entryId: e?.id, inst: e ? undefined : i },
      hay: `${x.text} ${e?.by ? sel.person(s, e.by).name : ''} ${where} ${src.doc ?? ''}`.toLowerCase(),
    };
  });
}

/** Everything AVA keeps in mind at a level. A project or a folder: its own and what the levels around it give.
    The organization: all of it, every folder and project included. */
export function factsAt(s: State, level: Level, takenOut = false): Fact[] {
  const off = new Set(s.context?.[sel.orgKey(s)]?.off ?? []);
  const levels: Level[] = level.kind === 'org'
    ? [{ kind: 'org' }, ...sel.folders(s).map((f): Level => ({ kind: 'folder', id: f.id })), ...sel.projects(s).map((p): Level => ({ kind: 'project', id: p.id }))]
    : [...chain(s, level)].reverse();
  const keys = new Set(levels.map((l) => levelKey(s, l)));
  const on = new Set<FactOrigin>(INTEGRATIONS.filter((i) => isConnected(s, i.id)).map((i) => i.id));
  /* what a place of a connection says can be given to one folder or project: it is kept there, not for everyone */
  const map = new Map<string, string>();
  (s.connections ?? []).forEach((c) => Object.entries(c.map ?? {}).forEach(([place, to]) => map.set(`${c.id}:${place}`, to)));
  const placed = (f: Fact): Fact => {
    const to = f.level.kind === 'org' && isIntegration(f.origin) ? map.get(`${f.origin}:${f.src.channel}`) : undefined;
    if (!to) return f;
    const level: Level | null = sel.folder(s, to) ? { kind: 'folder', id: to } : sel.project(s, to) ? { kind: 'project', id: to } : null;
    return level ? { ...f, level, key: to } : f;
  };
  /* a source switched off (everywhere, or at one level) and a document taken out: their lines are not kept in mind */
  const muted = (f: Fact) => off.has(`src:all:${f.origin}`) || off.has(`src:${f.key}:${f.origin}`) || (!!f.src.doc && off.has(`doc:${f.key}:${f.src.doc}`));
  const real = levels.flatMap((l) => kept(s, l)).filter((f) => !muted(f));
  const more = derived(s).filter((f) => off.has(`k:${f.id}`) === takenOut && (!isIntegration(f.origin) || (on.has(f.origin) && !off.has(`ch:${f.origin}:${f.src.channel}`))))
    .map(placed).filter((f) => keys.has(f.key) && !muted(f));
  if (takenOut) return more;
  const own = levelKey(s, level);
  return [...real, ...more]
    .map((f) => { const review = off.has(`ok:${f.id}`) ? undefined : off.has(`old:${f.id}`) ? 'old' : f.review; return review === f.review ? f : { ...f, review }; })
    .sort((a, b) => (b.weight + (b.key === own ? (b.real ? 50 : 5) : 0)) - (a.weight + (a.key === own ? (a.real ? 50 : 5) : 0)));
}

/** The gathered lines a hand has corrected or taken out. They no longer stand, but their past happened: the
    history keeps showing when each arrived and how it changed. */
export const takenOutAt = (s: State, level: Level): Fact[] => factsAt(s, level, true);
