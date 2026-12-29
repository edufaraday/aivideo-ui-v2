/* Storage as a picker walks it: the hierarchy the Storage page shows, and nothing else.

   - The top: Library (the folder Storage comes with), then the team's folders, then one's own.
   - Library: its folders (Characters, Styles, Voices, Products, Skills, Other). Each gathers its kind.
   - Any other folder: the folders inside it, then what it holds.

   Every place that asks "which file?" outside the Storage page uses this (the context picker of a conversation,
   the references of the console), so a person meets one Storage wherever they look into it. */
import type { Library, LibraryItem, LibraryKind, State } from '@/data/types';
import { KIND_LABEL, sel } from '@/data/store';
import { deepItems, foldersIn, foldersInside, pathOf, SHELVES } from './space';

/** what the predefined Library folder holds, in its order */
export const SHELF_KINDS: LibraryKind[] = [...SHELVES, 'skill', 'brand'];
/** a kind's name as Library says it: what is used again and is none of the five named kinds is Other */
export const shelfName = (k: LibraryKind) => (k === 'brand' ? 'Other' : KIND_LABEL[k].many);

export type Where = { at: 'top' } | { at: 'shelf' } | { at: 'kind'; kind: LibraryKind } | { at: 'folder'; id: string };
export interface Dir { key: string; name: string; icon: string; n: number; to: Where; peek: string[]; mine?: boolean }
export interface Place { name: string; path: { name: string; to: Where }[]; up: Where | null; dirs: Dir[]; items: LibraryItem[] }

const TOP: Where = { at: 'top' };
const SHELF: Where = { at: 'shelf' };
const faces = (items: LibraryItem[]) => items.map((i) => i.images[0]).filter((x): x is string => !!x).slice(0, 3);

/** `keep` narrows what counts (a slot that takes only pictures); a folder with nothing that counts is left out */
export function storageAt(s: State, where: Where, keep: (i: LibraryItem) => boolean = () => true): Place {
  const all = sel.library(s).filter(keep);
  const folderDir = (l: Library): Dir => {
    const inside = deepItems(s, l.id).filter(keep);
    return { key: `f:${l.id}`, name: l.name, icon: l.ownerId ? 'lock' : 'folder', n: inside.length, to: { at: 'folder', id: l.id }, peek: faces(inside), mine: !!l.ownerId };
  };
  const full = (d: Dir) => d.n > 0;
  if (where.at === 'shelf') {
    const dirs = SHELF_KINDS.map((k): Dir => {
      const of = all.filter((i) => i.kind === k);
      return { key: `k:${k}`, name: shelfName(k), icon: KIND_LABEL[k].icon, n: of.length, to: { at: 'kind', kind: k }, peek: faces(of) };
    }).filter(full);
    return { name: 'Library', path: [{ name: 'Storage', to: TOP }], up: TOP, dirs, items: [] };
  }
  if (where.at === 'kind') {
    const items = all.filter((i) => i.kind === where.kind).sort((a, b) => b.usedIn.length - a.usedIn.length || a.name.localeCompare(b.name));
    return { name: shelfName(where.kind), path: [{ name: 'Storage', to: TOP }, { name: 'Library', to: SHELF }], up: SHELF, dirs: [], items };
  }
  if (where.at === 'folder') {
    const lib = sel.libraryById(s, where.id);
    if (lib) {
      const above = pathOf(s, lib);
      const up: Where = above.length ? { at: 'folder', id: above[above.length - 1].id } : TOP;
      return {
        name: lib.name,
        path: [{ name: 'Storage', to: TOP }, ...above.map((l) => ({ name: l.name, to: { at: 'folder' as const, id: l.id } }))],
        up, dirs: foldersInside(s, lib.id).map(folderDir).filter(full),
        items: all.filter((i) => i.libraryId === lib.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      };
    }
  }
  const inShelf = all.filter((i) => SHELF_KINDS.includes(i.kind));
  const shelf: Dir = { key: 'shelf', name: 'Library', icon: 'library', n: inShelf.length, to: SHELF, peek: faces((['character', 'style', 'product'] as LibraryKind[]).map((k) => inShelf.find((i) => i.kind === k && i.images[0])).filter((i): i is LibraryItem => !!i)) };
  return { name: 'Storage', path: [], up: null, dirs: [shelf, ...foldersIn(s, 'team').map(folderDir), ...foldersIn(s, 'mine').map(folderDir)].filter(full), items: [] };
}
