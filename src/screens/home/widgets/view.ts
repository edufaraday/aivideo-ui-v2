/* A widget that is a view.

   The person says what they want to see, in their own words. The sentence is read into a question to the
   workspace: where to look (tasks, videos, things in Storage, renders, comments, the ad account's campaigns, what
   the team did, places to jump to), whose, which ones, since when. The widget keeps the question, not the answer,
   so it is asked again every time Home is drawn.

   How the answer is shown is never part of the request. It follows from what comes back: things with a picture
   are a row of previews, things with figures are a table, things people did are a feed, everything else is rows
   in the form "Up next" already has. Two questions in one sentence are two blocks in one widget.

   Two questions are about how things stand rather than what exists. "Progress across every project" lists every
   project with the stage it is in on its board, who holds it and when it is due, the most urgent first. "The
   best-performing videos" ranks the videos that ran as ads by what they brought, in the ad account's own figures.

   Nothing here is a list of ready-made widgets: a new source is one entry in SOURCES and one function in DATA. */
import { docText, fmtAgo, fmtDue, KIND_LABEL, sel } from '@/data/store';
import type { ActivityVerb, LibraryKind, Person, State, ViewSource, ViewSpec, WidgetSize } from '@/data/types';
import { accountOf, adsOfAccount, monthName, num, pct1, statsOf, usd, usd2 } from '@/ads/model';
import type { Objective, Stats } from '@/ads/types';
import { routes } from '@/app/router';

const DAY = 86_400_000;
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** who can be named in a sentence: the studio's people and this client's */
export const team = (s: State): Person[] => s.people.filter((p) => p.id !== 'claude' && p.id !== 'ava' && (p.org === 'studio' || p.org === s.workspaceId));

/* ---------- reading ---------- */

type Found = { key: string; at: number; end: number; spec: Pick<ViewSpec, 'source' | 'thing' | 'file'> };
const thing = (kind: LibraryKind, file?: ViewSpec['file']) => ({ source: 'things' as ViewSource, thing: kind, ...(file ? { file } : null) });

/* how a video did, in the words people use for it: "best-performing", "top", "winning", and their opposites */
const GOOD = 'best|top|winning|strongest|highest|most (?:successful|effective|profitable|popular)';
const BAD = 'worst|weakest|poorest|losing|lowest|least (?:successful|effective)|under.?performing';
const FIGURE = 'conversions?|results?|leads?|purchases?|sales|ctr|click.?through(?: rates?)?|cac|cpa|cpl|cpc|cpm|clicks|spend|impressions?|cost per \\w+';
/** videos, asked for by how they did: the adjective before them, the verb after them, or the figure they are ranked by */
const AD_VIDEOS = new RegExp(
  `\\b(?:${GOOD}|${BAD})(?:[ -](?:\\d+|performing|performers|converting|selling|ranked|rated|of|our|my|the))*[ -](?:videos?|(?:video )?ads|creatives?)\\b`
  + `|\\b(?:videos?|creatives?|ads(?! campaigns?| accounts?| spend| budgets?))(?: [\\w’]+){0,4}? (?:perform\\w*|convert\\w*|working best)\\b`
  + `|\\b(?:videos?|creatives?) (?:(?:ranked|sorted|ordered) )?by (?:the )?(?:number of )?(?:${FIGURE})\\b`
  + `|\\b(?:videos?|creatives?) with the (?:most|fewest|lowest|highest|best|worst) (?:${FIGURE})\\b`);
/** the weakest were asked for, not the best ("the lowest CAC" is still the best one) */
const WEAKEST = new RegExp(`\\b(?:${BAD})\\b|\\bnot (?:working|performing|converting)\\b|\\b(?:fewest|least) (?:conversions?|results?|leads?|purchases?|sales|clicks)\\b|\\b(?:highest|most expensive) (?:cac|cpa|cpl|cpc|cpm|cost)`);
const weakestIn = (lower: string) => WEAKEST.test(lower.replace(/\b(?:lowest|cheapest|least) (?:cac|cpa|cpl|cpc|cpm|cost)\w*/g, ' '));

/** the words each place answers to (nouns only: a verb such as "track" or "cut" must not send the reader astray) */
const SOURCES: [RegExp, Found['spec']][] = [
  [AD_VIDEOS, { source: 'adVideos' }],
  [/\bprogress\b|\bstatus(?:es)?\b|\bhow far along\b|\bon track\b|\bwhere (?:[\w’]+ ){1,4}stands?\b/, { source: 'progress' }],
  [/\bcampaigns?\b|\bad ?sets?\b|\bmeta ads\b/, { source: 'campaigns' }],
  [/\btasks?\b|\bto.?dos?\b|\bassignments?\b|\bassigned\b|\bdeadlines?\b/, { source: 'tasks' }],
  [/\bshortcuts?\b|\bquick (?:links?|access)\b|\bjump to\b/, { source: 'links' }],
  [/\bstyles?\b/, thing('style')],
  [/\bcharacters?\b|\bavatars?\b/, thing('character')],
  [/\bvoices?\b/, thing('voice')],
  [/\bproducts?\b/, thing('product')],
  [/\bskills?\b/, thing('skill')],
  [/\blogos?\b|\bbrand (?:assets?|kit|files?)\b/, thing('brand')],
  [/\brenders?\b|\bexports\b|\bversions?\b|\bcuts\b/, { source: 'renders' }],
  [/\bimages?\b|\bpictures?\b|\bphotos?\b|\bstills\b|\bstatics\b/, thing('file', 'image')],
  [/\bfootage\b|\bclips\b|\bb-?roll\b/, thing('file', 'video')],
  [/\baudio\b|\bmusic\b|\bsound effects?\b|\bvoiceovers?\b/, thing('file', 'audio')],
  [/\bfiles?\b|\buploads\b|\bassets?\b|\bmaterials?\b/, thing('file')],
  [/\bcomments?\b|\bfeedback\b|\bnotes\b/, { source: 'comments' }],
  [/\bactivity\b|\bfeed\b|\bwhat(?:’s| is| has)? (?:been )?happen\w*|\bwhat changed\b|\bwhat (?:has |did )?(?:my |our |the )?team (?:did|done|do|been doing)\b|\bnews\b/, { source: 'activity' }],
  [/\bprojects?\b|\bvideos?\b/, { source: 'projects' }],
];
const keyOf = (v: Pick<ViewSpec, 'source' | 'thing' | 'file'>) => `${v.source}:${v.thing ?? ''}:${v.file ?? ''}`;

function sourcesIn(lower: string): Found[] {
  const out: Found[] = [];
  SOURCES.forEach(([re, spec]) => {
    const m = re.exec(lower);
    if (m && !out.some((f) => f.key === keyOf(spec))) out.push({ key: keyOf(spec), at: m.index, end: m.index + m[0].length, spec });
  });
  // "brand assets" is one thing, not two: a longer match keeps its words
  return out.filter((f) => !out.some((g) => g !== f && g.at <= f.at && g.end >= f.end && g.end - g.at > f.end - f.at)).sort((a, b) => a.at - b.at);
}

/** whose: an @mention, a name, or the person themselves ("show me" is not "mine") */
function whoIn(lower: string, s: State): { who?: string; unknown?: string } {
  const people = team(s);
  const at = /@([a-z0-9à-ÿ._-]*[a-z0-9à-ÿ])/.exec(lower);
  if (at) {
    const w = at[1];
    const p = people.find((x) => [x.short, x.id, x.name, x.name.replace(/\s+/g, ''), x.name.split(' ')[0]].some((n) => n.toLowerCase() === w))
      ?? (w.length > 2 ? people.find((x) => x.short.toLowerCase().startsWith(w) || x.name.toLowerCase().startsWith(w)) : undefined);
    return p ? { who: p.id } : { unknown: w };
  }
  const named = people.find((p) => new RegExp(`(?:^|[^a-zà-ÿ])${esc(p.short.toLowerCase())}(?:’s)?(?![a-zà-ÿ])`).test(lower) || lower.includes(p.name.toLowerCase()));
  if (named) return { who: named.id };
  if (/\b(?:to|by|for|from) me\b|\bmine\b|\bmy\b(?! (?:team|company|org|workspace|studio|clients?)\b)|\bi(?:’ve| have)? (?:made|created|uploaded|rendered)\b|\bpersonali[sz]ed\b|\b(?:my own|personal) (?:feed|activity|tasks|shortcuts|list)\b/.test(lower)) return { who: s.viewer.personId };
  return {};
}

const WORD_N: Record<string, number> = { a: 1, one: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, ten: 10, twelve: 12 };
/** since when, in days: "the last few weeks", "past 10 days", "this month" */
function daysIn(lower: string): number | undefined {
  const m = /\b(\d+|a|one|two|three|four|five|six|seven|eight|ten|twelve|few|couple(?: of)?) (day|week|month|quarter|year)s?\b/.exec(lower);
  if (m) {
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : WORD_N[m[1].replace(' of', '')] ?? 1;
    const unit = { day: 1, week: 7, month: 30, quarter: 90, year: 365 }[m[2]] ?? 1;
    return Math.min(730, Math.max(1, n * unit));
  }
  if (/\btoday\b/.test(lower)) return 1;
  if (/\byesterday\b/.test(lower)) return 2;
  if (/\b(?:this|last|past|previous) week\b|\bweekly\b/.test(lower)) return 7;
  if (/\bfortnight\b/.test(lower)) return 14;
  if (/\b(?:recent|last|past) weeks\b/.test(lower)) return 21;
  if (/\b(?:this|last|past|previous) month\b|\bmonthly\b/.test(lower)) return 30;
  if (/\b(?:recent|last|past) months\b|\b(?:this|last|past) quarter\b/.test(lower)) return 90;
  if (/\b(?:this|last|past) year\b/.test(lower)) return 365;
  return undefined;
}

function stateIn(lower: string): ViewSpec['state'] {
  if (/\b(?:overdue|late|past due|behind)\b/.test(lower)) return 'late';
  if (/\bpaused\b|\bon hold\b|\bswitched off\b/.test(lower)) return 'paused';
  if (/\b(?:active|open|ongoing|current|in progress|pending|unfinished|unresolved|not done|live|running)\b/.test(lower)) return 'open';
  if (/\b(?:done|completed|finished|closed|resolved|ended|approved)\b/.test(lower)) return 'done';
  return undefined;
}

/** the figures a campaign can be read by, the words that ask for each, and how each is written */
type Col = {
  id: string; label: string; re: RegExp; of: (t: Stats, daily: number) => string;
  /** the same figure as a number, to rank by; a cost is better the lower it is */
  n?: (t: Stats) => number | null; lowGood?: true;
  /** the word after the figure when it stands alone under a video */
  unit?: string;
};
const none = '–';
const per = (a: number, b: number) => (b ? a / b : null);
export const COLS: Col[] = [
  { id: 'spend', label: 'Spend', re: /\bspen[dt]\w*|\binvest\w*/, of: (t) => usd(t.spend), n: (t) => t.spend, unit: 'spent' },
  { id: 'results', label: 'Conversions', re: /\bconversions?\b|\bresults?\b|\bleads?\b|\bpurchases?\b|\bsales\b|\bsign.?ups?\b/, of: (t) => num(t.results), n: (t) => t.results },
  { id: 'cost', label: 'CAC', re: /\bcac\b|\bcpa\b|\bcpl\b|\bcost per (?:acquisition|result|lead|conversion|customer|purchase|sale)\b|\bacquisition costs?\b/, of: (t) => (t.results ? usd2(t.spend / t.results) : none), n: (t) => per(t.spend, t.results), lowGood: true, unit: 'CAC' },
  { id: 'ctr', label: 'CTR', re: /\bctr\b|\bclick.?through\b/, of: (t) => (t.shown ? pct1(t.clicks / t.shown) : none), n: (t) => per(t.clicks, t.shown), unit: 'CTR' },
  { id: 'cpc', label: 'CPC', re: /\bcpc\b|\bcost per click\b/, of: (t) => (t.clicks ? usd2(t.spend / t.clicks) : none), n: (t) => per(t.spend, t.clicks), lowGood: true, unit: 'CPC' },
  { id: 'cpm', label: 'CPM', re: /\bcpm\b/, of: (t) => (t.shown ? usd2((t.spend / t.shown) * 1000) : none), n: (t) => per(t.spend * 1000, t.shown), lowGood: true, unit: 'CPM' },
  { id: 'clicks', label: 'Clicks', re: /\bclicks\b/, of: (t) => num(t.clicks), n: (t) => t.clicks, unit: 'clicks' },
  { id: 'shown', label: 'Impressions', re: /\bimpressions?\b|\breach\b/, of: (t) => num(t.shown), n: (t) => t.shown, unit: 'impressions' },
  { id: 'qualified', label: 'Qualified', re: /\bqualified\b/, of: (t) => (t.qualified !== undefined ? num(t.qualified) : none), n: (t) => t.qualified ?? null, unit: 'qualified' },
  // "budget spent" is what was spent, not what a day may spend
  { id: 'daily', label: 'Budget a day', re: /\b(?:daily )?budgets?\b(?! (?:spen[dt]|used|consumed|burn))/, of: (_t, daily) => usd(daily) },
];
const MAIN = ['spend', 'results', 'cost'];
/** a table holds four figures beside the name; more would not be read at a glance */
const MOST = 4;
/** the figures a sentence names, in the order it says them */
const figuresIn = (lower: string): string[] => COLS.map((c) => ({ id: c.id, m: c.re.exec(lower) })).filter((x) => x.m).sort((a, b) => a.m!.index - b.m!.index).map((x) => x.id);

function colsIn(lower: string, notes: string[]): string[] {
  const hits = figuresIn(lower);
  if (/\broas\b|\breturn on ad\b/.test(lower)) notes.push('This account keeps ROAS for the whole account, not for each campaign');
  if (!hits.length) return MAIN;
  if (hits.length > MOST) notes.push(`Showing the first ${MOST} figures`);
  return hits.slice(0, MOST);
}

/** a thing is named by its whole name, or by the part before a colon ("Money lesson" for "Money lesson: Fixed costs") */
const says = (lower: string, name: string) => [name, name.split(':')[0]].some((n) => n.trim().length > 4 && lower.includes(n.trim().toLowerCase()));

/** where shortcuts lead: every project, folder, board and page the sentence names */
function placesIn(lower: string, s: State): string[] {
  const has = (name: string) => says(lower, name);
  const out: string[] = [];
  sel.projects(s).forEach((p) => { if (has(p.title)) out.push(p.id); });
  s.libraries.filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId)).forEach((l) => { if (has(l.name)) out.push(l.id); });
  sel.boards(s).forEach((b) => { if (has(b.name)) out.push(b.id); });
  (Object.keys(PAGES) as (keyof typeof PAGES)[]).forEach((k) => { if (PAGES[k].re.test(lower) && !out.includes(k)) out.push(k); });
  return out;
}
const PAGES = {
  storage: { re: /\bstorage\b/, name: 'Storage', icon: 'library', to: () => routes.library() },
  projects: { re: /\b(?:the |all )?projects page\b|\ball projects\b/, name: 'Projects', icon: 'projects', to: () => routes.projects() },
  tasks: { re: /\b(?:the )?tasks page\b|\bmy tasks\b|\btasks\b/, name: 'Tasks', icon: 'board', to: () => routes.tasks() },
  memory: { re: /\bmemory\b/, name: 'Memory', icon: 'context', to: () => routes.context() },
  notifications: { re: /\bnotifications?\b/, name: 'Notifications', icon: 'bell', to: () => routes.notifications() },
};

/** what can be someone's, and what can be of the last few weeks */
export const OWNED = (x: ViewSource) => x !== 'campaigns' && x !== 'links' && x !== 'adVideos';
export const TIMED = (x: ViewSource) => OWNED(x) && x !== 'progress';

function specOf(part: string, whole: string, found: Found['spec'], s: State, notes: string[]): { v: ViewSpec; unknown?: string } {
  const v: ViewSpec = { ...found };
  const st = stateIn(part);
  /* a video is never "late", a project is: the late ones are asked for by where they stand */
  if (v.source === 'projects' && st === 'late') v.source = 'progress';
  const who = whoIn(part, s);
  if (OWNED(v.source) && who.who) v.who = who.who;
  /* one way to say each thing: a task list is of what is left unless it says otherwise, so "active" needs no mark */
  const fits: Partial<Record<ViewSource, ViewSpec['state'][]>> = { tasks: ['late', 'done'], campaigns: ['open', 'paused', 'done'], comments: ['open', 'done'], projects: ['open', 'done'], progress: ['late', 'open', 'done'] };
  if (st && fits[v.source]?.includes(st)) v.state = st;
  if (v.source === 'campaigns') {
    v.cols = colsIn(whole, notes);
    if (/\b(?:last|previous|past) month\b/.test(whole)) v.period = 'last';
  } else if (v.source === 'adVideos') {
    /* ranked by what they brought unless the sentence names another figure; a day's budget is not a video's */
    const by = figuresIn(whole).find((id) => id !== 'daily');
    if (by && by !== 'results') v.cols = [by];
    if (/\broas\b|\breturn on ad\b/.test(whole)) notes.push('This account keeps ROAS for the whole account, not for each video');
    if (/\b(?:last|previous|past) month\b/.test(whole)) v.period = 'last';
    if (weakestIn(whole)) v.low = true;
  } else if (v.source === 'links') {
    v.to = placesIn(whole, s);
  } else {
    const d = TIMED(v.source) ? daysIn(part) : undefined;
    if (d) v.days = d;
    const p = v.source === 'projects' ? undefined : sel.projects(s).find((x) => says(part, x.title));
    if (p) v.project = p.id;
  }
  return { v, unknown: who.unknown };
}

const JOIN = /\band\b|\bnext to\b|\bplus\b|\balongside\b|\bbeside\b|\btogether with\b|\bas well as\b|[,+&]/g;

export interface Read { view: ViewSpec; also?: ViewSpec; size: WidgetSize; notes: string[]; who: boolean }

/** the size an answer asks for when the sentence names none: two questions and long lists take the large tile,
    a handful of rows or a row of previews the medium one */
function sizeFor(s: State, v: ViewSpec, also: ViewSpec | undefined, all: boolean): WidgetSize {
  if (also) return 'l';
  const d = viewData(s, v);
  if (d.form === 'gallery') return all && d.items.length > 5 ? 'l' : 'm';
  return d.items.length + (d.form === 'table' && d.total ? 1 : 0) > 3 ? 'l' : 'm';
}

/** A name is not a request: "video" in a board called Video production asks for no videos, and "campaign" in one
    called Spring campaign asks for no ads. Names are blanked, letter for letter, before a sentence is searched for
    what it wants. */
export function withoutNames(lower: string, s: State): string {
  let bare = lower;
  [...sel.projects(s).flatMap((p) => [p.title, p.title.split(':')[0]]), ...sel.boards(s).map((b) => b.name), ...s.libraries.filter((l) => l.workspaceId === s.workspaceId).map((l) => l.name)]
    .filter((n) => n.trim().length > 4).sort((a, b) => b.length - a.length)
    .forEach((n) => { bare = bare.split(n.trim().toLowerCase()).join(' '.repeat(n.trim().length)); });
  return bare;
}

/** the question a sentence asks, or null when it names nothing that can be looked up */
export function readView(text: string, s: State): Read | null {
  const lower = ` ${text.toLowerCase().replace(/[’']/g, '’')} `;
  const bare = withoutNames(lower, s);
  let found = sourcesIn(bare);
  /* "progress" and "status" are said of projects. Said of something else with nothing between them but "of my"
     ("the status of my tasks"), that thing is what is asked for; after "and" it is a second question. */
  const prog = found.find((f) => f.spec.source === 'progress');
  if (prog) {
    found = found.filter((f) => f.spec.source !== 'projects');
    const joined = (f: Found) => new RegExp(JOIN.source).test(bare.slice(Math.min(prog.end, f.end), Math.max(prog.at, f.at)));
    if (found.some((f) => f !== prog && !joined(f))) found = found.filter((f) => f !== prog);
  }
  if (!found.length) return null;
  const notes: string[] = [];
  /* shortcuts: every other word in the sentence is a place to jump to, never a second question */
  const links = found.find((f) => f.spec.source === 'links');
  const first = links ?? found[0];
  /* a second thing, said after "and" or a comma: the sentence is cut between the two and each half is read alone */
  let cut = -1;
  const second = links ? undefined : found.slice(1).find((f) => {
    const between = bare.slice(first.end, f.at);
    let at = -1; let m: RegExpExecArray | null;
    const re = new RegExp(JOIN.source, 'g');
    while ((m = re.exec(between))) at = m.index;
    if (at < 0) return false;
    cut = first.end + at;
    return true;
  });
  const a = specOf(second ? lower.slice(0, cut) : lower, lower, first.spec, s, notes);
  const b = second ? specOf(lower.slice(cut), lower, second.spec, s, notes) : null;
  /* "Marco’s tasks and renders", "tasks and comments from the last two weeks": what one half says holds for both */
  if (b) {
    /* a half that says "every" or "all" has said whose: everyone's */
    const everyone = (half: string) => /\b(?:every|all|everyone|everybody|whole|entire)\b/.test(half);
    const share = <K extends 'who' | 'days'>(k: K) => {
      const ok = (v: ViewSpec, half: string) => (k === 'who' ? OWNED(v.source) && !everyone(half) : TIMED(v.source));
      if (a.v[k] === undefined && b.v[k] !== undefined && ok(a.v, lower.slice(0, cut))) a.v[k] = b.v[k];
      else if (b.v[k] === undefined && a.v[k] !== undefined && ok(b.v, lower.slice(cut))) b.v[k] = a.v[k];
    };
    share('who'); share('days');
  }
  const unknown = a.unknown ?? b?.unknown;
  if (unknown) notes.push(`Nobody here is called ${unknown}: showing everyone’s`);
  const said: WidgetSize | null = /\b(?:small|tiny|compact|little)\b|\bjust (?:the|a|one) number\b|\bhow many\b|\bnumber of\b|\bcount\b/.test(lower) ? 's' : /\b(?:large|big|detailed|detail)\b/.test(lower) ? 'l' : null;
  const size: WidgetSize = said ?? sizeFor(s, a.v, b?.v, /\ball\b|\bevery\b|\beverything\b/.test(lower));
  return { view: a.v, ...(b ? { also: b.v } : null), size, notes, who: !!(a.v.who || b?.v.who || unknown) };
}

/* ---------- naming ---------- */

const FILES: Record<string, [string, string]> = { image: ['image', 'images'], video: ['clip', 'clips'], audio: ['sound', 'sounds'] };
/** one and many of what a view lists */
export function unitOf(v: ViewSpec): [string, string] {
  if (v.source === 'things') {
    if (v.thing === 'file' || !v.thing) return v.file ? FILES[v.file] : ['file', 'files'];
    if (v.thing === 'brand') return ['brand asset', 'brand assets'];
    return [KIND_LABEL[v.thing].one.toLowerCase(), KIND_LABEL[v.thing].many.toLowerCase()];
  }
  return ({ tasks: ['task', 'tasks'], projects: ['video', 'videos'], progress: ['project', 'projects'], adVideos: ['video', 'videos'], renders: ['render', 'renders'], comments: ['comment', 'comments'], campaigns: ['campaign', 'campaigns'], activity: ['update', 'updates'], links: ['shortcut', 'shortcuts'] } as Record<string, [string, string]>)[v.source];
}
const ADJ: Record<ViewSource, Partial<Record<NonNullable<ViewSpec['state']>, string>>> = {
  tasks: { open: 'active', done: 'finished', late: 'overdue' }, campaigns: { open: 'active', done: 'ended', paused: 'paused' },
  comments: { open: 'open', done: 'resolved' }, projects: { open: 'open', done: 'approved' }, progress: { open: 'open', done: 'finished', late: 'late' },
  things: {}, renders: {}, activity: {}, links: {}, adVideos: {},
};
export const spanOf = (days: number) => (days % 30 === 0 && days >= 30 ? `${days === 30 ? '30 days' : `${days / 30} months`}` : days % 7 === 0 && days > 7 ? `${days / 7} weeks` : days === 1 ? 'today' : `${days} days`);

/** what a view is called: the name of what it lists, never a sentence */
export function viewName(s: State, v: ViewSpec): string {
  if (v.source === 'links') return 'Shortcuts';
  if (v.source === 'adVideos') return v.low ? 'Weakest videos' : 'Best videos';
  if (v.source === 'progress') {
    const of = `${v.who ? (v.who === s.viewer.personId ? 'my ' : `${sel.person(s, v.who).short}’s `) : ''}${v.state ? `${ADJ.progress[v.state]} ` : ''}`;
    return of ? `Progress on ${of}projects` : 'Project progress';
  }
  // "my feed" is what others did on the videos this person is on, not what they did themselves
  if (v.source === 'activity') return v.who === s.viewer.personId ? 'Activity on my videos' : v.who ? `${sel.person(s, v.who).short}’s activity` : 'Activity';
  const mine = v.who === s.viewer.personId;
  const whose = v.who ? (mine ? 'My ' : `${sel.person(s, v.who).short}’s `) : '';
  const adj = v.state ? ADJ[v.source][v.state] ?? '' : v.source === 'tasks' ? 'active' : '';
  return cap(`${whose}${adj ? `${adj} ` : ''}${unitOf(v)[1]}`);
}

/* ---------- the answer ---------- */

export interface Item {
  id: string;
  title: string;
  to?: string;
  /** a second, quieter text after the title, and the right end */
  sub?: string;
  end?: string;
  tone?: 'late' | 'soon';
  who?: Person;
  /** pictures: one, or a style's few; a mark when there is none */
  imgs?: string[];
  icon?: string;
  badge?: string;
  /** a table's figures, already written */
  cells?: string[];
  dim?: boolean;
  /** the one figure a ranked picture stands on: the number, then its word */
  fig?: [string, string?];
  /** how far along its board's stages it is: this stage of that many */
  step?: { at: number; of: number };
  /** a line of a Doc can be ticked off from here */
  line?: { projectId: string; blockId: string };
}
export interface Data {
  form: 'rows' | 'gallery' | 'table' | 'feed';
  name: string;
  /** the window it looks through, said after the name */
  span?: string;
  unit: [string, string];
  items: Item[];
  heads?: string[];
  total?: string[];
  /** the one figure a small tile leads with, when a count is not it */
  figure?: { value: string; unit?: string; sub?: string };
  /** rows that lead with their stage: every row keeps the place for it, and for who holds it and when it is due */
  steps?: true;
  empty: string;
  to?: string;
}

const since = (v: ViewSpec) => (v.days ? Date.now() - v.days * DAY : 0);
const after = (iso: string, t: number) => !t || new Date(iso).getTime() >= t;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const VERB: Record<ActivityVerb, string> = {
  commented: 'commented on', approved: 'approved', delivered: 'delivered', shared: 'shared', added: 'added', resolved: 'resolved a comment on',
  chose: 'chose', liked: 'liked', requested: 'requested', assigned: 'assigned', invited: 'invited to',
};

export function viewData(s: State, v: ViewSpec): Data {
  const name = viewName(s, v);
  const unit = unitOf(v);
  const t0 = since(v);
  const span = v.days ? spanOf(v.days) : undefined;
  const whom = v.who ? (v.who === s.viewer.personId ? 'you' : sel.person(s, v.who).short) : '';
  const window = v.days ? ` in the last ${spanOf(v.days)}`.replace('the last today', 'today') : '';
  const base = { name, unit, span };

  if (v.source === 'tasks') {
    const boards = sel.boards(s);
    const day = today();
    type T = { id: string; title: string; sub?: string; due?: string; done: boolean; who?: string; to: string; at: string; pid: string; line?: Item['line'] };
    const all: T[] = [];
    sel.projects(s).forEach((p) => {
      const board = p.task ? boards.find((b) => b.id === p.task!.boardId) : undefined;
      if (p.task && board) {
        const col = board.columns.find((c) => c.id === p.task!.col);
        all.push({ id: p.id, title: p.title, sub: col?.name, due: p.task.due, done: !!col?.done, who: p.task.assigneeId, to: routes.doc(p.id), at: p.updatedAt, pid: p.id });
      }
      sel.tasks(s, p.id).forEach((b) => all.push({ id: b.id, title: docText(b.html), sub: p.title, due: b.due, done: !!b.done, who: b.assigneeId, to: routes.doc(p.id, b.id), at: p.updatedAt, pid: p.id, line: { projectId: p.id, blockId: b.id } }));
    });
    const rows = all
      .filter((t) => (!v.who || t.who === v.who) && (!v.project || t.pid === v.project))
      .filter((t) => (v.state === 'done' ? t.done : v.state === 'late' ? !t.done && !!t.due && t.due < day : !t.done))
      // of the last few weeks: touched in them, or still due
      .filter((t) => after(t.at, t0) || (!t.done && !!t.due && t.due >= day))
      .sort((x, y) => (v.state === 'done' ? y.at.localeCompare(x.at) : (x.due ?? '9999').localeCompare(y.due ?? '9999')));
    return {
      ...base, form: 'rows', to: routes.tasks(),
      items: rows.map((t) => { const d = fmtDue(t.due); return { id: t.id, title: t.title, to: t.to, sub: t.sub, end: t.done ? undefined : d?.label, tone: t.done ? undefined : d?.late ? 'late' : d?.soon ? 'soon' : undefined, who: !v.who && t.who ? sel.person(s, t.who) : undefined, line: t.done ? undefined : t.line }; }),
      empty: `No ${ADJ.tasks[v.state ?? 'open']} tasks${whom ? ` for ${whom}` : ''}${window}.`,
    };
  }

  if (v.source === 'things') {
    const list = sel.library(s, v.thing)
      .filter((i) => !i.renderId && (!v.file || i.file?.type === v.file) && (!v.who || i.by === v.who) && after(i.createdAt, t0))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.updatedAt.localeCompare(a.updatedAt));
    const pictured = list.filter((i) => i.images.length).length >= list.length / 2 && list.length > 0;
    return {
      ...base, form: pictured ? 'gallery' : 'rows', to: routes.library(),
      items: list.map((i) => ({
        id: i.id, title: i.name, to: routes.library(`item/${i.id}`), imgs: i.kind === 'style' ? i.images.slice(0, 4) : i.images.slice(0, 1), icon: KIND_LABEL[i.kind].icon,
        who: v.who ? undefined : sel.person(s, i.by), end: fmtAgo(i.createdAt),
      })),
      empty: `No ${unit[1]}${whom ? ` made by ${whom}` : ''}${window}.`,
    };
  }

  if (v.source === 'renders') {
    const byId = new Map(sel.projects(s).map((p) => [p.id, p]));
    const list = s.versions.filter((x) => byId.has(x.projectId) && (!v.who || x.by === v.who) && (!v.project || x.projectId === v.project) && after(x.createdAt, t0)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      ...base, form: 'gallery',
      items: list.map((x) => ({ id: x.id, title: byId.get(x.projectId)!.title, to: routes.project(x.projectId, { v: x.n }), imgs: [x.poster], badge: `v${x.n}`, icon: 'film', end: fmtAgo(x.createdAt) })),
      empty: `No renders${whom ? ` by ${whom}` : ''}${window}.`,
    };
  }

  if (v.source === 'projects') {
    const list = sel.projects(s).filter((p) => (!v.who || (p.by ?? p.members[0]) === v.who) && after(p.updatedAt, t0) && (v.state === 'done' ? !!p.approvedVersionId : v.state === 'open' ? !p.approvedVersionId : true));
    return {
      ...base, form: 'gallery', to: routes.projects(),
      items: list.map((p) => ({ id: p.id, title: p.title, to: routes.project(p.id), imgs: p.poster ? [p.poster] : [], icon: 'film', end: fmtAgo(p.updatedAt) })),
      empty: `No videos${whom ? ` started by ${whom}` : ''}${window}.`,
    };
  }

  if (v.source === 'progress') {
    const boards = sel.boards(s);
    const day = today();
    const rows = sel.projects(s).map((p) => {
      const board = p.task ? boards.find((b) => b.id === p.task!.boardId) : undefined;
      const at = board ? board.columns.findIndex((c) => c.id === p.task!.col) : -1;
      const col = at >= 0 ? board!.columns[at] : undefined;
      /* a project that is on no board has no stage: it is finished once a version of it is approved */
      const done = col ? !!col.done : !!p.approvedVersionId;
      const due = col && !done ? p.task!.due : undefined;
      return { p, col, at, of: board?.columns.length ?? 0, done, due, late: !!due && due < day, holder: p.task?.assigneeId };
    })
      .filter((r) => (!v.who || (r.holder ?? r.p.by ?? r.p.members[0]) === v.who) && (!v.project || r.p.id === v.project))
      .filter((r) => (v.state === 'late' ? r.late : v.state === 'open' ? !r.done : v.state === 'done' ? r.done : true))
      /* what needs someone first: late, then by the day it is due, then the furthest along; what has no board, then what is finished */
      .sort((x, y) => Number(x.done) - Number(y.done) || Number(!x.col) - Number(!y.col) || (x.due ?? '9999').localeCompare(y.due ?? '9999')
        || (y.of ? y.at / y.of : 0) - (x.of ? x.at / x.of : 0) || y.p.updatedAt.localeCompare(x.p.updatedAt));
    const open = rows.filter((r) => !r.done);
    const late = rows.filter((r) => r.late).length;
    return {
      ...base, span: undefined, form: 'rows', steps: true, to: routes.projects(),
      items: rows.map((r) => {
        const d = fmtDue(r.due);
        return {
          id: r.p.id, title: r.p.title, to: routes.project(r.p.id), sub: r.col?.name ?? (r.done ? 'Approved' : 'Not on a board'),
          step: r.col ? { at: r.done ? r.of : r.at + 1, of: r.of } : undefined, dim: r.done,
          end: d?.label, tone: d?.late ? 'late' : d?.soon ? 'soon' : undefined, who: !v.who && r.holder ? sel.person(s, r.holder) : undefined,
        };
      }),
      figure: v.state ? undefined : { value: String(open.length), unit: 'open', sub: late ? `${late} late` : rows.length > open.length ? `${rows.length - open.length} finished` : undefined },
      empty: `No ${v.state ? `${ADJ.progress[v.state]} ` : ''}projects${whom ? ` for ${whom}` : ''}.`,
    };
  }

  if (v.source === 'adVideos') {
    const acc = accountOf(s);
    const col = COLS.find((c) => c.id === (v.cols?.[0] ?? 'results') && c.n) ?? COLS[1];
    /* a video is one thing however many ads run it: its figures are those of every ad that shows it */
    type V = { key: string; name: string; thumb: string; goal: Objective; t: Stats; most: number };
    const read = (period: 'now' | 'last'): V[] => {
      const by = new Map<string, V>();
      (acc?.campaigns ?? []).forEach((c) => adsOfAccount(c).forEach((a) => {
        const t = a[period];
        if (!(t.spend > 0)) return;
        const key = a.video ?? a.thumb;
        const had = by.get(key);
        if (!had) { by.set(key, { key, name: a.name, thumb: a.thumb, goal: c.cfg.objective, t: { ...t }, most: t.spend }); return; }
        had.t = { spend: had.t.spend + t.spend, shown: had.t.shown + t.shown, clicks: had.t.clicks + t.clicks, results: had.t.results + t.results, ...(had.t.qualified !== undefined && t.qualified !== undefined ? { qualified: had.t.qualified + t.qualified } : null) };
        if (t.spend > had.most) { had.most = t.spend; had.name = a.name; had.goal = c.cfg.objective; }
      }));
      return [...by.values()];
    };
    /* this month so far, unless nothing ran in it */
    const now = v.period === 'last' ? [] : read('now');
    const period = now.length ? 'now' : 'last';
    const all = now.length ? now : read('last');
    /* a purchase or a lead is a conversion; a view or a visit is not, and there are thousands of them. Videos that
       ran for views are ranked by what they brought only when nothing in the account ran for conversions. */
    const counts = col.id === 'results' || col.id === 'cost' || col.id === 'qualified';
    const converting = all.filter((x) => (x.goal === 'leads' || x.goal === 'sales') && x.t.results > 0);
    const pool = counts && converting.length ? converting : all;
    const best = col.lowGood ? 1 : -1;
    const ranked = pool.map((x) => ({ x, n: col.n!(x.t) })).filter((r): r is { x: V; n: number } => r.n !== null && (r.n > 0 || !counts))
      .sort((a, b) => (v.low ? -best : best) * (a.n - b.n) || b.x.t.spend - a.x.t.spend);
    const WORD: Record<Objective, [string, string]> = { leads: ['lead', 'leads'], sales: ['sale', 'sales'], traffic: ['visit', 'visits'], awareness: ['view', 'views'] };
    const short = (n: number) => (n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1).replace(/\.0$/, '')}K` : num(n));
    const figOf = (x: V): [string, string?] => (col.id === 'results' ? [short(x.t.results), WORD[x.goal][x.t.results === 1 ? 0 : 1]] : col.id === 'clicks' || col.id === 'shown' || col.id === 'qualified' ? [short(col.n!(x.t) ?? 0), col.unit] : [col.of(x.t, 0), col.unit]);
    /* The same video in Storage is where it can be opened and used again: the one kept as an ad, else the file.
       It keeps the name the ad account knows it by, without the format written in front ("UGC | "), unless two
       videos in the answer share that name: then the format comes first, which is what tells them apart. */
    const kept = s.library.filter((i) => i.workspaceId === s.workspaceId && i.kind === 'file' && !!i.video && !i.renderId && !s.libraries.find((l) => l.id === i.libraryId)?.ownerId);
    const bare = (x: V) => x.name.split(' | ').pop()!;
    const twice = new Set(ranked.map(({ x }) => bare(x)).filter((n, i, all) => all.indexOf(n) !== i));
    const nameOf = (x: V) => (twice.has(bare(x)) && x.name.includes(' | ') ? x.name.split(' | ').slice(-2).join(' · ') : bare(x));
    const items = ranked.map(({ x }): Item => {
      const it = kept.find((i) => i.video === x.key && i.tags.includes('ad')) ?? kept.find((i) => i.video === x.key);
      return { id: x.key, title: nameOf(x), to: it ? routes.library(`item/${it.id}`) : undefined, imgs: [x.thumb], icon: 'film', fig: figOf(x) };
    });
    const top = items[0];
    return {
      ...base, form: 'gallery', span: period === 'last' ? monthName(-1) : 'this month', items,
      figure: top?.fig ? { value: top.fig[0], unit: top.fig[1], sub: top.title } : undefined,
      empty: `No videos ran as ads in ${acc?.name ?? 'the ad account'}${period === 'last' ? ` in ${monthName(-1)}` : ''}.`,
    };
  }

  if (v.source === 'comments') {
    const studio = s.viewer.role === 'studio';
    const byId = new Map(sel.projects(s).map((p) => [p.id, p]));
    const list = s.notes
      .filter((n) => byId.has(n.projectId) && (studio || n.visibility !== 'studio') && (!v.who || n.authorId === v.who) && (!v.project || n.projectId === v.project) && after(n.createdAt, t0))
      .filter((n) => (v.state === 'open' ? n.status === 'open' || n.status === 'claude' : v.state === 'done' ? n.status === 'resolved' || n.status === 'fixed' : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return {
      ...base, form: 'feed',
      items: list.map((n) => ({ id: n.id, title: n.body, to: n.blockId ? routes.doc(n.projectId, n.blockId) : routes.project(n.projectId, { note: n.id }), who: sel.person(s, n.authorId), sub: byId.get(n.projectId)!.title, end: fmtAgo(n.createdAt) })),
      empty: `No ${v.state ? `${ADJ.comments[v.state]} ` : ''}comments${whom ? ` from ${whom}` : ''}${window}.`,
    };
  }

  if (v.source === 'activity') {
    const mine = v.who === s.viewer.personId;
    const on = new Set(sel.projects(s).filter((p) => p.members.includes(s.viewer.personId)).map((p) => p.id));
    const list = sel.activity(s).filter((a) => (mine ? a.actorId !== v.who && (a.toId === v.who || (!!a.projectId && on.has(a.projectId))) : !v.who || a.actorId === v.who)
      && (!v.project || a.projectId === v.project) && after(a.createdAt, t0));
    return {
      ...base, form: 'feed', to: routes.notifications(),
      items: list.map((a) => {
        const to = a.toId ? sel.person(s, a.toId).short : '';
        const did = a.verb === 'assigned' && to ? `assigned ${a.text} to ${to}` : a.verb === 'invited' && to ? `invited ${to} to ${a.text}` : `${VERB[a.verb]} ${a.text}`;
        return { id: a.id, title: `${sel.person(s, a.actorId).short} ${did}`, to: a.projectId ? routes.project(a.projectId) : undefined, who: sel.person(s, a.actorId), end: fmtAgo(a.createdAt) };
      }),
      empty: mine ? `Nothing new on your videos${window}.` : `Nothing${whom ? ` from ${whom}` : ''}${window} yet.`,
    };
  }

  if (v.source === 'campaigns') {
    const acc = accountOf(s);
    const cols = (v.cols?.length ? v.cols : MAIN).map((id) => COLS.find((c) => c.id === id)).filter((c): c is Col => !!c);
    const want = v.state === 'open' ? 'active' : v.state === 'done' ? 'ended' : v.state === 'paused' ? 'paused' : null;
    const order = { active: 0, paused: 1, ended: 2 };
    const wanted = (acc?.campaigns ?? []).filter((c) => !want || c.status === want);
    /* this month so far, unless none of them ran in it: campaigns that are paused or over are read by their last full month */
    const period = v.period === 'last' || (wanted.length > 0 && wanted.every((c) => statsOf(c, 'now').spend === 0)) ? 'last' : 'now';
    const list = wanted.map((c) => ({ c, t: statsOf(c, period) })).sort((a, b) => order[a.c.status] - order[b.c.status] || b.t.spend - a.t.spend);
    const sum = list.reduce<Stats>((x, r) => ({ spend: x.spend + r.t.spend, shown: x.shown + r.t.shown, clicks: x.clicks + r.t.clicks, results: x.results + r.t.results, ...(r.t.qualified !== undefined ? { qualified: (x.qualified ?? 0) + r.t.qualified } : x.qualified !== undefined ? { qualified: x.qualified } : null) }), { spend: 0, shown: 0, clicks: 0, results: 0 });
    return {
      ...base, form: 'table', span: period === 'last' ? monthName(-1) : 'this month',
      heads: cols.map((c) => c.label),
      items: list.map(({ c, t }) => ({ id: c.id, title: c.cfg.name, cells: cols.map((k) => k.of(t, c.cfg.daily)), dim: !want && c.status !== 'active', sub: !want && c.status !== 'active' ? cap(c.status) : undefined })),
      total: list.length > 1 ? cols.map((k) => k.of(sum, list.reduce((n, r) => n + r.c.cfg.daily, 0))) : undefined,
      figure: { value: usd(sum.spend), sub: `spent across ${list.length} ${list.length === 1 ? unit[0] : unit[1]}` },
      empty: `No ${want ? `${want} ` : ''}campaigns in ${acc?.name ?? 'the ad account'}.`,
    };
  }

  /* shortcuts: the places named, or the ones this person pinned and opened last */
  const projects = sel.projects(s);
  const named = (v.to ?? []).length ? v.to! : [...sel.pins(s).filter((id) => projects.some((p) => p.id === id)), ...projects.map((p) => p.id)].filter((id, i, all) => all.indexOf(id) === i).slice(0, 8);
  const items = named.flatMap((id): Item[] => {
    const p = projects.find((x) => x.id === id);
    if (p) return [{ id, title: p.title, to: routes.project(p.id), imgs: p.poster ? [p.poster] : [], icon: 'film' }];
    const l = s.libraries.find((x) => x.id === id);
    if (l) return [{ id, title: l.name, to: routes.library(l.id), icon: 'folder' }];
    const b = sel.board(s, id);
    if (b) return [{ id, title: b.name, to: routes.tasks(b.id), icon: 'board' }];
    const page = (PAGES as Record<string, (typeof PAGES)[keyof typeof PAGES]>)[id];
    return page ? [{ id, title: page.name, to: page.to(), icon: page.icon }] : [];
  });
  return { ...base, form: 'gallery', items, empty: 'Nothing to jump to yet.' };
}

/** two views named together: "Marco’s active tasks and renders" (a name said once holds for both) */
export function pairName(s: State, a: ViewSpec, b: ViewSpec): string {
  const second = viewName(s, a.who && a.who === b.who ? { ...b, who: undefined } : b);
  return `${viewName(s, a)} and ${b.who && b.who !== a.who && b.who !== s.viewer.personId ? second : second.charAt(0).toLowerCase() + second.slice(1)}`;
}

const listed = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** the same view, said as a sentence: what the maker's field reads once a chip has changed what the words said.
    Read back, it makes the same view. */
export function viewSentence(s: State, v: ViewSpec, also?: ViewSpec): string {
  const one = (x: ViewSpec): string => {
    if (x.source === 'links') return x.to?.length ? `Shortcuts to ${listed(viewData(s, x).items.map((i) => i.title))}` : 'Shortcuts';
    let t = viewName(s, x);
    if (x.source === 'adVideos') {
      const by = COLS.find((c) => c.id === x.cols?.[0]);
      return `${t}${by ? ` by ${/^[A-Z]{2,}$/.test(by.label) ? by.label : by.label.toLowerCase()}` : ''}${x.period === 'last' ? ', last month' : ''}`;
    }
    if (x.source === 'campaigns') {
      const labels = (x.cols?.length ? x.cols : MAIN).map((id) => COLS.find((c) => c.id === id)?.label ?? '').filter(Boolean);
      t += ` with ${listed(labels.map((l) => (/^[A-Z]{2,}$/.test(l) ? l : l.toLowerCase())))}${x.period === 'last' ? ', last month' : ''}`;
    }
    const p = x.project ? sel.projects(s).find((q) => q.id === x.project) : undefined;
    if (p) t += ` on ${p.title}`;
    if (x.days) t += x.days === 1 ? ', today' : `, the last ${spanOf(x.days)}`;
    return t;
  };
  if (!also) return one(v);
  const second = one(also);
  /* when only the second half is someone's, the first says it is everyone's: read back, it stays that way */
  const said = one(v);
  const first = !v.who && also.who && OWNED(v.source) ? (v.source === 'progress' && !v.state && !v.project ? 'Progress on every project' : `Everyone’s ${said.charAt(0).toLowerCase() + said.slice(1)}`) : said;
  return `${first} and ${also.who && also.who !== s.viewer.personId ? second : second.charAt(0).toLowerCase() + second.slice(1)}`;
}

/** what the "What" chip offers when a sentence was read differently than meant */
export const WHAT: { label: string; icon: string; spec: Pick<ViewSpec, 'source' | 'thing' | 'file'> }[] = [
  { label: 'Tasks', icon: 'check', spec: { source: 'tasks' } },
  { label: 'Videos', icon: 'film', spec: { source: 'projects' } },
  { label: 'Progress', icon: 'board', spec: { source: 'progress' } },
  { label: 'Renders', icon: 'render', spec: { source: 'renders' } },
  { label: 'Comments', icon: 'note', spec: { source: 'comments' } },
  { label: 'Styles', icon: 'style', spec: thing('style') },
  { label: 'Characters', icon: 'character', spec: thing('character') },
  { label: 'Voices', icon: 'voice', spec: thing('voice') },
  { label: 'Products', icon: 'product', spec: thing('product') },
  { label: 'Skills', icon: 'skill', spec: thing('skill') },
  { label: 'Files', icon: 'doc', spec: thing('file') },
  { label: 'Campaigns', icon: 'chart', spec: { source: 'campaigns' } },
  { label: 'Best videos', icon: 'star', spec: { source: 'adVideos' } },
  { label: 'Activity', icon: 'bell', spec: { source: 'activity' } },
  { label: 'Shortcuts', icon: 'link', spec: { source: 'links' } },
];
export const whatOf = (v: ViewSpec) => WHAT.find((x) => x.spec.source === v.source && (x.spec.thing ?? '') === (v.thing ?? '')) ?? WHAT[0];
export const sameView = (a?: ViewSpec, b?: ViewSpec) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** which ones a source can be narrowed to */
export const STATES: Partial<Record<ViewSource, { value: ViewSpec['state']; label: string }[]>> = {
  tasks: [{ value: undefined, label: 'Active' }, { value: 'late', label: 'Overdue' }, { value: 'done', label: 'Finished' }],
  campaigns: [{ value: undefined, label: 'All campaigns' }, { value: 'open', label: 'Active' }, { value: 'paused', label: 'Paused' }, { value: 'done', label: 'Ended' }],
  comments: [{ value: undefined, label: 'All comments' }, { value: 'open', label: 'Open' }, { value: 'done', label: 'Resolved' }],
  progress: [{ value: undefined, label: 'All projects' }, { value: 'open', label: 'Open' }, { value: 'late', label: 'Late' }, { value: 'done', label: 'Finished' }],
};
/** what the ad account's videos can be ranked by */
export const RANKS: { id: string; label: string }[] = COLS.filter((c) => c.n).map((c) => ({ id: c.id, label: c.label }));
export const SPANS: { value: number | undefined; label: string }[] = [
  { value: undefined, label: 'Any time' }, { value: 7, label: '7 days' }, { value: 14, label: '2 weeks' }, { value: 21, label: '3 weeks' }, { value: 30, label: '30 days' }, { value: 90, label: '3 months' },
];
