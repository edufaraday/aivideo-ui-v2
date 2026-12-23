/* What a conversation holds, read from the conversation itself.

   Three readings of one thread, and nothing is kept twice:
   - in mind: the things AVA holds while it answers here, each with the room it takes in the window (what the
     organization knows, the place the conversation was started in, what was connected, what was shared, and the
     conversation so far; an old stretch that was put in fewer words is its own, smaller thing);
   - made: everything an answer produced (footage, pictures, writing, numbers, cuts), in the order it was made;
   - stretches: the conversation's chapters. A long pause starts a new one, named by the line that opened it. */
import { sel } from '@/data/store';
import type { AvaMessage, AvaRef, Ref, State, Talk } from '@/data/types';
import { refInfo, type RefInfo } from '@/data/refs';
import { factsAt } from '@/data/knowledge';
import { feed, sourceOf } from '@/data/integrations';
import { mediaOf } from '@/ava/Parts';
import { titleFrom } from '@/screens/home/intents';

/** the room AVA has for one conversation, in tokens */
export const WINDOW = 200_000;

export type MindKind = 'org' | 'place' | 'ref' | 'shared' | 'talk' | 'summary';
export interface MindItem {
  key: string;
  kind: MindKind;
  name: string;
  /** what it is, in a few words */
  note: string;
  tokens: number;
  icon: string;
  image?: string;
  ref?: Ref;
  info?: RefInfo;
  href?: string;
}
export interface Mind { items: MindItem[]; used: number; pct: number }

const key = (r: Ref) => `${r.kind}:${r.id}`;
const words = (t: string) => Math.round(t.length / 3.6);
const PART: Record<string, number> = { figures: 160, videos: 1400, people: 220, moments: 480, frames: 0, cut: 900, compare: 2600, slate: 3400 };

/** the room one line takes: its words, and what it shows */
export function tokensOf(m: AvaMessage, s: State): number {
  let n = words(m.text) + (m.steps?.length ?? 0) * 40 + 12;
  (m.refs ?? []).forEach((r) => { n += r.k === 'media' ? (r.kind === 'video' ? 3400 : r.kind === 'audio' ? 1800 : 850) : r.k === 'moment' ? 900 : 2200; });
  (m.parts ?? []).forEach((p) => {
    n += PART[p.k] ?? 200;
    if (p.k === 'frames') {
      p.gens.forEach((id) => { const g = s.generations.find((x) => x.id === id); n += g?.kind === 'video' ? 3400 : 850; });
      (p.srcs ?? []).forEach((src) => { n += /\.mp4$/i.test(src) ? 3400 : 850; });
    }
  });
  return n;
}

function refTokens(s: State, r: Ref): number {
  if (r.kind === 'project') {
    const p = sel.project(s, r.id);
    if (!p) return 0;
    return 2600 + words(p.brief ?? '') + s.notes.filter((n) => n.projectId === p.id).length * 70 + p.versionIds.length * 2300;
  }
  if (r.kind === 'board') return 1200 + sel.projects(s).filter((p) => p.task?.boardId === r.id).length * 210;
  if (r.kind === 'folder') return 2200 + sel.projects(s).filter((p) => p.folderId === r.id).length * 640;
  if (r.kind === 'talk') return Math.round((s.ava[r.id] ?? []).reduce((n, m) => n + tokensOf(m, s), 0) * 0.4) + 300;
  if (r.kind === 'source') { const so = sourceOf(r.id); return 2400 + (so ? feed(so.id, so.place).length * 90 : 0); }
  const it = sel.libraryItem(s, r.id);
  return it ? 420 + words(it.description) + words(it.skill?.body ?? '') + it.images.length * 850 + (it.video ? 3400 : 0) : 0;
}

export function mindOf(s: State, talk: Talk, msgs: AvaMessage[], facts?: number): Mind {
  const items: MindItem[] = [];
  const ws = s.workspaces.find((w) => w.id === talk.workspaceId);
  const known = facts ?? factsAt(s, { kind: 'org' }).length;
  items.push({ key: 'org', kind: 'org', name: ws?.name ?? 'The organization', note: `${known.toLocaleString('en-US')} things known`, tokens: known * 22, icon: 'sparkle', href: '/context' });
  if (talk.place) {
    const lib = talk.place.kind === 'library' ? sel.libraryById(s, talk.place.id) : undefined;
    const board = talk.place.kind === 'board' ? s.boards.find((b) => b.id === talk.place!.id) : undefined;
    const name = lib?.name ?? board?.name;
    if (name) items.push({ key: 'place', kind: 'place', name, note: 'Started here', tokens: 3000, icon: lib ? 'folder' : 'board', href: lib ? `/library/${lib.id}` : `/tasks/${board!.id}` });
  }
  (talk.context ?? []).forEach((r) => {
    const info = refInfo(s, r);
    if (!info) return;
    items.push({ key: key(r), kind: 'ref', name: info.name, note: info.kind, tokens: refTokens(s, r), icon: info.icon, image: info.image, ref: r, info, href: info.href });
  });
  const shared = sharedIn(talk, msgs);
  if (shared.length) {
    const t = shared.reduce((n, x) => n + (x.kind === 'video' ? 3400 : x.kind === 'image' ? 850 : x.kind === 'audio' ? 1800 : x.kind === 'sheet' ? 2600 : 4800), 0);
    items.push({ key: 'shared', kind: 'shared', name: 'What you shared', note: `${shared.length} ${shared.length === 1 ? 'file' : 'files'}`, tokens: t, icon: 'attach' });
  }
  // what was put in fewer words is no longer counted line by line
  const cut = talk.summary ? msgs.findIndex((m) => m.id === talk.summary!.upTo) : -1;
  if (talk.summary && cut >= 0) items.push({ key: 'summary', kind: 'summary', name: 'The first weeks, in short', note: `${Math.round(talk.summary.was / 1000)}K put into ${Math.round(talk.summary.now / 1000)}K`, tokens: talk.summary.now, icon: 'note' });
  const live = msgs.slice(cut + 1).reduce((n, m) => n + tokensOf(m, s) - (m.refs ?? []).reduce((k, r) => k + (r.k === 'media' ? (r.kind === 'video' ? 3400 : r.kind === 'audio' ? 1800 : 850) : 0), 0), 0);
  if (msgs.length) items.push({ key: 'talk', kind: 'talk', name: 'This conversation', note: `${msgs.length} lines`, tokens: live, icon: 'chat' });
  const used = items.reduce((n, i) => n + i.tokens, 0);
  return { items, used, pct: Math.min(100, Math.round((used / WINDOW) * 100)) };
}

/* ---------- what was made ---------- */

export type MadeKind = 'video' | 'image' | 'writing' | 'numbers' | 'cut';
export interface Made {
  id: string;
  /** the answer it is in */
  msgId: string;
  at: string;
  kind: MadeKind;
  title: string;
  src?: string;
  poster?: string;
  /** width over height */
  ar?: number;
  duration?: number;
  /** writing: its words. Numbers: the figures. */
  text?: string;
  figures?: { label: string; value: string }[];
  /** as something a line can point at */
  ref?: AvaRef;
  /** where it lives, if it has a place of its own */
  href?: string;
}

const AR: Record<string, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5, '4:3': 4 / 3, '3:4': 3 / 4, '21:9': 21 / 9 };
const BRIEF = /(?:\*\*([^*\n]{3,80})\*\*[^\n]*\n+)?((?:^>.*\n?)+)/m;

export function madeIn(s: State, talk: Talk | undefined, msgs: AvaMessage[]): Made[] {
  const out: Made[] = [];
  msgs.forEach((m) => {
    if (m.role !== 'ava') return;
    const named = talk?.texts?.[m.id];
    if (named) out.push({ id: `${m.id}:t`, msgId: m.id, at: m.createdAt, kind: 'writing', title: named.title, text: m.text });
    else {
      const b = BRIEF.exec(m.text);
      if (b && b[2].length > 90) out.push({ id: `${m.id}:t`, msgId: m.id, at: m.createdAt, kind: 'writing', title: b[1] ?? 'A brief', text: b[2].replace(/^>\s?/gm, '') });
    }
    (m.parts ?? []).forEach((p, pi) => {
      const id = `${m.id}:${pi}`;
      if (p.k === 'frames') {
        p.gens.forEach((gid) => {
          const g = s.generations.find((x) => x.id === gid);
          if (!g || g.status !== 'ready' || g.kind === 'audio') return;
          out.push({ id: `${id}:${gid}`, msgId: m.id, at: m.createdAt, kind: g.kind, title: g.prompt, src: g.src, poster: g.poster, ar: AR[g.aspect], duration: g.duration,
            ref: { k: 'media', id: g.id, name: g.prompt, kind: g.kind, src: g.src, poster: g.poster, aspect: g.aspect, duration: g.duration } });
        });
        (p.srcs ?? []).forEach((src, i) => {
          const r = mediaOf(src, p.names?.[i]);
          out.push({ id: `${id}:${i}`, msgId: m.id, at: m.createdAt, kind: r.kind === 'video' ? 'video' : 'image', title: r.name, src, poster: r.poster, ar: r.aspect ? AR[r.aspect] : undefined, ref: r });
        });
      } else if (p.k === 'slate') {
        const v = sel.version(s, p.versionId);
        const pr = v ? sel.project(s, v.projectId) : undefined;
        if (v && pr) out.push({ id, msgId: m.id, at: m.createdAt, kind: 'video', title: `${pr.title}, v${v.n}`, src: v.src, poster: v.poster, ar: AR[pr.aspect], href: `/p/${pr.id}?v=${v.n}`, ref: { k: 'video', projectId: pr.id } });
      } else if (p.k === 'cut') {
        const pr = sel.project(s, p.projectId);
        out.push({ id, msgId: m.id, at: m.createdAt, kind: 'cut', title: p.what, poster: pr?.poster, href: `/p/${p.projectId}` });
      } else if (p.k === 'figures') {
        out.push({ id, msgId: m.id, at: m.createdAt, kind: 'numbers', title: m.text.replace(/[*_`>#]/g, '').split(/(?<=[.?!])\s/)[0].slice(0, 70) || p.items[0]?.label || 'Numbers', figures: p.items.map((f) => ({ label: f.label, value: f.value })) });
      } else if (p.k === 'people') {
        out.push({ id, msgId: m.id, at: m.createdAt, kind: 'numbers', title: p.unit, figures: p.items.slice(0, 4).map((x) => ({ label: sel.person(s, x.personId).short, value: String(x.value) })) });
      }
    });
  });
  return out;
}

/* ---------- what was brought ---------- */

export interface Shared { id: string; msgId: string; at: string; kind: 'video' | 'image' | 'audio' | 'doc' | 'sheet'; name: string; src?: string; poster?: string; note?: string; ref?: AvaRef }

export function sharedIn(talk: Talk | undefined, msgs: AvaMessage[]): Shared[] {
  const out: Shared[] = [];
  const when = new Map(msgs.map((m) => [m.id, m.createdAt]));
  msgs.forEach((m) => {
    if (m.role !== 'user') return;
    (m.refs ?? []).forEach((r, i) => {
      if (r.k !== 'media') return;
      out.push({ id: `${m.id}:${i}`, msgId: m.id, at: m.createdAt, kind: r.kind, name: r.name, src: r.src, poster: r.poster, ref: r });
    });
  });
  (talk?.files ?? []).forEach((f) => out.push({ id: f.id, msgId: f.at, at: when.get(f.at) ?? talk!.createdAt, kind: f.kind, name: f.name, src: f.src, note: f.note }));
  return out.sort((a, b) => a.at.localeCompare(b.at));
}

/* ---------- its stretches ---------- */

export interface Stretch { id: string; title: string; at: string; from: number; to: number; ids: Set<string> }
const PAUSE = 3 * 60 * 60 * 1000;

export function stretchesOf(talk: Talk | undefined, msgs: AvaMessage[]): Stretch[] {
  const out: Stretch[] = [];
  const named = new Map((talk?.chapters ?? []).map((c) => [c.at, c.title]));
  msgs.forEach((m, i) => {
    const prev = msgs[i - 1];
    const starts = named.size ? named.has(m.id) || i === 0 : !prev || Date.parse(m.createdAt) - Date.parse(prev.createdAt) > PAUSE;
    if (starts) {
      const line = msgs.slice(i).find((x) => x.role === 'user' && x.text.trim());
      out.push({ id: m.id, title: named.get(m.id) ?? titleFrom((line?.text ?? '').replace(/[@/]\[([^\]]+)\]/g, '$1'), 'Untitled'), at: m.createdAt, from: i, to: i, ids: new Set() });
    }
    const cur = out[out.length - 1];
    cur.to = i;
    cur.ids.add(m.id);
  });
  return out;
}

/** whether a conversation has anything for its right side to show */
export function hasMemory(talk: Talk | undefined, msgs: AvaMessage[], made: Made[]): boolean {
  if (!talk || !msgs.length) return false;
  return made.length > 0 || (talk.context?.length ?? 0) > 0 || !!talk.place || msgs.some((m) => m.refs?.length) || (talk.files?.length ?? 0) > 0;
}
