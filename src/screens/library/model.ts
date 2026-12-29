/* The Library's own bookkeeping on top of the store: which library a workspace opens, where a new thing goes,
   the presets a section can be and the words its header uses, and the canvas board (CanvasKit) each library has. */
import type { Library, LibraryItem, LibraryKind, LibrarySection, State } from '@/data/types';
import { actions, getState, KIND_LABEL, sel } from '@/data/store';
import { readBoard, type BoardObject } from '@/canvaskit';
import { lsDel, lsGet } from './bits';
import { fits, type IntakeMedia } from './intake';
import { belowAll, defaultSize, defaultTitle, storedRects, type SectionKind } from './layout';

export const lastKey = (ws: string) => `aivideo.library.last.${ws}`;
/** the CanvasKit storage key of a library's canvas (camera, and what people draw, comment and stamp on it) */
export const boardKey = (lib: string) => `library.${lib}`;
/* before the canvas kit: a library's camera and its text notes */
const oldCamKey = (lib: string) => `aivideo.library.camera.${lib}`;
const notesKey = (lib: string) => `aivideo.library.notes.${lib}`;

/** a deleted library leaves nothing behind in this browser. The kit's own keys are `aivideo.ck.board.<key>` and
    `aivideo.ck.camera.<key>` (see src/canvaskit/board.ts). */
export function forgetLibrary(lib: string) {
  lsDel(oldCamKey(lib));
  lsDel(notesKey(lib));
  lsDel(`aivideo.ck.board.${boardKey(lib)}`);
  lsDel(`aivideo.ck.camera.${boardKey(lib)}`);
}

/** What a thing is made of: a voice is audio, a skill is text, everything else is pictures. Pictures move freely
    between characters, products, styles and brand; a voice stays a voice and a skill stays a skill. */
export const itemMedia = (i: LibraryItem): IntakeMedia => {
  if (i.kind === 'file') return i.file?.type === 'audio' ? 'audio' : i.file?.type === 'code' || i.file?.type === 'other' ? 'text' : 'image';
  return i.kind === 'voice' ? 'audio' : i.kind === 'skill' ? 'text' : 'image';
};
/** can a section of kind `k` hold this thing? (a custom section holds anything) */
export const canHold = (k: SectionKind, i: LibraryItem) => k === 'custom' || k === 'file' || fits(itemMedia(i), k);
/** the kinds a thing can become */
export const kindsFor = (i: LibraryItem): LibraryKind[] => [
  ...(i.kind === 'file' ? (['file'] as LibraryKind[]) : []),
  ...(['brand', 'character', 'product', 'style', 'voice', 'skill'] as LibraryKind[]).filter((k) => fits(itemMedia(i), k)),
];

/** the order sections are offered in */
export const PRESETS: LibraryKind[] = ['character', 'voice', 'product', 'style', 'brand', 'skill'];
export const SECTION_KINDS: SectionKind[] = [...PRESETS, 'custom'];
/** what a custom section's "Add" can make */
export const MAKE_ANY: LibraryKind[] = ['character', 'voice', 'product', 'style', 'brand', 'skill'];

export const sectionIcon = (k: SectionKind) => (k === 'custom' ? 'layers' : KIND_LABEL[k].icon);
export const sectionKindLabel = (k: SectionKind) => (k === 'custom' ? 'Custom' : KIND_LABEL[k].many);
/** "Characters", "Brand", "Custom section" */
export const sectionMenuLabel = (k: SectionKind) => (k === 'custom' ? 'Custom section' : KIND_LABEL[k].many);
export const SECTION_HINT: Record<SectionKind, string> = {
  character: 'People who appear in the videos',
  voice: 'Narrators, cloned voices, takes',
  product: 'Product shots and cut-outs',
  style: 'Images that share a look',
  brand: 'Logo, colours and type',
  skill: 'Instructions AVA and Claude follow',
  custom: 'Holds any kind of thing',
  file: 'Clips, pictures, sound and documents',
};

/** a kind in a sentence: "character", "voice", "brand item" */
export const oneWord = (k: LibraryKind) => (k === 'brand' ? 'brand item' : KIND_LABEL[k].one.toLowerCase());
/** The one action every section header has, in the same place: "Add character", "Add voice", "Add to brand".
    A custom section says "Add" and asks what kind first. */
export const addLabel = (k: SectionKind) => (k === 'custom' ? 'Add' : k === 'brand' ? 'Add to brand' : `Add ${KIND_LABEL[k].one.toLowerCase()}`);

/** the brand kit a new library can start with: the six presets, laid out like Greenlight's */
export const BRAND_KIT: { kind: LibraryKind; x: number; y: number; w: number; h: number }[] = [
  { kind: 'brand', x: 0, y: 0, w: 1000, h: 380 },
  { kind: 'character', x: 1080, y: 0, w: 720, h: 560 },
  { kind: 'product', x: 0, y: 460, w: 1000, h: 560 },
  { kind: 'voice', x: 1080, y: 640, w: 720, h: 380 },
  { kind: 'style', x: 0, y: 1100, w: 1000, h: 520 },
  { kind: 'skill', x: 1080, y: 1100, w: 720, h: 520 },
];

/** everything placed in one library */
export const itemsOf = (s: State, libId: string): LibraryItem[] => s.library.filter((i) => i.libraryId === libId);

/** the section an item sits in, if it still exists */
export function sectionOf(s: State, item: LibraryItem): { lib: Library; sec: LibrarySection } | undefined {
  const lib = sel.libraryById(s, item.libraryId);
  const sec = lib?.sections.find((x) => x.id === item.sectionId);
  return lib && sec ? { lib, sec } : undefined;
}

/** Things saved from projects, AVA or Claude arrive without a place. They go to the workspace's first library,
    in the first section of their kind (a section is added when there is none). */
export function unplaced(s: State): LibraryItem[] {
  return sel.library(s).filter((i) => !sectionOf(s, i) || sel.libraryById(s, i.libraryId)?.workspaceId !== i.workspaceId);
}

/** The first section of `kind` in a library, or a new one. `spot` picks where a new one goes (the canvas knows
    what's on screen); without it, it goes below everything. */
export function ensureSection(libId: string, kind: LibraryKind, spot?: (w: number, h: number) => { x: number; y: number } | null): { id: string; created: boolean } {
  const lib = sel.libraryById(getState(), libId);
  const have = lib?.sections.find((x) => x.kind === kind);
  if (have) return { id: have.id, created: false };
  const size = defaultSize(kind);
  const at = spot?.(size.w, size.h) ?? (lib ? belowAll(storedRects(lib)) : { x: 0, y: 0 });
  const id = actions.addSection(libId, { kind, title: defaultTitle(kind), x: at.x, y: at.y, w: size.w, h: size.h });
  return { id, created: true };
}

export function fileUnplaced(s: State) {
  const list = unplaced(s);
  if (!list.length) return;
  let libs = sel.libraries(s);
  if (!libs.length) {
    actions.createLibrary(`${sel.workspace(s).name} library`, 'Things saved from projects, AVA and Claude.');
    libs = sel.libraries(getState());
  }
  list.forEach((it) => {
    const own = sel.libraryById(getState(), it.libraryId);
    const lib = own && own.workspaceId === it.workspaceId ? own : libs[0];
    if (!lib) return;
    const { id } = ensureSection(lib.id, it.kind);
    actions.placeItem(it.id, lib.id, id);
  });
}

/* ---------- the canvas board (CanvasKit) ---------- */

type OldNote = { id: string; x: number; y: number; w: number; text: string };

/** The text notes a library canvas kept before the kit, as kit sticky notes. The canvas converts them once, the
    first time it opens (seedObjects); the old key is left as it was. */
export function legacyNotes(lib: string): BoardObject[] {
  try {
    const raw = lsGet(notesKey(lib));
    const v = raw ? (JSON.parse(raw) as OldNote[]) : [];
    if (!Array.isArray(v)) return [];
    return v
      .filter((n) => n && typeof n.id === 'string' && Number.isFinite(n.x) && Number.isFinite(n.y) && typeof n.text === 'string' && n.text.trim())
      .map((n) => ({ id: `ck_${n.id.replace(/^cn_/, '')}`, kind: 'sticky' as const, x: Math.round(n.x), y: Math.round(n.y), w: Number.isFinite(n.w) && n.w > 120 ? n.w : 240, text: n.text }));
  } catch { return []; }
}

/** what people wrote on a library's canvas (text and sticky notes), for the phone list */
export function boardNotes(lib: string): { id: string; text: string }[] {
  const objs = readBoard(boardKey(lib)) ?? legacyNotes(lib);
  return objs
    .filter((o): o is Extract<BoardObject, { kind: 'text' | 'sticky' }> => (o.kind === 'text' || o.kind === 'sticky') && !o.hidden && !!o.text.trim())
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((o) => ({ id: o.id, text: o.text }));
}
