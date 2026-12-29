/* Making and bringing media into the page. Whatever is made here is project media like any other: the Media Panel,
   the Canvas and the Editor all have it. The page only points at it, which is why a picture still being made shows
   up in its place the moment it is ready. */
import { actions, getState } from '@/data/store';
import { POOLS } from '@/data/seed';
import type { Aspect, DocMedia, GenKind, Project } from '@/data/types';
import { ASSET_MIME, type AssetRef } from '../media/assets';
import { ingest } from '../media/local';

/** where the project's media keeps what the page made, and what was dropped on it */
export const DOC_FOLDER = 'Doc';
export const BOARD_FOLDER = 'Storyboard';
const MODEL: Record<GenKind, string> = { image: 'Nano Banana Pro', video: 'H3 Max', audio: 'AIVideo Voice · Narrator' };
export const MAKE_LABEL: Record<GenKind, string> = { image: 'Image', video: 'Video', audio: 'Voice' };

export const dm = (): string => `dm_${Math.random().toString(36).slice(2, 9)}`;
export const esc = (t: string): string => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** width ÷ height */
export function ratioOf(kind: GenKind, aspect?: Aspect): number {
  if (aspect === '16:9') return 16 / 9;
  if (aspect === '1:1') return 1;
  if (aspect === '4:5') return 4 / 5;
  if (aspect === '9:16') return 9 / 16;
  if (aspect) { const [w, h] = aspect.split(':').map(Number); if (w > 0 && h > 0) return w / h; }
  return kind === 'image' ? 1 : 9 / 16;
}

/** start making from a few words: four pictures to choose from, or one clip, or one read */
export function makeItems(p: Project, kind: GenKind, prompt: string, count = kind === 'image' ? 4 : 1): DocMedia[] {
  const ids = actions.generate({ projectId: p.id, kind, prompt, model: MODEL[kind], aspect: kind === 'image' ? '1:1' : p.aspect, count, folder: DOC_FOLDER });
  return ids.map((gen) => ({ id: dm(), gen }));
}

/* DEMO ONLY: a storyboard frame is a still of one of the sample scenes, so that animating it gives that scene. */
const SCENES = POOLS.video.slice(0, 8);
let sceneTurn = 0;

/** one frame for each line, in the film's shape, standing over the line it shows */
export function makeBoard(p: Project, lines: string[]): DocMedia[] {
  return lines.map((text) => {
    const sc = SCENES[sceneTurn++ % SCENES.length];
    const [gen] = actions.generate({ projectId: p.id, kind: 'image', prompt: text, model: MODEL.image, aspect: '9:16', folder: BOARD_FOLDER, want: { src: sc.poster } });
    return { id: dm(), gen, text };
  });
}

/** a still becomes a clip; returns the clip's generation */
export function animate(p: Project, still: string, prompt: string, aspect: Aspect, folder = DOC_FOLDER): string {
  const sc = POOLS.video.find((v) => v.poster === still);
  const [gen] = actions.generate({
    projectId: p.id, kind: 'video', prompt, model: MODEL.video, aspect, folder,
    want: sc ? { src: sc.src, poster: sc.poster, duration: sc.duration } : undefined,
  });
  return gen;
}

/** something dragged from the Media Panel, as an item of the page */
export function itemFromAsset(p: Project, a: Pick<AssetRef, 'id' | 'kind' | 'src' | 'poster' | 'name'> & { duration?: number; aspect?: Aspect }): DocMedia {
  // the project's own media is pointed at; anything else (the Library, a frame of the board, a version) carries itself
  const own = getState().generations.some((g) => g.id === a.id && g.projectId === p.id) || a.id.startsWith('upl_');
  if (own) return { id: dm(), gen: a.id };
  return { id: dm(), kind: a.kind, src: a.src, poster: a.poster, name: a.name, duration: a.duration, aspect: a.aspect ?? (a.kind === 'video' ? '9:16' : undefined) };
}

/** what a drop or a paste carries: assets from the Media Panel, or files from the computer (kept in the project's media) */
export function itemsFromTransfer(p: Project, dt: DataTransfer): DocMedia[] {
  const raw = dt.getData(ASSET_MIME);
  if (raw) {
    try { return [itemFromAsset(p, JSON.parse(raw) as AssetRef)]; } catch { return []; }
  }
  const files = [...dt.files];
  if (!files.length) return [];
  return ingest(p.id, files, DOC_FOLDER).added.map((u) => ({ id: dm(), gen: u.id }));
}

export const carriesMedia = (dt: DataTransfer | null): boolean => !!dt && (dt.types.includes(ASSET_MIME) || dt.types.includes('Files'));
