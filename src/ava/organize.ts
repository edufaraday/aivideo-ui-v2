/* AVA puts a Library folder in order: "organize everything I just uploaded to this folder, with sections and
   subfolders". It only moves things. Nothing is renamed or deleted, and one word puts everything back.

   What it does, the way a tidy person would:
   - what waits in a catch-all section (Uploads, Files, Unsorted) is grouped by what it is: footage, stills, audio,
     documents, and the kinds that have a role (characters, voices, styles…);
   - each group becomes a section of the folder, reusing a section that already has that name;
   - inside a group, a run of takes with the same name ("Interview take 1…4") gets a folder of its own, unless the
     run is the whole group. */
import { getState, update } from '@/data/store';
import type { Library, LibraryItem, LibrarySection, State } from '@/data/types';

export interface OrganizeGroup {
  title: string;
  /** what stays directly under the section */
  items: LibraryItem[];
  /** runs that get a folder of their own under the section */
  folders: { name: string; items: LibraryItem[] }[];
}
export interface OrganizePlan {
  libId: string;
  name: string;
  count: number;
  groups: OrganizeGroup[];
  /** the catch-all sections the things come from: removed once they are empty */
  from: string[];
}

const CATCH_ALL = /^(files|uploads?|new uploads?|just uploaded|unsorted|inbox|new section|to sort)$/i;
const ORDER = ['Footage', 'Stills', 'Audio', 'Documents', 'Renders', 'Characters', 'Styles', 'Voices', 'Products', 'Brand', 'Skills'];

function shelf(i: LibraryItem): string {
  if (i.renderId) return 'Renders';
  switch (i.kind) {
    case 'character': return 'Characters';
    case 'voice': return 'Voices';
    case 'style': return 'Styles';
    case 'product': return 'Products';
    case 'brand': return 'Brand';
    case 'skill': return 'Skills';
    default: break;
  }
  const t = i.file?.type;
  return t === 'video' ? 'Footage' : t === 'image' ? 'Stills' : t === 'audio' ? 'Audio' : 'Documents';
}

/** "Interview take 3" is one of the "Interview takes"; "B-roll kitchen 02" is one of "B-roll kitchen" */
function runOf(name: string): string | null {
  const m = /^(.*?)[\s_\-.]*(take|shot|clip|part|opt(?:ion)?)?[\s_\-.#]*(\d{1,4})$/i.exec(name.replace(/\.[a-z0-9]{2,4}$/i, '').trim());
  if (!m) return null;
  const base = m[1].replace(/[\s_\-.,]+$/, '').trim();
  if (base.length < 2) return null;
  // a camera's own numbering says nothing about what the pictures are
  if (/^[A-Z]{2,5}$/.test(base)) return 'Camera roll';
  const word = (m[2] ?? '').toLowerCase();
  return word === 'take' ? `${base} takes` : word === 'shot' ? `${base} shots` : base;
}

/** the things in a folder that nobody has filed yet */
function waiting(lib: Library, items: LibraryItem[]): { items: LibraryItem[]; from: string[] } {
  const catchAll = lib.sections.filter((x) => CATCH_ALL.test(x.title.trim())).map((x) => x.id);
  const known = new Set(lib.sections.map((x) => x.id));
  const loose = items.filter((i) => !i.sectionId || !known.has(i.sectionId) || catchAll.includes(i.sectionId));
  if (loose.length) return { items: loose, from: catchAll };
  // one section holding everything is a pile with a name on it
  if (lib.sections.length <= 1) return { items, from: lib.sections.map((x) => x.id) };
  return { items: [], from: [] };
}

export function planOrganize(s: State, libId: string): OrganizePlan | null {
  const lib = s.libraries.find((l) => l.id === libId);
  if (!lib) return null;
  const all = s.library.filter((i) => i.libraryId === libId);
  const { items, from } = waiting(lib, all);
  const by = new Map<string, LibraryItem[]>();
  items.forEach((i) => { const k = shelf(i); by.set(k, [...(by.get(k) ?? []), i]); });
  const groups: OrganizeGroup[] = [...by.entries()]
    .sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]))
    .map(([title, list]) => {
      const runs = new Map<string, LibraryItem[]>();
      list.forEach((i) => { const r = runOf(i.name); if (r) runs.set(r, [...(runs.get(r) ?? []), i]); });
      const folders = [...runs.entries()].filter(([, xs]) => xs.length >= 3 && xs.length < list.length).map(([name, xs]) => ({ name, items: xs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })) }));
      const inFolder = new Set(folders.flatMap((f) => f.items.map((i) => i.id)));
      return { title, items: list.filter((i) => !inFolder.has(i.id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), folders };
    });
  return { libId, name: lib.name, count: items.length, groups, from };
}

type Undo = { sections: LibrarySection[]; placed: { id: string; libraryId?: string; sectionId?: string }[]; made: string[] };
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
const now = () => new Date().toISOString();

/** One group goes into place. Called once per group, so the folder is seen coming into order. */
export function applyGroup(plan: OrganizePlan, index: number, undo: Undo) {
  const g = plan.groups[index];
  if (!g) return;
  update((s) => {
    const lib = s.libraries.find((l) => l.id === plan.libId);
    if (!lib) return;
    let sec = lib.sections.find((x) => x.title.trim().toLowerCase() === g.title.toLowerCase());
    if (!sec) {
      const y = lib.sections.reduce((m, x) => Math.max(m, x.y + x.h), 0) + (lib.sections.length ? 80 : 0);
      sec = { id: uid('sec'), kind: 'custom', title: g.title, x: 0, y, w: 1000, h: 460 };
      lib.sections.push(sec);
    }
    const secId = sec.id;
    const move = (i: LibraryItem, libId: string, sectionId: string) => {
      const it = s.library.find((x) => x.id === i.id);
      if (!it) return;
      undo.placed.push({ id: it.id, libraryId: it.libraryId, sectionId: it.sectionId });
      it.libraryId = libId; it.sectionId = sectionId;
    };
    g.items.forEach((i) => move(i, lib.id, secId));
    g.folders.forEach((f) => {
      const id = uid('lbr');
      const inner = uid('sec');
      s.libraries.push({
        id, workspaceId: lib.workspaceId, ...(lib.ownerId ? { ownerId: lib.ownerId } : null), name: f.name, createdAt: now(), updatedAt: now(), by: 'ava',
        sections: [{ id: inner, kind: 'custom', title: g.title, x: 0, y: 0, w: 1000, h: 460 }], parentId: lib.id, sectionId: secId,
      });
      undo.made.push(id);
      f.items.forEach((i) => move(i, id, inner));
    });
    lib.updatedAt = now();
  });
}

/** the catch-all sections that are empty now have done their job */
export function finishOrganize(plan: OrganizePlan) {
  update((s) => {
    const lib = s.libraries.find((l) => l.id === plan.libId);
    if (!lib) return;
    lib.sections = lib.sections.filter((x) => !plan.from.includes(x.id) || s.library.some((i) => i.libraryId === lib.id && i.sectionId === x.id) || s.libraries.some((l) => l.parentId === lib.id && l.sectionId === x.id));
  });
}

export function startUndo(libId: string): Undo {
  const lib = getState().libraries.find((l) => l.id === libId);
  return { sections: structuredClone(lib?.sections ?? []), placed: [], made: [] };
}

/** everything back where it was: the things, the sections, and the folders that were made go */
export function undoOrganize(libId: string, undo: Undo) {
  update((s) => {
    const lib = s.libraries.find((l) => l.id === libId);
    if (!lib) return;
    lib.sections = undo.sections;
    undo.placed.forEach((p) => { const it = s.library.find((x) => x.id === p.id); if (it) { it.libraryId = p.libraryId; it.sectionId = p.sectionId; } });
    s.libraries = s.libraries.filter((l) => !undo.made.includes(l.id));
  });
}

/** the folders with the most waiting in them: what "organize" is offered for when no folder is on screen */
export function messyFolders(s: State, max = 3): Library[] {
  return s.libraries
    .filter((l) => l.workspaceId === s.workspaceId && (!l.ownerId || l.ownerId === s.viewer.personId))
    .map((l) => ({ l, n: planOrganize(s, l.id)?.count ?? 0 }))
    .filter((x) => x.n >= 3)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.l);
}
