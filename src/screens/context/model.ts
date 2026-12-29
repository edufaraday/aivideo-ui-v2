/* Context, read as one thing.

   Three levels hold knowledge: the organization, a folder, a project. Each holds the same shape (ProjectContext,
   under the organization's key, the folder's id or the project's id), and a level always draws on the ones around
   it: a project in a folder keeps in mind what the folder and the organization know, on top of its own. This file
   answers the two questions the Context window is made of: what is in mind at a level, and where it comes from. */
import { fmtAgo, sel } from '@/data/store';
import { INTEGRATIONS, isOnAt } from '@/data/integrations';
import { refInfo, type RefInfo } from '@/data/refs';
import { factsAt } from '@/data/knowledge';
import type { ContextEntry, ContextFile, Note, Project, ProjectContext, State, Version } from '@/data/types';

export type Level = { kind: 'org' } | { kind: 'folder'; id: string } | { kind: 'project'; id: string };
export const EMPTY: ProjectContext = { instructions: '', entries: [], fromNotes: true, ads: false };

export const levelKey = (s: State, l: Level) => (l.kind === 'org' ? sel.orgKey(s) : l.id);
export const sameLevel = (a: Level, b: Level) => a.kind === b.kind && (a.kind === 'org' || a.id === (b as { id: string }).id);
export const ctxAt = (s: State, l: Level): ProjectContext => s.context?.[levelKey(s, l)] ?? EMPTY;
export function levelName(s: State, l: Level): string {
  if (l.kind === 'org') return 'Organization';
  if (l.kind === 'folder') return sel.folder(s, l.id)?.name ?? 'Folder';
  return sel.project(s, l.id)?.title ?? 'Project';
}
/** the levels a level draws on, outermost first, itself last */
export function chain(s: State, l: Level): Level[] {
  if (l.kind === 'org') return [l];
  if (l.kind === 'folder') return [{ kind: 'org' }, l];
  const f = sel.folder(s, sel.project(s, l.id)?.folderId);
  return f ? [{ kind: 'org' }, { kind: 'folder', id: f.id }, l] : [{ kind: 'org' }, l];
}

/** where a line of knowledge comes from */
export type Origin = 'rules' | 'feedback' | 'talks' | 'files' | 'integrations';
export const ORIGIN: Record<Origin, { name: string; icon: string }> = {
  rules: { name: 'Rules', icon: 'flag' },
  feedback: { name: 'Comments', icon: 'note' },
  talks: { name: 'Conversations', icon: 'chat' },
  files: { name: 'Documents', icon: 'doc' },
  integrations: { name: 'Integrations', icon: 'bolt' },
};
const originOf = (e: ContextEntry): Origin => (e.source === 'you' ? 'rules' : e.source === 'notes' ? 'feedback' : e.source === 'file' ? 'files' : e.source === 'ads' ? 'integrations' : 'talks');

export interface Line {
  id: string;
  text: string;
  level: Level;
  origin: Origin;
  /** a sentence of the level's instructions, or one thing it remembers */
  entry?: ContextEntry;
  at?: string;
}
export const sentences = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);

/** what one level holds by itself: its instructions sentence by sentence, then what it remembers, newest first */
export function linesOf(s: State, l: Level): Line[] {
  const c = ctxAt(s, l);
  const key = levelKey(s, l);
  return [
    ...sentences(c.instructions).map((text, i): Line => ({ id: `${key}:i${i}`, text, level: l, origin: 'rules' })),
    ...[...c.entries].sort((a, b) => b.at.localeCompare(a.at)).map((e): Line => ({ id: `${key}:${e.id}`, text: e.text, level: l, origin: originOf(e), entry: e, at: e.at })),
  ];
}
/** everything AVA keeps in mind at a level: its own first, then each level around it, nearest first */
export function inMind(s: State, l: Level): Line[] {
  return [...chain(s, l)].reverse().flatMap((x) => linesOf(s, x));
}
export const holds = (s: State, l: Level) => linesOf(s, l).length;

/* ---------- where it comes from ---------- */
export type SourceId = 'rules' | 'feedback' | 'renders' | 'talks' | 'refs' | 'files' | 'library' | 'projects' | 'team' | 'integrations';
export interface Source {
  id: SourceId;
  name: string;
  icon: string;
  /** the number that stands for it, and the word after it when there is one */
  n: number;
  of?: number;
  /** one line of what is in it now */
  line: string;
  /** lines in mind that came from it (its share of the picture); undefined for a source that is read, not kept */
  origin?: Origin;
}

const lastOf = <T extends { createdAt: string }>(xs: T[]) => [...xs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
const say = (text: string, max = 64) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

export function projectNotes(s: State, p: Project): Note[] { return sel.notes(s, p.id); }
export function projectTalks(s: State, p: Project): { key: string; title: string; n: number; at: string }[] {
  const keys = [p.id, ...(p.chats ?? []).map((c) => `${p.id}/${c.id}`)];
  return keys.map((key) => {
    const lines = sel.avaThread(s, key);
    const first = lines.find((m) => m.role === 'user');
    return { key, title: first ? say(first.text, 56) : 'New chat', n: lines.length, at: lines[lines.length - 1]?.createdAt ?? p.createdAt };
  }).filter((t) => t.n > 0);
}
export const usedThings = (s: State, p: Project) => sel.library(s, undefined, p.workspaceId).filter((i) => i.usedIn.includes(p.id) && !i.renderId);
export const refsAt = (s: State, l: Level): RefInfo[] => (ctxAt(s, l).refs ?? []).map((r) => refInfo(s, r)).filter((i): i is RefInfo => !!i);
export const filesAt = (s: State, l: Level): ContextFile[] => ctxAt(s, l).files ?? [];
export const folderProjects = (s: State, folderId: string) => sel.projects(s).filter((p) => p.folderId === folderId && sel.canSee(s, p));
export const team = (s: State) => s.people.filter((x) => x.org === 'studio' && x.id !== 'claude' && x.id !== 'ava');
export const brandThings = (s: State) => sel.library(s, 'brand');

/** the sources a level reads, each as one number and one line */
export function sourcesAt(s: State, l: Level): Source[] {
  const key = levelKey(s, l);
  const own = linesOf(s, l);
  const count = (o: Origin) => own.filter((x) => x.origin === o).length;
  const out: Source[] = [];
  const rules = own.filter((x) => x.origin === 'rules');
  out.push({ id: 'rules', name: 'Rules', icon: 'flag', n: rules.length, line: rules[0] ? say(rules[0].text) : 'Nothing written yet', origin: 'rules' });

  if (l.kind === 'project') {
    const p = sel.project(s, l.id);
    if (p) {
      const notes = projectNotes(s, p);
      const open = sel.openNotes(s, p.id).length;
      const last = lastOf(notes);
      out.push({ id: 'feedback', name: 'Comments', icon: 'note', n: notes.length, line: notes.length ? `${open} open${last ? ` · ${sel.person(s, last.authorId).short}, ${fmtAgo(last.createdAt)}` : ''}` : 'None yet', origin: 'feedback' });
      const vs: Version[] = sel.versions(s, p.id);
      const v = vs[vs.length - 1];
      out.push({ id: 'renders', name: 'Renders', icon: 'render', n: vs.length, line: v ? `v${v.n}, ${fmtAgo(v.createdAt)}` : 'None yet' });
      const talks = projectTalks(s, p);
      out.push({ id: 'talks', name: 'Conversations', icon: 'chat', n: talks.length, line: talks[0]?.title ?? 'None yet', origin: 'talks' });
      const used = usedThings(s, p);
      if (used.length) out.push({ id: 'library', name: 'Library', icon: 'library', n: used.length, line: say(used.map((i) => i.name).join(', ')) });
    }
  }
  if (l.kind === 'folder') {
    const inside = folderProjects(s, l.id);
    const learned = inside.reduce((n, p) => n + (s.context?.[p.id]?.entries.length ?? 0), 0);
    out.push({ id: 'projects', name: 'Projects', icon: 'projects', n: inside.length, line: learned ? `${learned} thing${learned === 1 ? '' : 's'} learned in them` : say(inside.map((p) => p.title).join(', ')) });
  }
  if (l.kind === 'org') {
    const brand = brandThings(s);
    out.push({ id: 'library', name: 'Brand', icon: 'brand', n: brand.length, line: say(brand.map((i) => i.name).join(', ')) || 'Nothing in the Library yet' });
    const people = team(s);
    out.push({ id: 'team', name: 'Team', icon: 'users', n: people.length, line: say(people.map((x) => `${x.short}, ${x.title.toLowerCase()}`).join(' · ')) });
    const folders = sel.folders(s);
    out.push({ id: 'projects', name: 'Folders', icon: 'folder', n: folders.length, line: say(folders.map((f) => f.name).join(', ')) || 'None yet' });
  }
  const refs = refsAt(s, l);
  if (l.kind !== 'org' || refs.length) out.push({ id: 'refs', name: 'References', icon: 'link', n: refs.length, line: refs.length ? say(refs.map((r) => r.name).join(', ')) : 'Nothing pointed at yet' });
  const files = filesAt(s, l);
  out.push({ id: 'files', name: 'Documents', icon: 'doc', n: files.length, line: files[0]?.name ?? 'None yet', origin: 'files' });
  const on = INTEGRATIONS.filter((i) => isOnAt(s, i.id, l.kind === 'org' ? null : key));
  out.push({ id: 'integrations', name: 'Integrations', icon: 'bolt', n: on.length, of: INTEGRATIONS.length, line: on.length ? on.map((i) => i.name).join(', ') : 'None connected', origin: 'integrations' });
  void count;
  return out;
}

/** how the picture in mind is made up, by where its lines came from (every level that feeds this one) */
export function madeOf(lines: Line[]): { origin: Origin; n: number }[] {
  const order: Origin[] = ['rules', 'feedback', 'files', 'talks', 'integrations'];
  return order.map((origin) => ({ origin, n: lines.filter((x) => x.origin === origin).length })).filter((x) => x.n > 0);
}

/** how much a project or a folder knows by itself: the number beside its name in the context window */
export const contextCount = (s: State, id?: string | null): number => {
  if (!id) return 0;
  const c = s.context?.[id];
  return c ? sentences(c.instructions).length + c.entries.length : 0;
};
/** how much AVA has in mind at a level, its own and what every level around it gives: the number the context
 *  window opens with, so whatever opens the window carries the same number as the window */
export const mindCount = (s: State, l: Level): number => factsAt(s, l).length;
