/* What the media panel shows: everything a project can use, as one list of assets with a kind, a source and a
   place to open it. Dragging any of them carries 'text/aivideo-asset' JSON (the Canvas and the Library read it). */
import { useMemo, type DragEvent } from 'react';
import { KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Aspect, Project } from '@/data/types';
import { routes } from '@/app/router';
import type { TimelineAdd } from '@/shell/events';
import { isRetiredSound, shortName } from '../playground/model';
import { pathLabel } from './folders';
import { UPLOADS, type Upload } from './local';

export const ASSET_MIME = 'text/aivideo-asset';

/** What goes on 'text/aivideo-asset' when media is dragged out of the panel or the Playground. */
export type AssetRef = { id: string; kind: 'video' | 'image' | 'audio'; src: string; poster?: string; name: string; from: string };

export type AssetGroup = 'playground' | 'uploads' | 'library' | 'directions' | 'versions';
export type DrawerAsset = AssetRef & {
  group: AssetGroup;
  /** where it lives ('' for uploads, which live only in this panel) */
  href: string;
  label?: string;
  duration?: number;
  /** for sound: a voice take, or anything else (sound effects, uploads) */
  sound?: 'voice' | 'sound';
  aspect?: Aspect;
  /** generations and uploads carry their folder */
  folder?: string;
  /** kept with the project (made here, or footage someone brought in), not only in this browser */
  kept?: boolean;
  prompt?: string;
  createdAt?: string;
};

export const GROUPS: { key: AssetGroup; label: string }[] = [
  { key: 'playground', label: 'Generated' },
  { key: 'uploads', label: 'Uploads' },
  { key: 'library', label: 'From the Library' },
  { key: 'directions', label: 'Directions' },
  { key: 'versions', label: 'Versions' },
];

/** what was generated lives on the project's board */
const playground = (id: string) => routes.canvas(id);

/** Everything a project can use, newest generations first. */
export function useProjectAssets(project: Project): DrawerAsset[] {
  const s = useAppState();
  return useMemo(() => {
    const out: DrawerAsset[] = [];
    sel.generations(s, project.id).forEach((g) => {
      if (g.status !== 'ready' || !g.src || isRetiredSound(g)) return;
      // what a person brought in (client footage, references) is an upload, not something the project generated
      const made = g.upload ? 'Uploaded' : 'Generated';
      out.push({
        id: g.id, kind: g.kind, src: g.src, poster: g.poster ?? (g.kind === 'image' ? g.src : undefined), name: g.upload ? g.prompt : shortName(g.prompt),
        from: g.folder ? `${made} · ${pathLabel(g.folder)}` : made, group: g.upload ? 'uploads' : 'playground', href: g.upload ? '' : `${playground(project.id)}?g=${g.id}`,
        duration: g.duration, sound: g.kind === 'audio' ? (g.upload ? 'sound' : 'voice') : undefined, aspect: g.kind === 'image' ? '1:1' : g.aspect,
        folder: g.folder, prompt: g.prompt, createdAt: g.createdAt, kept: true,
      });
    });
    sel.library(s, undefined, project.workspaceId).filter((i) => i.usedIn.includes(project.id)).forEach((i) => {
      const base = { name: i.name, from: KIND_LABEL[i.kind].one, group: 'library' as const, href: routes.libraryItem(i.id, i.libraryId), createdAt: i.createdAt };
      if (i.audio) out.push({ ...base, id: i.id, kind: 'audio', src: i.audio, sound: i.kind === 'voice' ? 'voice' : 'sound', duration: i.voice?.takes[0]?.duration });
      else if (i.video) out.push({ ...base, id: i.id, kind: 'video', src: i.video, poster: i.images[0], aspect: '9:16' });
      else i.images.slice(0, 2).forEach((src, k) => out.push({ ...base, id: `${i.id}_${k}`, kind: 'image', src, poster: src, aspect: '1:1' }));
    });
    sel.directions(s, project.id).forEach((d) => d.images.forEach((src, i) => out.push({
      id: `${d.id}_${i}`, kind: 'image', src, poster: src, name: `${d.code} ${d.title} ${i + 1}`, label: `${d.code} · ${d.title}`,
      from: d.code, group: 'directions', href: routes.present(project.id, d.id), aspect: '1:1',
    })));
    const tls = sel.timelines(s, project.id);
    const many = tls.length > 1;
    (tls.length ? tls : [undefined]).forEach((tl) => {
      [...sel.versions(s, project.id, tl?.id)].reverse().forEach((v) => out.push({
        id: v.id, kind: 'video', src: v.src, poster: v.poster,
        name: many && tl ? `${project.title} · ${tl.name} v${v.n}` : `${project.title} v${v.n}`,
        label: many && tl ? `${tl.name} v${v.n}` : `v${v.n}`,
        from: many && tl ? `Versions · ${tl.name}` : 'Versions',
        group: 'versions', href: routes.project(project.id, { tl: many ? tl?.id : undefined, v: v.n }), duration: v.duration,
        aspect: v.aspect ?? tl?.aspect ?? project.aspect, createdAt: v.createdAt,
      }));
    });
    return out;
  }, [s, project.id, project.title, project.workspaceId, project.aspect]);
}

export function uploadAsset(u: Upload): DrawerAsset {
  return {
    id: u.id, kind: u.kind, src: u.src, poster: u.poster ?? (u.kind === 'image' ? u.src : undefined), name: u.name,
    from: u.folder === UPLOADS ? 'Uploaded' : `Uploaded · ${pathLabel(u.folder)}`, group: 'uploads', href: '', duration: u.duration,
    sound: u.kind === 'audio' ? 'sound' : undefined, aspect: u.kind === 'image' ? '1:1' : u.aspect ?? '16:9', folder: u.folder, createdAt: u.createdAt,
  };
}

/** The timeline item for an asset: pictures and clips go on the video lane, a voice on the voice lane, other sound on the Sound lane (TIMELINE_ADD calls it 'music'). */
export function laneItem(a: DrawerAsset): TimelineAdd {
  const label = a.label ?? a.name;
  if (a.kind === 'audio') return { lane: a.sound === 'voice' ? 'voice' : 'music', label, src: a.src, duration: a.duration };
  return { lane: 'video', label, src: a.src, poster: a.poster, duration: a.duration ?? (a.kind === 'image' ? 5 : undefined) };
}

/** A still to show for an asset: its poster, or the picture itself. Never a clip's file, which an <img> can't draw. */
export const stillOf = (a: Pick<AssetRef, 'kind' | 'src' | 'poster'>): string | undefined => a.poster ?? (a.kind === 'image' ? a.src : undefined);

/** What is being dragged out of the panel right now. While something is dragged over a target the browser hides
    the payload; this is how the player and the timeline can show what is coming before it is dropped. */
let carried: DrawerAsset | null = null;
export const dragged = (): DrawerAsset | null => carried;
const letGo = () => { window.setTimeout(() => { carried = null; }, 0); window.removeEventListener('dragend', letGo); window.removeEventListener('drop', letGo); };

export function dragAsset(a: DrawerAsset, e: DragEvent<HTMLElement>, ghost?: HTMLElement | null) {
  carried = a;
  window.addEventListener('dragend', letGo); window.addEventListener('drop', letGo);
  // the canvas keeps what it receives: prefer a still that outlives this session over an object URL
  const payload: AssetRef = { id: a.id, kind: a.kind, src: a.src, poster: a.poster, name: a.label ?? a.name, from: a.from };
  e.dataTransfer.setData(ASSET_MIME, JSON.stringify(payload));
  try { if (!a.src.startsWith('blob:')) e.dataTransfer.setData('text/uri-list', new URL(a.src, window.location.origin).href); } catch { /* relative src */ }
  e.dataTransfer.setData('text/plain', a.label ?? a.name);
  // copy onto the timeline, the canvas or the prompt; move into a folder (a drop is refused unless its effect is allowed here)
  e.dataTransfer.effectAllowed = 'copyMove';
  const g = ghost ?? e.currentTarget;
  const r = g.getBoundingClientRect();
  try { e.dataTransfer.setDragImage(g, Math.max(0, e.clientX - r.left), Math.max(0, e.clientY - r.top)); } catch { /* old engines */ }
}

/** Read a dragged asset, if that's what it is. */
export function readDrag(e: DragEvent<HTMLElement>): AssetRef | null {
  const raw = e.dataTransfer.getData(ASSET_MIME);
  if (!raw) return null;
  try { return JSON.parse(raw) as AssetRef; } catch { return null; }
}
export const isAssetDrag = (e: DragEvent<HTMLElement>) => e.dataTransfer.types.includes(ASSET_MIME);
export const isFileDrag = (e: DragEvent<HTMLElement>) => e.dataTransfer.types.includes('Files');

/** height ÷ width of a tile: images are square, clips keep their shape */
export function tileRatio(kind: 'video' | 'image' | 'audio', aspect?: Aspect): number {
  if (kind === 'image') return 1;
  const [w, h] = sidesOf(aspect);
  return h / w;
}
/** the two sides of a shape, as written ("21:9" is 21 and 9); 9 and 16 when there is none */
export const sidesOf = (aspect?: Aspect): [number, number] => {
  const [w, h] = (aspect ?? '9:16').split(':').map(Number);
  return w > 0 && h > 0 ? [w, h] : [9, 16];
};
export const ratioCss = (kind: 'video' | 'image' | 'audio', aspect?: Aspect) => { const [w, h] = kind === 'image' ? [1, 1] : sidesOf(aspect); return `${w} / ${h}`; };
