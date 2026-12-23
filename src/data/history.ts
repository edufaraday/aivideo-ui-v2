/* How what AVA knows came to be: every change, with who, when and what it said before.

   Three things are read together. The record the store keeps of what people change here (State.ctxLog): those can
   be put back for real. The lines themselves: each one was added at a moment, by someone, from somewhere. And, as
   an organization that has worked for a year would have them, the corrections along the way: a number that was
   another number, a line that no longer stands. The set is steady: the same line always has the same past. */
import { sel } from './store';
import { INTEGRATIONS, integration } from './integrations';
import { factsAt, takenOutAt, type Fact, type FactOrigin } from './knowledge';
import type { ContextChange, IntegrationId, State } from './types';
import { chain, ctxAt, levelKey, type Level } from '@/screens/context/model';

export interface Change {
  id: string;
  kind: ContextChange['kind'];
  at: string;
  /** who said it, wrote it or did it */
  by?: string;
  /** where the line came from (a comment, a document, a channel) */
  origin?: FactOrigin;
  level: Level;
  key: string;
  text?: string;
  before?: string;
  /** a document's or an integration's name, and how many lines came or went with it */
  name?: string;
  n?: number;
  integration?: IntegrationId;
  /** the line it is about, when it still stands */
  factId?: string;
  /** written down here, in this organization's own record */
  live?: ContextChange;
}

const hash = (str: string) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const DAY = 86_400_000;
const SWAPS: [RegExp, string][] = [[/\balways\b/, 'usually'], [/\bnever\b/, 'rarely'], [/\bat least\b/, 'about'], [/\bfirst\b/, 'second'], [/\blarger\b/, 'bolder'], [/\bbefore\b/, 'after']];
/** what a line said before it was corrected: the same sentence with one thing different */
function earlier(text: string, h: number): string | null {
  const m = /\d+/.exec(text);
  if (m) {
    const n = Number(m[0]);
    const was = Math.max(1, n + ((h >> 3) % 2 ? 1 : -1) * (1 + ((h >> 5) % Math.max(1, Math.min(6, Math.round(n / 4))))));
    if (was !== n) return text.slice(0, m.index) + was + text.slice(m.index + m[0].length);
  }
  for (const [re, to] of SWAPS) if (re.test(text)) return text.replace(re, to);
  return null;
}

const keyLevel = (s: State, key: string): Level => (key.startsWith('org:') ? { kind: 'org' } : sel.folder(s, key) ? { kind: 'folder', id: key } : { kind: 'project', id: key });

/** every change within reach of a level, newest first */
export function changesAt(s: State, level: Level, facts: Fact[] = factsAt(s, level)): Change[] {
  const now = Date.now();
  const levels: Level[] = level.kind === 'org'
    ? [{ kind: 'org' }, ...sel.folders(s).map((f): Level => ({ kind: 'folder', id: f.id })), ...sel.projects(s).map((p): Level => ({ kind: 'project', id: p.id }))]
    : chain(s, level);
  const keys = new Set(levels.map((l) => levelKey(s, l)));
  const log = (s.ctxLog ?? []).filter((c) => keys.has(c.key));
  const logged = new Set(log.filter((c) => c.kind === 'added' && c.entryId).map((c) => c.entryId));
  const people = s.people.filter((x) => x.id !== 'claude' && x.id !== 'ava' && (x.org === 'studio' || x.org === s.workspaceId));
  const out: Change[] = log.map((c): Change => ({
    id: c.id, kind: c.kind, at: c.at, by: c.by, level: keyLevel(s, c.key), key: c.key, text: c.text, before: c.before, n: c.n,
    name: c.kind === 'connected' || c.kind === 'disconnected' ? integration(c.name as IntegrationId)?.name ?? c.name : c.name,
    integration: c.kind === 'connected' || c.kind === 'disconnected' ? (c.name as IntegrationId) : undefined,
    origin: c.kind === 'document' || c.kind === 'forgot' ? 'docs' : 'rules', live: c,
  }));

  /* a gathered line corrected by hand stands on as a rule: that rule is the same line going on, not one written today */
  const going = new Set(log.filter((c) => c.kind === 'changed' && c.from && c.entryId).map((c) => c.entryId));
  /* and what a hand corrected or took out still has its past: when it arrived, and how it had changed before */
  const stands = new Set(facts.map((f) => f.id));
  [...facts, ...takenOutAt(s, level)].forEach((f) => {
    if (!f.at || (f.real?.entryId && (logged.has(f.real.entryId) || going.has(f.real.entryId)))) return;
    out.push({ id: `a:${f.id}`, kind: 'added', at: f.at, by: f.src.who, origin: f.origin, level: f.level, key: f.key, text: f.text, factId: stands.has(f.id) ? f.id : undefined });
    if (f.real) return;
    const h = hash(f.id);
    const age = now - Date.parse(f.at);
    if (h % 19 === 0 && age > 2 * DAY) {
      const before = earlier(f.text, h);
      const who = people[(h >> 7) % Math.max(1, people.length)];
      if (before) out.push({ id: `c:${f.id}`, kind: 'changed', at: new Date(Date.parse(f.at) + Math.floor(age * (0.2 + ((h >> 9) % 60) / 100))).toISOString(), by: who?.id, origin: 'rules', level: f.level, key: f.key, text: f.text, before, factId: stands.has(f.id) ? f.id : undefined });
    } else if (h % 53 === 0 && age > 6 * DAY) {
      const gone = earlier(f.text, h >> 2);
      const who = people[(h >> 11) % Math.max(1, people.length)];
      if (gone) out.push({ id: `r:${f.id}`, kind: 'removed', at: new Date(Date.parse(f.at) + Math.floor(age * (0.3 + ((h >> 4) % 50) / 100))).toISOString(), by: who?.id, origin: f.origin, level: f.level, key: f.key, text: gone });
    }
  });

  levels.forEach((l) => {
    const k = levelKey(s, l);
    (ctxAt(s, l).files ?? []).forEach((file) => {
      if (log.some((c) => c.kind === 'document' && c.entryId === file.id)) return;
      out.push({ id: `d:${file.id}`, kind: 'document', at: file.at, by: file.by, origin: 'docs', level: l, key: k, name: file.name, n: facts.filter((f) => f.key === k && f.src.doc === file.name).length });
    });
  });
  (s.connections ?? []).forEach((c) => {
    if (log.some((x) => x.kind === 'connected' && x.entryId === c.id)) return;
    const i = INTEGRATIONS.find((x) => x.id === c.id);
    if (i) out.push({ id: `i:${c.id}`, kind: 'connected', at: c.at, by: c.by, origin: c.id, level: { kind: 'org' }, key: sel.orgKey(s), name: i.name, integration: c.id, n: facts.filter((f) => f.origin === c.id).length });
  });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** how much was known at the end of each of the last months, oldest first */
export function growth(facts: Fact[], months = 12): { label: string; n: number; at: number }[] {
  const now = new Date();
  const times = facts.map((f) => (f.at ? Date.parse(f.at) : 0)).sort((a, b) => a - b);
  const out: { label: string; n: number; at: number }[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const end = i === 0 ? now.getTime() : new Date(now.getFullYear(), now.getMonth() - i + 1, 1).getTime();
    let n = 0;
    while (n < times.length && times[n] <= end) n++;
    out.push({ label: new Date(now.getFullYear(), now.getMonth() - i, 1).toLocaleString('en-US', { month: 'short' }), n, at: end });
  }
  return out;
}

/** the words two sentences share and the ones that differ, in reading order */
export function diffWords(before: string, after: string): { t: string; k: 'same' | 'del' | 'ins' }[] {
  const a = before.split(/(\s+)/), b = after.split(/(\s+)/);
  const m = a.length, n = b.length;
  const lcs: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) for (let j = n - 1; j >= 0; j--) lcs[i][j] = a[i] === b[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  const out: { t: string; k: 'same' | 'del' | 'ins' }[] = [];
  const push = (t: string, k: 'same' | 'del' | 'ins') => { const last = out[out.length - 1]; if (last && last.k === k) last.t += t; else out.push({ t, k }); };
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { push(a[i], 'same'); i++; j++; }
    else if (lcs[i + 1][j] >= lcs[i][j + 1]) push(a[i++], 'del');
    else push(b[j++], 'ins');
  }
  while (i < m) push(a[i++], 'del');
  while (j < n) push(b[j++], 'ins');
  return out;
}

/** a day, as people say it */
export function dayLabel(iso: string): string {
  const d = new Date(iso), now = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return d.toLocaleString('en-US', d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
export const dayKey = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
