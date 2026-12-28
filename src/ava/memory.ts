/* What AVA knows, asked and changed in words: from Memory's own field, from any chat, from a project's chat.
   A question is answered with a sentence and the lines themselves (each one opens to where it came from and can be
   changed there). Telling AVA something saves it; "forget that" takes it out; both can be undone in a word.
   The reading is narrow on purpose: a line reaches here only when it speaks of what AVA knows, learned or keeps in
   mind. Everything else is left for the rest of the engine. */
import { actions, getState, sel } from '@/data/store';
import type { AvaMessage, AvaPart, AvaStepKind, Place, Project, State, Talk, Version } from '@/data/types';
import { factsAt, type Fact } from '@/data/knowledge';
import { AREAS, areaOf, dial, distinct, forget, holdFor, isRule, levelOfKey, narrow, narrowTo, ranked, referencesAt, rewrite, shape, type AreaId, type Narrow } from '@/data/memory';
import { chain, levelKey, levelName, sameLevel, type Level } from '@/screens/context/model';
import { INTEGRATIONS, isConnected, placesOf } from '@/data/integrations';
import { docsAt } from '@/screens/context/Sources';
import { routes } from '@/app/router';

export interface MemKit {
  say: (text: string) => Promise<void>;
  step: (kind: AvaStepKind, running: string, done: string, o?: { detail?: string; doneDetail?: string; media?: string[]; ms?: number }) => Promise<void>;
  show: (part: AvaPart) => void;
  finish: (extra: Pick<AvaMessage, 'link' | 'suggestions'>) => void;
  /** what "undo" takes back next in this conversation */
  undo: (what: string, run: () => void) => void;
  /** the project a line names */
  project: (lower: string) => Project | undefined;
}
export interface MemAsk { thread: string; text: string; lower: string; talk?: Talk; place?: Place; here?: Project; client: boolean }

/** the lines last shown in a conversation: what "that" and "it" mean next */
const shown = new Map<string, { key: string; ids: string[] }>();

const n1 = (n: number) => n.toLocaleString('en-US');
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const things = (n: number) => (n === 1 ? 'thing' : 'things');
const NUMW = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const AREA_SAID: Record<AreaId, string> = { brand: 'the brand', editing: 'editing', client: 'what the client likes', legal: 'legal', results: 'results', team: 'the team' };
const AREA_WORDS: [AreaId, RegExp][] = [
  ['legal', /\b(legal|claims?|complian\w+|disclaim\w+|licen[cs]\w+)\b/],
  ['results', /\b(results?|performance|campaigns?|ads?|what works|metrics?|retention|watch time)\b/],
  ['client', /\b(clients?|customers?|buyers?|audience)\b/],
  ['brand', /\b(brand\w*|voice|tone|colou?rs?|palette|logo|music)\b/],
  ['editing', /\b(edit\w*|pacing|pace|cuts?|captions?|subtitles?|formats?|lengths?|hooks?)\b/],
  ['team', /\b(team|people|review process|workflow)\b/],
];
const areaIn = (L: string): AreaId | undefined => AREA_WORDS.find(([, re]) => re.test(L))?.[0];
const areaName = (id: AreaId) => AREAS.find((a) => a.id === id)!.name;

/* ---------- what a line asks for ---------- */
const UPDATE_RE = /\b(update|refresh|revise|relearn|adjust|tune)\b.*\b(preferences?|rules?|guidelines?|memory|what you know)\b.*\b(approved|latest|recent|newest|final)\b|\blearn from (?:the |our )?(?:latest|last|recent|approved)\b/;
const TEACH_RE = /^(?:please |ava,? |hey ava,? |ok(?:ay)?,? )*(?:(?:remember|note|keep in mind|don'?t forget|learn)(?: that| this)?|from now on|going forward|new rule|add (?:a |this )?rule|rule)[:,]?\s+(.{6,})$/i;
const FORGET_RE = /^(?:please |ava,? )*(?:forget|remove|delete|drop|stop using|unlearn)\b\s*(.*)$|^(?:that'?s|this is|it'?s|that is) (?:wrong|not right|not true|outdated|out of date|no longer true)\b(.*)$/i;
const Q_LEARN = /\b(?:what|anything|show|tell|list|summari[sz]e)\b.*\b(?:learn(?:ed|t)|picked up|found out|taken away)\b|\bwhat(?:'s| is| has) (?:new|changed) in (?:your |the |ava'?s )?memory\b/;
const Q_CONSIDER = /\b(?:what|which)\b.*\b(?:information|data|knowledge|learnings?|lessons?|insights?|findings?)\b.*\b(?:consider\w*|using|taking into account|drawing on|keep\w* in mind|working from)\b|\bwhat (?:are you|do you) (?:consider\w*|tak\w+ into account|draw\w* on) from\b/;
const Q_APPLY = /\b(?:what|which|show|tell|list)\b.*\b(?:guidelines?|rules?|constraints?|preferences?|instructions?)\b.*\b(?:influenc\w+|appl(?:y|ies|ying)|shap\w+|guid\w+|affect\w*|in play|follow\w*|for|on|in)\b|\bwhat (?:are you|do you) keep(?:ing)? in mind\b|\bwhat (?:applies|holds) (?:to|for|here)\b/;
const Q_KNOW = /\bwhat (?:do|does|did) (?:you|ava) (?:know|remember)\b|\bwhat(?:'s| is) in (?:your |the |ava'?s )?memory\b|\bdo you (?:know|remember) (?:about|our|the|that|anything|what)\b|\btell me what you know\b|\bwhat (?:are|is) (?:our|the|my) [\w ,]*?(?:rules?|guidelines?|preferences?|tone of voice|style guide)\b/;
const Q_WHY = /^(?:why\b|how do you know\b|where (?:does|did|do) (?:that|this|it)\b|who (?:said|told|wrote|decided)\b|what(?:'s| is) the source\b|says who\b|since when\b)/;
const Q_SOURCES = /\b(?:what|which)\b.*\b(?:sources?|connected|integrations?|connections?)\b.*\b(?:memory|you|read|learn)\b|\bwhere do you (?:get|learn|read)\b|\bwhat (?:do|can) you read\b/;
/** what feeds Memory, asked by its plain names. Off Memory's own page a line has to speak of AVA's reading or of memory. */
const ABOUT_ME = /\b(?:you(?:'ve| have)? (?:read|learn\w*|know|use|using|draw\w*|work\w* from)|have you|do you|are you|(?:in|to|from|feeds?) (?:your |ava'?s |the )?memory|memory)\b/;
const Q_FROM = /\bwhere (?:does|do|did) (?:this|that|it|all (?:of )?(?:this|that)|everything|your (?:knowledge|memory)|what you know) come from\b|\bwhat (?:are|were) (?:your|the) sources\b|\bwhat feeds\b|\bwhat do you (?:read|learn from)\b|\bhow do you (?:know|learn) (?:all )?(?:this|that|these|things|so much)\b|\bwhere do you (?:get|learn|read)\b|\b(?:what|which|show|list)\b.*\bsources?\b/;
const Q_FILES = /\b(?:what|which|show|list|where|how many|any)\b.*\b(?:files?|documents?|docs|attachments?|attached|pdfs?|uploads?|uploaded)\b/;
const Q_INTS = /\b(?:what|which|show|list|where|how many|is|are|any)\b.*\b(?:integrations?|connections?|connected|slack|meta ads|notion|google drive|drive|discord|tiktok|youtube|whatsapp|github)\b|^connect\b/;
const Q_REFS = /\b(?:what|which|show|list|where|how many|any)\b.*\b(?:references?|characters?|styles?|voices?|products?)\b/;
const Q_RULES = /\b(?:what|which|show|list|how many|any)\b.*\brules?\b/;
const OPEN_RE = /^(?:open|show|go to|take me to)(?: me)?(?: the| my| our| your)? (?:memory|context|knowledge)\b/;
const CHANGE_RE = /^(?:change|update|rewrite|reword|correct) (?:it|that|this)(?: one| line)? to[:\s]+(.{4,})$|^(?:it|that|this) should (?:say|read|be)[:\s]+(.{4,})$|^(?:actually|no),? (?:it'?s|it is|make it)[:\s]+(.{4,})$/i;
const MOVE_RE = /\b(?:make|keep|hold|apply|move|use) (?:it|that|this)\b.*\b(?:only )?(?:for|to|in|on)\b\s+(.+)$|^(?:that'?s|it'?s) (?:only|just) for\s+(.+)$/i;
/** a line typed on Memory's page that tells and does not ask */
const ASKS_RE = /\?\s*$|^(?:what|which|who|whom|whose|why|where|when|how|do|does|did|is|are|was|were|can|could|would|should|will|show|list|tell|give|find|search|open|go|update|forget|remove|delete|connect|add|upload|undo|change|move|make|create|generate|write|draft|send|publish|hi|hey|hello|thanks|thank|ok|okay|yes|no)\b/;

function daysIn(L: string): { days: number; said: string } | undefined {
  const m = /\b(?:last|past|previous)\s+(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|couple of|few)?\s*(day|week|month|quarter|year)s?\b/.exec(L);
  if (m) {
    const w = m[1];
    const n = !w ? 1 : /^\d/.test(w) ? Number(w) : w === 'a' || w === 'an' ? 1 : w === 'couple of' ? 2 : w === 'few' ? 3 : NUMW.indexOf(w);
    const unit = { day: 1, week: 7, month: 30, quarter: 91, year: 365 }[m[2] as 'day' | 'week' | 'month' | 'quarter' | 'year'];
    return { days: n * unit, said: `over the last ${n === 1 ? '' : `${w} `}${m[2]}${n === 1 ? '' : 's'}` };
  }
  if (/\btoday\b/.test(L)) return { days: 1, said: 'today' };
  if (/\bthis week\b/.test(L)) return { days: 7, said: 'this week' };
  if (/\bthis month\b/.test(L)) return { days: 30, said: 'this month' };
  if (/\bthis quarter\b/.test(L)) return { days: 91, said: 'this quarter' };
  if (/\bthis year\b/.test(L)) return { days: 365, said: 'this year' };
  if (/\b(recently|lately)\b/.test(L)) return { days: 30, said: 'over the last month' };
  return undefined;
}
function fromIn(L: string): { from: string; said: string } | undefined {
  const int = INTEGRATIONS.find((i) => new RegExp(`\\b${i.id === 'drive' ? '(?:google )?drive' : i.id}\\b`).test(L));
  if (int) return { from: int.id, said: int.name };
  if (/\b(feedback|comments?|notes|reviews?)\b/.test(L)) return { from: 'feedback', said: 'feedback' };
  if (/\b(campaigns?|ads?|ad account|paid)\b/.test(L)) return { from: 'campaigns', said: 'campaigns' };
  if (/\b(documents?|docs?|files?|brand book|pdfs?)\b/.test(L)) return { from: 'docs', said: 'documents' };
  if (/\b(conversations?|chats?|meetings?)\b/.test(L)) return { from: 'talks', said: 'conversations' };
  if (/\b(renders?|approved (?:videos|cuts)|versions?)\b/.test(L)) return { from: 'renders', said: 'renders' };
  return undefined;
}
function whoIn(L: string, s: State): { who: string; said: string } | undefined {
  if (/\b(clients?|customers?)\b/.test(L)) return { who: 'client', said: 'the client' };
  const p = s.people.find((x) => x.id !== 'ava' && x.id !== 'claude' && x.short.length > 2 && new RegExp(`\\b${x.short.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(L));
  return p ? { who: p.id, said: p.short } : undefined;
}

/** the level a question is about: one it names, the page it was asked on, the project it was asked in, else everything */
function where(a: MemAsk, k: MemKit, s: State): { level: Level; missing: boolean } {
  const L = a.lower;
  const project = k.project(L);
  if (project) return { level: { kind: 'project', id: project.id }, missing: false };
  const folder = sel.folders(s).find((f) => f.name.length > 3 && L.includes(f.name.toLowerCase()));
  if (folder) return { level: { kind: 'folder', id: folder.id }, missing: false };
  const page = a.place?.kind === 'memory' ? levelOfKey(s, a.place.key) : undefined;
  if (a.here && !(page && page.kind === 'project')) return { level: { kind: 'project', id: a.here.id }, missing: false };
  const points = /\b(?:this|the|current|that) (?:project|video|lesson|cut|edit)\b/.test(L);
  if (page) return { level: page, missing: points && page.kind !== 'project' };
  return { level: { kind: 'org' }, missing: points };
}
const forWhere = (s: State, l: Level) => (l.kind === 'org' ? '' : ` for ${levelName(s, l)}`);
const idOf = (l: Level) => (l.kind === 'org' ? undefined : l.id);

async function tell(a: MemAsk, k: MemKit, s: State, level: Level, text: string, items: Fact[], o: { n?: number; to?: string; sug?: string[]; link?: AvaMessage['link'] } = {}) {
  await k.say(text);
  const key = levelKey(s, level);
  if (items.length) k.show({ k: 'memory', key, items: items.map((f) => ({ id: f.id, text: f.text })), ...(o.to && (o.n ?? 0) > items.length ? { more: { n: o.n!, to: o.to } } : {}) });
  if (items.length) shown.set(a.thread, { key, ids: items.map((f) => f.id) });
  k.finish({ suggestions: o.sug, link: o.link });
}

/** the line a follow-up means: the one its words fit best among what is known here, else the one just shown */
function meant(s: State, a: MemAsk, all: Fact[], words: string): Fact[] {
  const toks = words.toLowerCase().split(/[^a-z0-9$%]+/).filter((w) => w.length > 2 && !/^(?:the|that|this|rule|line|one|about|says?|saying|you|your|think|know|believe|from|memory|what|why|does|did|come|said|who|where|how|not|any|more|anymore|please|and|for|with|our|are|was|its|it's)$/.test(w));
  const last = shown.get(a.thread);
  if (!toks.length) return last ? last.ids.map((id) => all.find((f) => f.id === id)).filter((f): f is Fact => !!f) : [];
  const scored = all.map((f) => { const t = f.text.toLowerCase(); return { f, n: toks.filter((w) => t.includes(w)).length }; }).filter((x) => x.n >= Math.max(1, Math.ceil(toks.length * 0.6)));
  if (!scored.length) return [];
  const best = Math.max(...scored.map((x) => x.n));
  const top = scored.filter((x) => x.n === best).map((x) => x.f);
  const pool = last ? top.filter((f) => last.ids.includes(f.id)) : [];
  return distinct(ranked(s, levelOfKey(s, last?.key ?? ''), pool.length ? pool : top), 4);
}

function cameFrom(s: State, f: Fact): string {
  const who = f.src.who ? sel.person(s, f.src.who).short : '';
  const quote = f.src.quote ? ` “${f.src.quote.replace(/\s+/g, ' ').trim()}”` : '';
  const day = f.at ? new Date(f.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  const at = f.level.kind === 'org' ? '' : ` on ${levelName(s, f.level)}`;
  if (f.origin === 'rules') return f.level.kind === 'org' ? 'It is written in the organization’s own rules.' : `It is written for ${levelName(s, f.level)}.`;
  if (f.origin === 'comments') return `${who || 'Someone'} said it in a comment${at}${day ? `, ${day}` : ''}.${quote}`;
  if (f.origin === 'renders') return `I saw it in a render${at}${day ? `, ${day}` : ''}.`;
  if (f.origin === 'talks') return `${who ? `${who} said it` : 'It came up'} in a conversation${at}${day ? `, ${day}` : ''}.${quote}`;
  if (f.origin === 'docs') return `It is from ${f.src.doc ?? 'a document'}${who ? `, added by ${who}` : ''}.`;
  const int = INTEGRATIONS.find((i) => i.id === f.origin);
  return `${who || 'Someone'} said it in ${int?.name ?? 'a connected place'}${f.src.channel ? ` ${f.src.channel}` : ''}${day ? `, ${day}` : ''}.${quote}`;
}

const sentence = (raw: string) => {
  const t = raw.trim().replace(/\s+/g, ' ').replace(/^["“]|["”]$/g, '').replace(/[.!\s]+$/, '');
  return t ? `${cap(t)}.` : '';
};

/* ---------- the plans ---------- */

async function teach(a: MemAsk, k: MemKit, s: State, raw: string): Promise<boolean> {
  let said = raw;
  let level = where(a, k, s).level;
  // "… for this project only", "… for everything": where it holds is not part of what it says
  const scope = /\s*[,;]?\s*\b(?:only )?(?:for|in|on|across) (everything|every project|all projects|the whole (?:organi[sz]ation|team)|this project|this folder|this video)(?: only)?[.!]*$/i.exec(said);
  if (scope) {
    said = said.slice(0, scope.index);
    if (/^(?:everything|every|all|the whole)/i.test(scope[1])) level = { kind: 'org' };
  }
  const text = sentence(said);
  if (text.split(' ').length < 2) return false;
  const key = levelKey(s, level);
  const all = factsAt(s, level);
  const same = all.find((f) => f.real && shape(f.text) === shape(text));
  if (same && same.text.toLowerCase() === text.toLowerCase()) { await tell(a, k, s, level, 'That is already in memory.', [same]); return true; }
  if (same) {
    const before = same.text;
    const id = rewrite(same, text);
    if (!id) return false;
    k.undo('Memory', () => { const f = factsAt(getState(), level).find((x) => x.id === id); if (f) rewrite(f, before); });
    await k.say('Changed.');
    k.show({ k: 'memory', key, items: [{ id, text, before }] });
    shown.set(a.thread, { key, ids: [id] });
    k.finish({ suggestions: ['Undo that'] });
    return true;
  }
  const id = actions.addContext(key, { text, source: 'chat', chatKey: a.thread });
  if (!id) return false;
  k.undo('Memory', () => { actions.removeContext(key, id); });
  await k.say(`Saved. It holds for ${level.kind === 'org' ? 'everything' : levelName(s, level)}.`);
  k.show({ k: 'memory', key, items: [{ id: `${key}:${id}`, text }] });
  shown.set(a.thread, { key, ids: [`${key}:${id}`] });
  k.finish({ suggestions: ['Undo that'] });
  return true;
}

async function forgetIt(a: MemAsk, k: MemKit, s: State, words: string): Promise<boolean> {
  const last = shown.get(a.thread);
  const level = last ? levelOfKey(s, last.key) : where(a, k, s).level;
  const all = factsAt(s, level);
  const hits = meant(s, a, all, words);
  if (!hits.length) { await k.say('Nothing in memory says that. Tell me the words of the line, or open it in Memory and choose Forget.'); k.finish({ link: { label: 'Open Memory', to: routes.context(idOf(level)) } }); return true; }
  if (hits.length > 1) { await tell(a, k, s, level, 'Which one? Open it and choose Forget.', hits); return true; }
  const f = hits[0];
  const back = forget(f);
  if (!back) return false;
  k.undo('Memory', back);
  await k.say('Forgotten.');
  k.show({ k: 'memory', key: levelKey(s, level), items: [{ id: f.id, text: f.text, gone: true }] });
  shown.delete(a.thread);
  k.finish({ suggestions: ['Undo that'] });
  return true;
}

/** "Update our editing preferences based on the latest approved videos": watch them, say what they share, write it */
async function fromApproved(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level } = where(a, k, s);
  const ar = areaIn(a.lower.replace(/\bapproved\b.*$/, ''));
  const key = levelKey(s, level);
  const inLevel = sel.projects(s).filter((p) => level.kind === 'org' || (level.kind === 'folder' ? p.folderId === level.id : p.id === level.id));
  const ids = new Set<string>();
  inLevel.forEach((p) => { if (p.approvedVersionId) ids.add(p.approvedVersionId); s.timelines.filter((t) => t.projectId === p.id && t.approvedVersionId).forEach((t) => ids.add(t.approvedVersionId!)); });
  const approved = s.versions.filter((v) => ids.has(v.id)).sort((x, y) => y.createdAt.localeCompare(x.createdAt)).slice(0, 4);
  const all = factsAt(s, level);
  const what = ar ? areaName(ar) : 'Memory';
  if (!approved.length) {
    await tell(a, k, s, level, `Nothing is approved${forWhere(s, level)} yet, so there is nothing new to learn from. ${ar ? `${what} stands as it is:` : 'What I hold stands as it is:'}`, distinct(ranked(s, level, narrow(s, all, { area: ar, written: true })), 3));
    return true;
  }
  const titleOf = (v: Version) => sel.project(s, v.projectId)?.title ?? 'a video';
  await k.step('library', `Watching ${approved.length === 1 ? 'the approved video' : `${NUMW[approved.length]} approved videos`}`, `Watched ${list(approved.map((v) => `${titleOf(v)} v${v.n}`))}`, { media: approved.map((v) => v.poster), ms: 900 + approved.length * 260 });
  const pids = new Set(approved.map((v) => v.projectId));
  const every = level.kind === 'org' ? 'every video' : level.kind === 'folder' ? `every video in ${levelName(s, level)}` : '';
  const general = (f: Fact) => { const t = f.level.kind === 'project' ? sel.project(s, f.level.id)?.title : undefined; return cap(t && every ? f.text.split(t).join(every) : f.text); };
  const seen = all.filter((f) => !f.real && f.level.kind === 'project' && pids.has(f.level.id) && (!ar || areaOf(f) === ar) && (f.origin === 'renders' || f.origin === 'comments')).sort((x, y) => y.weight - x.weight);
  const written = all.filter((f) => f.real && f.key === key);
  const items: { id: string; text: string; before?: string }[] = [];
  const undo: (() => void)[] = [];
  let changed = 0; let added = 0;
  const put = (text: string, versionId: string, like?: (f: Fact) => boolean) => {
    const same = written.find((w) => (like ? like(w) : shape(w.text) === shape(text)));
    if (same && same.text === text) return;
    if (same) {
      if (changed >= 2) return;
      const before = same.text;
      const id = rewrite(same, text);
      if (!id) return;
      changed++;
      items.push({ id, text, before });
      undo.push(() => { const f = factsAt(getState(), level).find((x) => x.id === id); if (f) rewrite(f, before); });
    } else {
      if (added >= 2 || items.some((i) => shape(i.text) === shape(text))) return;
      const id = actions.addContext(key, { text, source: 'ava', versionId });
      if (!id) return;
      added++;
      items.push({ id: `${key}:${id}`, text });
      undo.push(() => { actions.removeContext(key, id); });
    }
  };
  if (!ar || ar === 'editing') {
    const secs = approved.map((v) => Math.round(v.duration)).sort((x, y) => x - y);
    const lo = secs[0]; const hi = secs[secs.length - 1];
    put(`Approved videos${every && level.kind === 'folder' ? ` in ${levelName(s, level)}` : ''} run ${lo === hi ? lo : `${lo} to ${hi}`} seconds.`, approved[0].id, (w) => /^approved videos\b.*\brun\b/i.test(w.text));
  }
  for (const f of seen) { if (added >= 2 && changed >= 1) break; put(general(f), approved.find((v) => f.level.kind === 'project' && v.projectId === f.level.id)?.id ?? approved[0].id); }
  if (!items.length) {
    await tell(a, k, s, level, `The approved ${approved.length === 1 ? 'video says' : 'videos say'} what ${ar ? what : 'I hold'} already says. Nothing to change.`, distinct(ranked(s, level, narrow(s, all, { area: ar, written: true })), 3));
    return true;
  }
  k.undo('Memory', () => { [...undo].reverse().forEach((f) => f()); });
  const parts = [changed ? `${NUMW[changed]} ${changed === 1 ? 'line' : 'lines'} changed` : '', added ? `${NUMW[added]} ${added === 1 ? 'is' : 'are'} new` : ''].filter(Boolean);
  await k.say(`Updated ${what}${forWhere(s, level)} from ${approved.length === 1 ? 'the approved video' : `the ${NUMW[approved.length]} approved videos`}: ${list(parts)}.`);
  k.show({ k: 'memory', key, items });
  shown.set(a.thread, { key, ids: items.map((i) => i.id) });
  k.finish({ suggestions: ['Undo that'] });
  return true;
}

async function learned(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const L = a.lower;
  const { level } = where(a, k, s);
  const all = factsAt(s, level);
  const win = daysIn(L) ?? (/\bnew\b|\bchanged\b/.test(L) ? { days: 7, said: 'this week' } : { days: 30, said: 'over the last month' });
  const from = fromIn(L);
  const who = whoIn(L, s);
  const ar = who?.who === 'client' ? undefined : areaIn(L);
  let n: Narrow = { days: win.days, from: from?.from, who: who?.who, area: ar };
  let found = narrow(s, all, n);
  if (!found.length && n.from && n.who) { n = { ...n, from: undefined }; found = narrow(s, all, n); }
  await k.step('library', `Reading what came in ${win.said.replace(/^over /, '')}`, `Read ${n1(found.length)} ${found.length === 1 ? 'line' : 'lines'}${from && n.from ? ` of ${from.said}` : ''}`, { ms: 620 });
  if (!found.length) {
    const held = narrow(s, all, { ...n, days: undefined });
    await tell(a, k, s, level, `Nothing new${who ? ` from ${who.said}` : ''} ${win.said}.${held.length ? ' What I already hold:' : ''}`, distinct(ranked(s, level, held), 4), { n: held.length, to: narrowTo(idOf(level), { ...n, days: undefined }) });
    return true;
  }
  const by = AREAS.map((x) => ({ id: x.id, n: found.filter((f) => areaOf(f) === x.id).length })).filter((x) => x.n).sort((x, y) => y.n - x.n);
  const about = !ar && by.length > 1 ? `, most about ${list(by.slice(0, 2).map((x) => AREA_SAID[x.id]))}` : '';
  const subject = who ? (n.from === 'feedback' ? `${who.said === 'the client' ? 'the client’s' : `${who.said}’s`} feedback taught me` : `${who.said} taught me`) : from && n.from ? `${from.said} taught me` : 'I learned';
  await tell(a, k, s, level, `${cap(win.said)}, ${subject} ${n1(found.length)} ${things(found.length)}${forWhere(s, level)}${about}. These weigh most:`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), n) });
  return true;
}

/** the projects a question most likely means: the ones inside the level it was asked at, the ones waiting first */
const near = (s: State, level: Level) => [...sel.needsMe(s), ...sel.projects(s)]
  .filter((p, i, xs) => xs.findIndex((x) => x.id === p.id) === i && (level.kind !== 'folder' || p.folderId === level.id)).slice(0, 3);
async function whichProject(k: MemKit, s: State, ask: (title: string) => string) {
  await k.say('Which project?');
  k.finish({ suggestions: near(s, { kind: 'org' }).map((p) => ask(p.title)) });
}
/** "this project" said on Memory's page above any project: answer for the page, and offer the projects inside it */
const pageOf = (a: MemAsk) => a.place?.kind === 'memory';

async function applies(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const L = a.lower;
  const { level, missing } = where(a, k, s);
  if (missing && !pageOf(a)) { await whichProject(k, s, (t) => `What guidelines are influencing ${t}?`); return true; }
  const sug = missing ? near(s, level).map((p) => `What guidelines are influencing ${p.title}?`) : undefined;
  const all = factsAt(s, level);
  const creative = /\bcreative\b/.test(L);
  const ar = creative ? undefined : areaIn(L.replace(/\b(?:this|the) (?:project|video)\b/g, ''));
  const isHead = (f: Fact) => !!f.real && f.real.inst === 0 && !f.real.entryId;
  const written = narrow(s, all, { written: true, area: ar }).filter((f) => !creative || (!isHead(f) && !['results', 'team'].includes(areaOf(f))));
  const way = chain(s, level);
  const counts = [...way].reverse().map((l) => ({ l, n: written.filter((f) => sameLevel(f.level, l)).length })).filter((x) => x.n);
  const split = level.kind === 'org' ? '' : `: ${list(counts.map((x) => (sameLevel(x.l, level) ? `${NUMW[x.n] ?? x.n} of its own` : x.l.kind === 'org' ? `${NUMW[x.n] ?? x.n} that hold for everything` : `${NUMW[x.n] ?? x.n} from ${levelName(s, x.l)}`)))}`;
  const one = written.length === 1;
  const kind = creative ? (one ? 'creative guideline' : 'creative guidelines') : `${one ? 'rule' : 'rules'}${ar ? ` about ${AREA_SAID[ar]}` : ''}`;
  const text = level.kind === 'org'
    ? `${cap(String(NUMW[written.length] ?? n1(written.length)))} ${kind} ${one ? 'holds' : 'hold'} for everything. These decide most:`
    : `${levelName(s, level)} is shaped by ${NUMW[written.length] ?? n1(written.length)} ${kind}${split}. These decide most:`;
  await tell(a, k, s, level, text, distinct(ranked(s, level, written), 6), { n: written.length, to: narrowTo(idOf(level), { written: true, area: ar }), sug });
  return true;
}

async function considering(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level, missing } = where(a, k, s);
  if (missing && !pageOf(a)) { await whichProject(k, s, (t) => `What from past campaigns are you considering for ${t}?`); return true; }
  const sug = missing ? near(s, level).map((p) => `What from past campaigns are you considering for ${p.title}?`) : undefined;
  const all = factsAt(s, level);
  const from = fromIn(a.lower) ?? { from: 'campaigns', said: 'campaigns' };
  const n: Narrow = { from: from.from };
  const found = narrow(s, all, n);
  const ads = INTEGRATIONS.filter((i) => ['meta', 'tiktok', 'youtube'].includes(i.id) && isConnected(s, i.id)).map((i) => i.name);
  if (!found.length) { await k.say(`Nothing from past ${from.said} is in memory${forWhere(s, level)} yet.`); k.finish({ link: { label: 'Open Integrations', to: '/memory?view=integrations' } }); return true; }
  await tell(a, k, s, level, `From past ${from.said} I keep ${n1(found.length)} findings in mind${forWhere(s, level)}${from.from === 'campaigns' && ads.length ? `, read from ${list(ads)} and from how each video did` : ''}. These weigh most:`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), n), sug });
  return true;
}

async function knows(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const L = a.lower;
  const { level, missing } = where(a, k, s);
  if (missing && !pageOf(a)) { await whichProject(k, s, (t) => `What do you know about ${t}?`); return true; }
  const all = factsAt(s, level);
  const m = /\b(?:about|regarding|around|on)\s+(.+?)[?.!\s]*$/.exec(L);
  let subject = (m?.[1] ?? '').replace(/\b(?:our|the|my|this|that|these|those|your|a|an|all|us|we|project|projects|videos?|organi[sz]ation|everything|here)\b/g, ' ');
  const named = level.kind === 'org' ? '' : levelName(s, level).toLowerCase();
  if (named) subject = subject.split(named).join(' ');
  subject = subject.replace(/\s+/g, ' ').trim();
  const ar = areaIn(subject || L.replace(/\bwhat (?:do|does|did) (?:you|ava) (?:know|remember)\b/, ''));
  const who = whoIn(subject || L, s);
  if (who) {
    const found = narrow(s, all, { who: who.who });
    await tell(a, k, s, level, found.length ? `${cap(who.said)} taught me ${n1(found.length)} ${things(found.length)}${forWhere(s, level)}. These weigh most:` : `Nothing in memory comes from ${who.said} yet.`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), { who: who.who }) });
    return true;
  }
  if (subject && !ar) {
    const words = subject.split(' ').filter((w) => w.length > 2).slice(0, 4);
    let q = words.join(' ');
    let found = narrow(s, all, { q });
    if (!found.length && words.length > 1) { q = [...words].sort((x, y) => y.length - x.length)[0]; found = narrow(s, all, { q }); }
    if (found.length) { await tell(a, k, s, level, `${n1(found.length)} ${found.length === 1 ? 'line mentions' : 'lines mention'} ${q}${forWhere(s, level)}. The strongest:`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), { q }) }); return true; }
    await k.say(`Nothing in memory mentions ${subject} yet. Tell me what should hold and I will keep it.`);
    k.finish({});
    return true;
  }
  if (ar) {
    const found = narrow(s, all, { area: ar });
    await tell(a, k, s, level, `${areaName(ar)}${forWhere(s, level)}: ${n1(found.length)} lines. These carry most:`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), { area: ar }) });
    return true;
  }
  const d = dial(s, level, all);
  const lines = [d.head, ...d.arcs.map((x) => x.lead)].filter((f): f is Fact => !!f);
  await tell(a, k, s, level, `I keep ${n1(all.length)} things in mind${forWhere(s, level)}, from ${fedBy(s, level, all)}. In short:`, lines, { link: a.place?.kind === 'memory' ? undefined : { label: 'Open Memory', to: routes.context(idOf(level)) } });
  return true;
}

async function why(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const last = shown.get(a.thread);
  const level = last ? levelOfKey(s, last.key) : where(a, k, s).level;
  const all = factsAt(s, level);
  const hits = meant(s, a, all, a.lower.replace(Q_WHY, ''));
  if (!hits.length) return false;
  const f = hits[0];
  await tell(a, k, s, level, cameFrom(s, f), [f]);
  return true;
}

/* ---------- what feeds Memory: the same five things its page names ---------- */
const memTo = (level: Level, q: string) => `/memory?${level.kind === 'org' ? '' : `in=${level.id}&`}${q}`;
function fed(s: State, level: Level, all: Fact[]) {
  const on = INTEGRATIONS.filter((i) => isConnected(s, i.id));
  return {
    rules: all.filter(isRule).length,
    comments: all.filter((f) => f.origin === 'comments').length,
    talks: all.filter((f) => f.origin === 'talks').length,
    renders: all.filter((f) => f.origin === 'renders').length,
    files: docsAt(s, level, all),
    on,
    refs: referencesAt(s, level),
  };
}
const count = (n: number, one: string, many = `${one}s`) => `${n1(n)} ${n === 1 ? one : many}`;
/** "28 rules, 58 files, Slack and Meta Ads, 27 references, and your own comments, chats and renders" */
function fedBy(s: State, level: Level, all: Fact[]): string {
  const f = fed(s, level, all);
  const parts = [
    f.rules ? count(f.rules, 'rule') : '',
    f.files.length ? count(f.files.length, 'file') : '',
    f.on.length ? list(f.on.map((i) => i.name)) : '',
    f.refs.length ? count(f.refs.length, 'reference') : '',
  ].filter(Boolean);
  const work = [f.comments ? 'comments' : '', f.talks ? 'chats' : '', f.renders ? 'renders' : ''].filter(Boolean);
  const mine = work.length ? `your own ${list(work)}` : '';
  return parts.length && mine ? `${parts.join(', ')}, and ${mine}` : parts.length ? list(parts) : mine || 'nothing yet';
}

async function sources(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level } = where(a, k, s);
  const all = factsAt(s, level);
  const f = fed(s, level, all);
  const work = [f.comments ? count(f.comments, 'comment') : '', f.talks ? count(f.talks, 'chat') : '', f.renders ? count(f.renders, 'render') : ''].filter(Boolean);
  const parts = [
    f.rules ? `${count(f.rules, 'rule')} people wrote` : '',
    work.length ? `your own work (${list(work)})` : '',
    f.files.length ? count(f.files.length, 'file') : '',
    f.on.length ? list(f.on.map((i) => i.name)) : '',
    f.refs.length ? `${count(f.refs.length, 'reference')} from the Library` : '',
  ].filter(Boolean);
  if (!parts.length) { await k.say(`Nothing feeds Memory${forWhere(s, level)} yet. Tell me a rule, drop a file on Memory, or connect a place I should read.`); k.finish({ link: { label: 'Open Integrations', to: memTo(level, 'view=integrations') } }); return true; }
  await k.say(`What I know${forWhere(s, level)} comes from ${NUMW[parts.length] ?? parts.length} ${parts.length === 1 ? 'place' : 'places'}: ${list(parts)}.`);
  k.finish({ suggestions: [f.files.length ? 'What files have you read?' : '', 'Which integrations are connected?', f.rules ? 'Show me the rules' : ''].filter(Boolean).slice(0, 3), link: a.place?.kind === 'memory' ? undefined : { label: 'Open Memory', to: routes.context(idOf(level)) } });
  return true;
}

async function files(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level } = where(a, k, s);
  const all = factsAt(s, level);
  const docs = docsAt(s, level, all);
  if (!docs.length) { await k.say(`No files have been given${forWhere(s, level)} yet. Drop one anywhere on Memory and I will read it.`); k.finish({ link: { label: 'Open Files', to: memTo(level, 'view=files') } }); return true; }
  const by = new Map<string, number>();
  docs.forEach((d) => by.set(d.name, (by.get(d.name) ?? 0) + d.n));
  const most = [...by.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).filter(([, n]) => n > 0);
  const kept = docs.reduce((n, d) => n + d.n, 0);
  await k.say(`I have read ${count(docs.length, 'file')}${forWhere(s, level)} and kept ${count(kept, 'line')} from them.${most.length ? ` I draw most on ${list(most.map(([name]) => name))}.` : ''}`);
  k.finish({ link: { label: 'Open Files', to: memTo(level, 'view=files') } });
  return true;
}

async function ints(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level } = where(a, k, s);
  const all = factsAt(s, level);
  const L = a.lower;
  const one = INTEGRATIONS.find((i) => new RegExp(`\\b${i.id === 'drive' ? '(?:google )?drive' : i.id === 'meta' ? 'meta(?: ads)?|facebook|instagram' : i.id === 'tiktok' ? 'tiktok(?: ads)?' : i.id}\\b`).test(L));
  if (one) {
    const on = isConnected(s, one.id);
    const places = placesOf(s, one.id).slice(0, 3);
    const n = all.filter((f) => f.origin === one.id).length;
    await k.say(on
      ? `${one.name} is connected.${places.length ? ` I read ${list(places)}.` : ''}${n ? ` ${cap(count(n, 'line'))} in memory${forWhere(s, level)} ${n === 1 ? 'comes' : 'come'} from it.` : ''}`
      : `${one.name} is not connected yet.`);
    k.finish({ link: { label: on ? `Open ${one.name}` : `Connect ${one.name}`, to: `/memory?at=${one.id}` } });
    return true;
  }
  const on = INTEGRATIONS.filter((i) => isConnected(s, i.id));
  const off = INTEGRATIONS.filter((i) => !isConnected(s, i.id));
  const read = on.map((i) => { const places = placesOf(s, i.id).slice(0, 3); return places.length ? `from ${i.name} I read ${list(places)}` : ''; }).filter(Boolean);
  await k.say(on.length
    ? `${list(on.map((i) => i.name))} ${on.length === 1 ? 'is' : 'are'} connected${read.length ? `: ${read.join('; ')}` : ''}.${off.length ? ` Not connected: ${list(off.map((i) => i.name))}.` : ''}`
    : `Nothing is connected yet. I can read ${list(off.map((i) => i.name))}.`);
  k.finish({ link: { label: 'Open Integrations', to: memTo(level, 'view=integrations') } });
  return true;
}

async function references(a: MemAsk, k: MemKit, s: State): Promise<boolean> {
  const { level } = where(a, k, s);
  const refs = referencesAt(s, level);
  if (!refs.length) { await k.say(`No references from the Library are in use${forWhere(s, level)} yet.`); k.finish({ link: { label: 'Open References', to: memTo(level, 'view=references') } }); return true; }
  const KIND: [string, string, string][] = [['brand', 'brand reference', 'brand references'], ['character', 'character', 'characters'], ['product', 'product', 'products'], ['style', 'style', 'styles'], ['voice', 'voice', 'voices']];
  const one = KIND.find(([, x, y]) => new RegExp(`\\b(?:${x}|${y})\\b`).test(a.lower) && x !== 'brand reference');
  if (one) {
    const mine = refs.filter((r) => r.kind === one[0]);
    await k.say(mine.length ? `${cap(count(mine.length, one[1], one[2]))}${forWhere(s, level)}: ${list(mine.slice(0, 8).map((r) => r.name))}${mine.length > 8 ? ` and ${mine.length - 8} more` : ''}.` : `No ${one[2]} are in use${forWhere(s, level)} yet.`);
    k.finish({ link: { label: 'Open References', to: memTo(level, 'view=references') } });
    return true;
  }
  const parts = KIND.map(([id, x, y]) => { const n = refs.filter((r) => r.kind === id).length; return n ? count(n, x, y) : ''; }).filter(Boolean);
  await k.say(`${cap(count(refs.length, 'reference'))} from the Library ${refs.length === 1 ? 'holds' : 'hold'}${forWhere(s, level)}: ${list(parts)}.`);
  k.finish({ link: { label: 'Open References', to: memTo(level, 'view=references') } });
  return true;
}

export async function memoryPlan(a: MemAsk, k: MemKit): Promise<boolean> {
  if (a.client) return false;
  const s = getState();
  const L = a.lower;
  const onPage = a.place?.kind === 'memory';
  const after = shown.has(a.thread);
  if (UPDATE_RE.test(L)) return fromApproved(a, k, s);
  const t = TEACH_RE.exec(a.text.trim());
  if (t && !/^(?:to|me to)\b/i.test(t[1])) return teach(a, k, s, t[1]);
  const fg = FORGET_RE.exec(a.text.trim());
  if (fg && (onPage || after || /\b(rule|memory|guideline|preference|line about|what you know|you learned)\b/.test(L))) {
    const words = (fg[1] ?? fg[2] ?? '').replace(/^(?:that|this|it|the (?:rule|line|one)|what you know)\b/i, '').replace(/^\s*(?:about|that says|saying|:)\s*/i, '');
    return forgetIt(a, k, s, words);
  }
  if (after || onPage) {
    const ch = CHANGE_RE.exec(a.text.trim());
    const last = shown.get(a.thread);
    if (ch && last) {
      const level = levelOfKey(s, last.key);
      const f = factsAt(s, level).find((x) => x.id === last.ids[0]);
      const text = sentence(ch[1] ?? ch[2] ?? ch[3] ?? '');
      if (f && text) {
        const before = f.text;
        const id = rewrite(f, text);
        if (id) {
          k.undo('Memory', () => { const now = factsAt(getState(), level).find((x) => x.id === id); if (now) rewrite(now, before); });
          await k.say('Changed.');
          k.show({ k: 'memory', key: last.key, items: [{ id, text, before }] });
          shown.set(a.thread, { key: last.key, ids: [id] });
          k.finish({ suggestions: ['Undo that'] });
          return true;
        }
      }
    }
    const mv = MOVE_RE.exec(L);
    if (mv && last) {
      const level = levelOfKey(s, last.key);
      const f = factsAt(s, level).find((x) => x.id === last.ids[0]);
      const said = mv[1] ?? mv[2] ?? '';
      const p = k.project(said);
      const folder = sel.folders(s).find((x) => said.includes(x.name.toLowerCase()));
      const to: Level | undefined = /\b(everything|everyone|every project|all projects|the (?:whole )?organi[sz]ation)\b/.test(said) ? { kind: 'org' } : p ? { kind: 'project', id: p.id } : folder ? { kind: 'folder', id: folder.id } : /\bthis project\b/.test(said) && a.here ? { kind: 'project', id: a.here.id } : undefined;
      if (f && to) {
        const done = holdFor(f, to);
        if (done) {
          k.undo('Memory', done.undo);
          await k.say(`It holds for ${to.kind === 'org' ? 'everything' : levelName(s, to)} now.`);
          k.show({ k: 'memory', key: levelKey(s, to), items: [{ id: done.id, text: f.text }] });
          shown.set(a.thread, { key: levelKey(s, to), ids: [done.id] });
          k.finish({ suggestions: ['Undo that'] });
          return true;
        }
      }
    }
    if (Q_WHY.test(L) && await why(a, k, s)) return true;
  }
  if (Q_LEARN.test(L)) return learned(a, k, s);
  if (Q_CONSIDER.test(L)) return considering(a, k, s);
  // what feeds Memory, by the names its page uses
  const mine = onPage || ABOUT_ME.test(L);
  if (mine && Q_INTS.test(L)) return ints(a, k, s);
  if (mine && Q_FILES.test(L)) return files(a, k, s);
  if (mine && Q_REFS.test(L) && !/\b(?:guidelines?|rules?)\b/.test(L)) return references(a, k, s);
  if (Q_APPLY.test(L) || (onPage && Q_RULES.test(L))) return applies(a, k, s);
  if (Q_KNOW.test(L)) return knows(a, k, s);
  if (Q_SOURCES.test(L) || (mine && Q_FROM.test(L))) return sources(a, k, s);
  if (OPEN_RE.test(L)) { const { level } = where(a, k, s); await k.say(`Here is Memory${forWhere(s, level)}.`); k.finish({ link: { label: 'Open Memory', to: routes.context(idOf(level)) } }); return true; }
  if (onPage && ASKS_RE.test(L) && (whoIn(L, s) || areaIn(L)) && /^(?:what|which|who|how|show|list|tell|anything|do|does|is|are)\b|\?\s*$/.test(L)) return knows(a, k, s);
  // "find captions", "search for plus tax": look it up wherever it is asked about Memory
  const look = /^(?:find|search(?: for)?|look (?:for|up))\s+(.{2,})$/i.exec(a.text.trim());
  if (look && (onPage || ABOUT_ME.test(L))) return find(a, k, s, look[1]);
  // on Memory's own page a plain statement is something to keep, and a word or two is something to look for
  const words = L.split(/\s+/).filter(Boolean);
  const states = /\b(?:is|are|was|were|be|must|should|always|never|no|not|don'?t|use|uses|keep|keeps|avoid|avoids|prefers?|needs?|wants?|runs?|ends?|starts?|opens?|stays?|goes|go)\b/.test(L);
  if (onPage && !ASKS_RE.test(L) && (words.length >= 4 || (words.length === 3 && states))) return teach(a, k, s, a.text);
  if (onPage && !ASKS_RE.test(L) && words.length >= 1 && words.length <= 3) return find(a, k, s, a.text);
  return false;
}

/** a word or two: every line that holds them, the strongest first, and the files named so */
async function find(a: MemAsk, k: MemKit, s: State, text: string): Promise<boolean> {
  const { level } = where(a, k, s);
  const all = factsAt(s, level);
  const q = text.trim().replace(/[.?!]+$/, '').replace(/^["“'‘]+|["”'’]+$/g, '').replace(/^(?:anything |something )?(?:about|on)\s+/i, '').trim();
  if (q.length < 2) return false;
  const found = narrow(s, all, { q });
  const named = docsAt(s, level, all).filter((d) => d.name.toLowerCase().includes(q.toLowerCase()));
  if (!found.length) {
    if (named.length) { await k.say(`No line holds “${q}”, but ${named.length === 1 ? `a file is named so: ${named[0].name}` : `${NUMW[named.length] ?? named.length} files are named so`}.`); k.finish({ link: { label: 'Open Files', to: memTo(level, 'view=files') } }); return true; }
    await k.say(`Nothing about “${q}” in Memory${forWhere(s, level)} yet. Tell me what to remember about it and I will keep it.`);
    k.finish({});
    return true;
  }
  await tell(a, k, s, level, `${cap(count(found.length, 'thing'))} about “${q}”${forWhere(s, level)}.${found.length > 5 ? ' These weigh most:' : ''}`, distinct(ranked(s, level, found), 5), { n: found.length, to: narrowTo(idOf(level), { q }) });
  return true;
}
