/* What a project canvas keeps in this browser besides the store.
   - Where the automatic frames (Storyboard, References) were moved: `pos`, in the canvas's own key.
   - What the studio drew and dropped lives in the CanvasKit board (storageKey `project.<id>`). Boards made before
     the kit kept text, sticky notes and images under `nodes` in the same key as `pos`; they are converted into the
     kit's board once, the first time the canvas opens, and left where they were. */
import { readBoard, type BoardObject } from '@/canvaskit';

export type UserNode = { id: string; kind: 'text' | 'sticky' | 'image'; x: number; y: number; w: number; text: string; src?: string };
export type Doc = { nodes: UserNode[]; pos: Record<string, { x: number; y: number }> };

export const DOC_KEY = (pid: string) => `aivideo.canvas.${pid}`;
/** the CanvasKit storage key for a project's canvas */
export const BOARD_KEY = (pid: string) => `project.${pid}`;

function isNode(n: unknown): n is UserNode {
  if (!n || typeof n !== 'object') return false;
  const o = n as Record<string, unknown>;
  return typeof o.id === 'string' && (o.kind === 'text' || o.kind === 'sticky' || o.kind === 'image')
    && Number.isFinite(o.x) && Number.isFinite(o.y);
}

export function loadDoc(pid: string): Doc {
  try {
    const raw = localStorage.getItem(DOC_KEY(pid));
    if (raw) {
      const d = JSON.parse(raw) as Partial<Doc>;
      const nodes = (Array.isArray(d.nodes) ? d.nodes : []).filter(isNode).map((n) => ({
        ...n, w: Number.isFinite(n.w) && n.w > 40 ? n.w : n.kind === 'text' ? 420 : 240, text: typeof n.text === 'string' ? n.text : '',
      }));
      const pos: Doc['pos'] = {};
      if (d.pos && typeof d.pos === 'object') {
        Object.entries(d.pos).forEach(([k, v]) => { if (v && Number.isFinite(v.x) && Number.isFinite(v.y)) pos[k] = { x: v.x, y: v.y }; });
      }
      return { nodes, pos };
    }
  } catch { /* private mode or bad JSON: start empty */ }
  return { nodes: [], pos: {} };
}

/** keep the frames' positions; old nodes stay untouched beside them */
export function savePos(pid: string, pos: Doc['pos']) {
  try {
    const raw = localStorage.getItem(DOC_KEY(pid));
    const d = raw ? (JSON.parse(raw) as Partial<Doc>) : {};
    localStorage.setItem(DOC_KEY(pid), JSON.stringify({ nodes: Array.isArray(d.nodes) ? d.nodes : [], pos }));
  } catch { /* storage full or blocked */ }
}

/** the old nodes as CanvasKit objects (ids keep their tail so nothing that referenced them changes meaning) */
export function legacyObjects(pid: string): BoardObject[] {
  return loadDoc(pid).nodes.flatMap((n): BoardObject[] => {
    const id = `ck_${n.id.replace(/^cn_/, '')}`;
    const x = Math.round(n.x), y = Math.round(n.y);
    if (n.kind === 'image') return n.src && !n.src.startsWith('blob:') ? [{ id, kind: 'image', x, y, w: n.w, src: n.src, name: n.text || 'Image' }] : [];
    if (!n.text.trim()) return [];
    return [{ id, kind: n.kind, x, y, w: n.w, text: n.text }];
  });
}

/** what the studio put on a project's board, wherever it is stored (the phone list reads this) */
export function boardObjects(pid: string): BoardObject[] {
  return readBoard(BOARD_KEY(pid)) ?? legacyObjects(pid);
}
