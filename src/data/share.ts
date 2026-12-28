/* Who is in. A project, a folder of projects and a folder of Storage are shared with people the same way: one
   owner, a role for everyone on the team (or none: private), people added one by one, and people invited by email
   who have not arrived yet. This file reads that one shape out of the three records; the store writes it. */
import type { Invite, Person, ShareRole, State } from './types';

export type ShareTarget = { kind: 'project' | 'folder' | 'library'; id: string };

export const ROLES: { id: ShareRole; label: string }[] = [
  { id: 'edit', label: 'Can edit' },
  { id: 'comment', label: 'Can comment' },
  { id: 'view', label: 'Can view' },
];
export const roleLabel = (r: ShareRole): string => ROLES.find((x) => x.id === r)?.label ?? 'Can view';

export interface Access {
  name: string;
  /** what it is, in a word: for the window's title */
  what: 'project' | 'folder';
  ownerId: string;
  /** what everyone on the team may do; null: only the people listed */
  team: ShareRole | null;
  people: { id: string; role: ShareRole }[];
  invited: Invite[];
  /** where its link leads, inside the app */
  path: string;
}

const NOT_PEOPLE = new Set(['claude', 'ava']);

/** the team: the studio's people, without the assistants */
export function teamOf(s: State): Person[] {
  return s.people.filter((p) => p.role === 'studio' && !NOT_PEOPLE.has(p.id));
}

export function accessOf(s: State, t: ShareTarget): Access | null {
  if (t.kind === 'project') {
    const p = s.projects.find((x) => x.id === t.id);
    if (!p) return null;
    const ownerId = p.by ?? p.members.find((m) => !NOT_PEOPLE.has(m)) ?? s.viewer.personId;
    const people = p.members.filter((m) => !NOT_PEOPLE.has(m) && m !== ownerId)
      .map((id) => ({ id, role: p.roles?.[id] ?? (s.people.find((x) => x.id === id)?.role === 'studio' ? 'edit' as const : 'comment' as const) }));
    return { name: p.title, what: 'project', ownerId, team: p.teamRole === null ? null : p.teamRole ?? 'edit', people, invited: p.invited ?? [], path: `/p/${p.id}` };
  }
  if (t.kind === 'folder') {
    const f = s.folders.find((x) => x.id === t.id);
    if (!f) return null;
    const ownerId = f.by ?? s.viewer.personId;
    const people = Object.entries(f.shared ?? {}).filter(([id]) => id !== ownerId).map(([id, role]) => ({ id, role }));
    return { name: f.name, what: 'folder', ownerId, team: f.access === 'private' ? null : f.teamRole ?? 'edit', people, invited: f.invited ?? [], path: `/projects?folder=${f.id}` };
  }
  const l = s.libraries.find((x) => x.id === t.id);
  if (!l) return null;
  const ownerId = l.ownerId ?? l.by ?? s.viewer.personId;
  const people = Object.entries(l.shared ?? {}).filter(([id]) => id !== ownerId).map(([id, role]) => ({ id, role }));
  return { name: l.name, what: 'folder', ownerId, team: l.ownerId ? null : l.teamRole ?? 'edit', people, invited: l.invited ?? [], path: `/library/${l.id}` };
}

/** everyone who can open it, the owner first: for a row of faces */
export function facesOf(s: State, a: Access): string[] {
  const ids = [a.ownerId, ...a.people.map((x) => x.id)];
  if (a.team) teamOf(s).forEach((p) => { if (!ids.includes(p.id)) ids.push(p.id); });
  return ids;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isEmail = (v: string): boolean => EMAIL.test(v.trim());

/** who can still be added: people of the team and of this client who are not in yet, by what was typed */
export function candidates(s: State, a: Access, q: string): Person[] {
  const inAlready = new Set([a.ownerId, ...a.people.map((x) => x.id)]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return s.people
    .filter((p) => !NOT_PEOPLE.has(p.id) && !inAlready.has(p.id) && (p.role === 'studio' || p.org === s.workspaceId))
    .filter((p) => words.every((w) => `${p.name} ${p.title}`.toLowerCase().includes(w)))
    .sort((x, y) => Number(y.role === 'studio') - Number(x.role === 'studio') || x.name.localeCompare(y.name));
}
