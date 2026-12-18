/* The Library as one place (the front page, a folder, a kind): what the pages share.

   The model, in the words the pages use:
   - Two spaces. Team is what everyone in the studio shares; Mine is what only this person sees. A folder lives in
     one of them, and so does everything in it. Sharing a thing moves it to a team folder.
   - A folder holds anything: the kinds with a role (characters, styles, voices, products, brand, skills) and plain
     files (clips, pictures, sound). Inside, things sit in groups. A folder opens as a grid, a list or a board.
   - A kind gathers its things from every folder of the space: all the characters, wherever they are filed.
   In the store a folder is a Library record, its groups are the record's sections, and a thing is a LibraryItem. */
import { useCallback, useSyncExternalStore } from 'react';
import type { Library, LibraryItem, LibraryKind, State } from '@/data/types';
import { actions, getState, KIND_LABEL, sel } from '@/data/store';
import { media } from '@/data/seed';
import { setQuery, useLocation } from '@/app/router';
import { toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { lsGet, lsSet } from './bits';
import { ACCENTS, draftParts, oneWord, type Draft } from './Create';
import { summaryOf, voiceSampleFor } from './intake';
import { belowAll, storedRects } from './layout';
import { ensureSection } from './model';

export type Scope = 'team' | 'mine';
export type FolderView = 'grid' | 'list' | 'board';

/** the kinds the front page gathers, in the order people reach for them */
export const SHELVES: LibraryKind[] = ['character', 'style', 'voice', 'product'];

export const scopeOf = (l: Library): Scope => (l.ownerId ? 'mine' : 'team');

const SCOPE_KEY = 'aivideo.library.scope';
/** Team or Mine: the address says it when it was chosen (?in=mine), else the last one looked at */
export function useScope(): [Scope, (v: Scope) => void] {
  const { query } = useLocation();
  const inUrl = query.get('in');
  const scope: Scope = inUrl === 'mine' || inUrl === 'team' ? inUrl : lsGet(SCOPE_KEY) === 'mine' ? 'mine' : 'team';
  const set = useCallback((v: Scope) => { lsSet(SCOPE_KEY, v); setQuery({ in: v, by: null }); }, []);
  return [scope, set];
}
export const rememberScope = (v: Scope) => lsSet(SCOPE_KEY, v);

/** every folder of a space, at any depth: the team's oldest first (the kit leads), one's own newest first */
export function everyFolderIn(s: State, scope: Scope): Library[] {
  const list = sel.libraries(s).filter((l) => scopeOf(l) === scope);
  return scope === 'team' ? list.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : list.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
/** the folders at the top of a space */
export const foldersIn = (s: State, scope: Scope): Library[] => everyFolderIn(s, scope).filter((l) => !l.parentId || !sel.libraryById(s, l.parentId));
/** the folders inside a folder, oldest first */
export const foldersInside = (s: State, id: string): Library[] => sel.libraries(s).filter((l) => l.parentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
/** the folders a folder sits in, outermost first */
export function pathOf(s: State, lib: Library): Library[] {
  const out: Library[] = [];
  for (let p = sel.libraryById(s, lib.parentId); p && !out.includes(p); p = sel.libraryById(s, p.parentId)) out.unshift(p);
  return out;
}
/** a folder's name with where it sits: "Finished videos / Earlier cuts" */
export const folderLabel = (s: State, lib: Library): string => [...pathOf(s, lib), lib].map((l) => l.name).join(' / ');
/** what a folder holds, with what the folders inside it hold */
export function deepItems(s: State, id: string): LibraryItem[] {
  const ids = new Set([id]);
  for (let grew = true; grew;) { grew = false; s.libraries.forEach((l) => { if (l.parentId && ids.has(l.parentId) && !ids.has(l.id)) { ids.add(l.id); grew = true; } }); }
  return s.library.filter((i) => i.libraryId && ids.has(i.libraryId));
}
/** the sections at the top of a space are kept per workspace: the team's, and each person's own */
export const spaceKey = (s: State, scope: Scope): string => `${s.workspaceId}:${scope === 'team' ? 'team' : s.viewer.personId}`;

/** everything in a space, newest first */
export function thingsIn(s: State, scope: Scope): LibraryItem[] {
  const ids = new Set(everyFolderIn(s, scope).map((l) => l.id));
  return s.library.filter((i) => i.libraryId && ids.has(i.libraryId)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** what a folder holds, group by group in the order the groups sit on its board */
export function groupsOf(lib: Library, items: LibraryItem[]): { id: string; title: string; kind: Library['sections'][number]['kind']; items: LibraryItem[] }[] {
  return [...lib.sections]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((sec) => ({ id: sec.id, title: sec.title, kind: sec.kind, items: items.filter((i) => i.sectionId === sec.id) }));
}

/** the picture a thing shows when it is small */
export const faceOf = (i: LibraryItem): string | undefined => i.images[0];

export type Peek = { id: string; kind: LibraryKind; src?: string; name: string };
/** What shows through a folder's cover: up to `n` things, one from each group in turn, pictures first, so a folder
    of mixed things looks mixed. */
export function peekOf(lib: Library, items: LibraryItem[], n = 3): Peek[] {
  const rows = groupsOf(lib, items).map((g) => [...g.items].sort((a, b) => Number(!!faceOf(b)) - Number(!!faceOf(a)))).filter((r) => r.length);
  const out: LibraryItem[] = [];
  for (let k = 0; out.length < n && rows.some((r) => r[k]); k++) rows.forEach((r) => { if (r[k] && out.length < n) out.push(r[k]); });
  // pictures lead; a voice or a document only shows when there is nothing else
  out.sort((a, b) => Number(!!faceOf(b)) - Number(!!faceOf(a)));
  return out.map((i) => ({ id: i.id, kind: i.kind, src: faceOf(i), name: i.name }));
}

/** who made what is in here, most first */
export function makersOf(items: LibraryItem[]): string[] {
  const n = new Map<string, number>();
  items.forEach((i) => n.set(i.by, (n.get(i.by) ?? 0) + 1));
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** "3 characters · 6 products · 14 files": what a folder holds, in a line */
export function holds(items: LibraryItem[], max = 3): string {
  const n = new Map<LibraryKind, number>();
  items.forEach((i) => n.set(i.kind, (n.get(i.kind) ?? 0) + 1));
  const word = (k: LibraryKind, c: number) => (k === 'brand' ? 'brand' : (c === 1 ? KIND_LABEL[k].one : KIND_LABEL[k].many).toLowerCase());
  const parts = [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k, c]) => `${c} ${word(k, c)}`);
  return parts.length > max ? `${parts.slice(0, max).join(' · ')} · more` : parts.join(' · ');
}

/* ---------- how a folder is looked at ---------- */

const viewKey = (lib: string) => `aivideo.library.view.${lib}`;
const viewSubs = new Set<() => void>();
export function setFolderView(lib: string, v: FolderView) { lsSet(viewKey(lib), v); viewSubs.forEach((f) => f()); }
export function useFolderView(lib: string): FolderView {
  return useSyncExternalStore(
    (f) => { viewSubs.add(f); return () => { viewSubs.delete(f); }; },
    () => { const v = lsGet(viewKey(lib)); return v === 'list' || v === 'board' ? v : 'grid'; },
  );
}

/* ---------- making ---------- */

/* DEMO ONLY: a thing made from words alone gets its picture from the samples the prototype ships with, a few
   seconds after it is added, the way a generation would arrive. */
const SAMPLE: Partial<Record<LibraryKind, string[][]>> = {
  character: [[media.poster('host')], [media.poster('creator')], [media.poster('teen')], [media.img('parkers_2.jpg')]],
  product: [[media.img('card_1.jpg')], [media.img('hub_1.jpg')], [media.img('safekids_3.jpg')], [media.img('levelup_1.jpg')]],
  style: [
    [media.img('ai_collage1.jpg'), media.img('ai_collage2.jpg'), media.img('gl_11.jpg'), media.img('gl_10.jpg')],
    [media.img('ai_glossy1.jpg'), media.img('ai_glossy2.jpg'), media.img('gl_2.jpg'), media.img('gl_3.jpg')],
    [media.img('ai_hub1.jpg'), media.img('ai_hub2.jpg'), media.img('hub_2.jpg'), media.img('gl_8.jpg')],
  ],
  brand: [[media.img('p34.jpg')], [media.img('p36.jpg')], [media.img('p53.jpg')]],
};
const hash = (t: string) => { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; };

let making = new Set<string>();
const makeSubs = new Set<() => void>();
const emitMaking = () => makeSubs.forEach((f) => f());
/** the things AVA is still drawing */
export function useMaking(): Set<string> {
  return useSyncExternalStore((f) => { makeSubs.add(f); return () => { makeSubs.delete(f); }; }, () => making);
}

/** where a new thing of this kind goes in a folder: the group of its kind, else the first that holds anything */
export function groupFor(libId: string, kind: LibraryKind): string | undefined {
  const lib = sel.libraryById(getState(), libId);
  if (!lib) return undefined;
  const have = lib.sections.find((x) => x.kind === kind) ?? lib.sections.find((x) => x.kind === 'custom');
  if (have) return have.id;
  if (kind === 'file') {
    const at = belowAll(storedRects(lib));
    return actions.addSection(libId, { kind: 'custom', title: 'Files', x: at.x, y: at.y, w: 1000, h: 460 });
  }
  return ensureSection(libId, kind).id;
}

/** The sheet's "Add": the draft becomes a thing in `libId`. Returns its id, or null when there is nothing to add. */
export function commitDraft(d: Draft, libId: string, secId?: string): string | null {
  const lib = sel.libraryById(getState(), libId);
  if (!lib) return null;
  const parts = draftParts(d);
  const name = d.name.trim() || `New ${oneWord(d.kind)}`;
  const sectionId = secId && lib.sections.some((x) => x.id === secId) ? secId : groupFor(libId, d.kind);
  const place = { libraryId: libId, sectionId };
  const know = d.prompt.trim();
  let id: string;
  if (d.kind === 'voice') {
    // DEMO ONLY: with no sample dropped, the voice "speaks" with the closest sample
    id = actions.addLibraryItem({ kind: 'voice', name, ...place, description: know, audio: parts.audio ?? voiceSampleFor(`${d.name} ${d.prompt}`), voice: { accent: ACCENTS[0], settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] } });
  } else if (d.kind === 'skill') {
    const text = [d.prompt.trim(), ...parts.texts].filter(Boolean).join('\n\n');
    const body = text || `# ${name}\n`;
    id = actions.addLibraryItem({ kind: 'skill', name, description: summaryOf(body, ''), skill: { trigger: '', body }, ...place });
  } else {
    id = actions.addLibraryItem({ kind: d.kind, name, description: know, images: parts.images, video: d.kind === 'character' ? parts.video : undefined, ...place });
    const pool = SAMPLE[d.kind];
    if (!parts.images.length && pool) {
      const images = pool[hash(`${name} ${know}`) % pool.length];
      making = new Set(making).add(id);
      emitMaking();
      window.setTimeout(() => {
        if (sel.libraryItem(getState(), id)) actions.updateLibraryItem(id, { images });
        making = new Set([...making].filter((x) => x !== id));
        emitMaking();
      }, 2800);
    }
  }
  stopAudio(`${d.key}:`);
  return id;
}

/* ---------- moving, sharing, deleting: each says what it did and can be undone ---------- */

export function deleteThing(item: LibraryItem, after?: () => void) {
  const snapshot = structuredClone(item);
  const index = getState().library.findIndex((i) => i.id === item.id);
  stopAudio(item.id);
  actions.deleteLibraryItem(item.id);
  after?.();
  toast(`Deleted ${item.name}`, { action: { label: 'Undo', run: () => actions.restoreLibraryItem(snapshot, index) } });
}

/** file a thing in another folder (and section); it stays what it is: a section holds anything */
export function moveThing(id: string, libId: string, secId?: string, say?: string) {
  const st = getState();
  const it = sel.libraryItem(st, id);
  const dest = sel.libraryById(st, libId);
  if (!it || !dest) return;
  const sectionId = secId && dest.sections.some((x) => x.id === secId) ? secId : groupFor(libId, it.kind);
  if (!sectionId || (it.libraryId === libId && it.sectionId === sectionId)) return;
  const prev: Partial<LibraryItem> = { libraryId: it.libraryId, sectionId: it.sectionId, kind: it.kind };
  actions.placeItem(id, libId, sectionId);
  toast(say ?? `Moved ${it.name} to ${dest.name}`, { action: { label: 'Undo', run: () => actions.updateLibraryItem(id, prev) } });
}

/** the team gets a thing that was only one person's */
export function shareThing(id: string, libId: string) {
  const it = sel.libraryItem(getState(), id);
  const dest = sel.libraryById(getState(), libId);
  if (it && dest) moveThing(id, libId, undefined, `${it.name} is now the team’s, in ${dest.name}`);
}

/** a thing made of a picture takes a role: the same thing, now a character, a product or a style */
export function castThing(id: string, to: LibraryKind) {
  const it = sel.libraryItem(getState(), id);
  if (!it || it.kind === to) return;
  const was = { kind: it.kind, sectionId: it.sectionId };
  // it stays where it is filed: a section holds anything
  actions.updateLibraryItem(id, { kind: to, ...(to === 'voice' && !it.voice ? { voice: { accent: ACCENTS[0], settings: { stability: 0.6, style: 0.3, speed: 1 }, takes: [] } } : null) });
  const a = to === 'brand' ? 'part of the brand' : to === 'file' ? 'a plain file again' : `${/^[aeiou]/i.test(KIND_LABEL[to].one) ? 'an' : 'a'} ${KIND_LABEL[to].one.toLowerCase()}`;
  toast(`${it.name} is now ${a}`, { action: { label: 'Undo', run: () => actions.updateLibraryItem(id, was) } });
}
