/* A library canvas (desktop and tablets), on the shared CanvasKit: the same canvas, island, menus, zoom pill, dot
   grid, Layers panel, comments, stamps, shapes, frames and text as a project's Canvas. The library brings its own
   content: the title block and its sections. A section is a frame on the canvas: the studio drags it by its header,
   pulls its corner to resize it, renames it with a double-click; inside it, every item is the same square tile in
   one even grid. Something new is made in a sheet that floats above the canvas. Moving the camera never re-renders React
   (the kit writes one transform a frame). */
import {
  memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type FocusEvent as RFocusEvent, type MutableRefObject, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { Library, LibraryItem, LibraryKind } from '@/data/types';
import { actions, KIND_LABEL } from '@/data/store';
import { routes, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { copyText, toast } from '@/ui/toast';
import { CanvasStage, useCkSelected, type BoardObject, type CanvasStageHandle, type LayerEntry, type MenuEntry } from '@/canvaskit';
import { emptyCopy, kindWord, reducedMotion, things } from './bits';
import { SectionButton } from './Chrome';
import {
  addLabel, boardKey, canHold, legacyNotes, MAKE_ANY, oneWord, SECTION_HINT, sectionIcon, sectionMenuLabel, SECTION_KINDS,
} from './model';
import {
  freeSpot, HEAD, layoutLibrary, SEC_MIN_H, SEC_MIN_W, snap, TITLE, union,
  type Placed, type Rect, type SecLayout, type SectionKind,
} from './layout';
import { SectionHead, type SectionOps } from './SectionHead';
import { Tile, TileBody } from './Tiles';

export type LibCanvasApi = {
  flyToSection: (id: string) => void;
  /** frame these items */
  fitIds: (ids: string[]) => void;
  /** bring an item into view if it isn't */
  reveal: (id: string) => void;
  /** where a new w × h section goes: the middle of what's on screen, or the nearest free spot */
  spotFor: (w: number, h: number) => { x: number; y: number };
};

/** room the floating chrome takes: the top bar, the island, the zoom pill (fit and fly-to keep clear of it) */
const INSETS = { t: 76, l: 96, b: 76, r: 32 };
const EMPTY_CARD: Rect = { x: 0, y: 0, w: 760, h: 236 };
const UPLOADS = 'image/*,audio/*,video/*,.md,.markdown,.txt';

type TileG = {
  pid: number; itemId: string; secId: string; sx: number; sy: number; lx: number; ly: number; px: number; py: number;
  touch: boolean; mode: 'wait' | 'pan' | 'drag'; timer: number; offX: number; offY: number;
};
type ResizeG = { pid: number; secId: string; sx: number; sy: number; w0: number; h0: number; w: number; h: number };

export function LibraryCanvas({
  lib, wsName, items, hits, studio, selectedId, fresh, overSec, focusSec, renaming, onRenaming, ops,
  rightInset, zoomLift, apiRef, onOpen, onMoveItem, onDeleteItem, onAddSection, onFiles, onKeyDown, chrome,
}: {
  lib: Library;
  wsName: string;
  /** what's placed in this library */
  items: LibraryItem[];
  hits: Set<string> | null;
  studio: boolean;
  selectedId?: string;
  fresh: Set<string>;
  /** a file is being dragged over this section */
  overSec: string | null;
  /** fly to this section and light it up (n changes each time) */
  focusSec: { id: string; n: number } | null;
  renaming: string | null;
  onRenaming: (id: string | null) => void;
  ops: SectionOps;
  /** the inspector's width: the zoom pill and fly-to keep clear of it */
  rightInset: number;
  zoomLift: number;
  apiRef: MutableRefObject<LibCanvasApi | null>;
  onOpen: (id: string) => void;
  onMoveItem: (id: string, toSec: string) => void;
  onDeleteItem: (item: LibraryItem) => void;
  onAddSection: (kind: SectionKind) => void;
  /** files dropped on the canvas, or chosen in + › Upload files… */
  onFiles: (files: File[]) => void;
  /** the page's own keys (Esc steps back), asked before the canvas's */
  onKeyDown: (e: KeyboardEvent) => boolean;
  chrome: ReactNode;
}) {
  const stage = useRef<CanvasStageHandle>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const objs = useRef<BoardObject[]>([]);
  const insets = useMemo(() => ({ ...INSETS, r: INSETS.r + rightInset }), [rightInset]);

  /* ---------- layout ---------- */

  const [resize, setResize] = useState<{ id: string; w: number; h: number } | null>(null);
  const layout = useMemo(
    () => layoutLibrary(lib, items, { resize }),
    [lib, items, resize],
  );
  const empty = !lib.sections.length;

  /* latest values for handlers the kit and the window keep */
  const L = useRef({ lib, items, layout, studio, insets, ops, onOpen, onMoveItem, onDeleteItem, onFiles, onKeyDown, onRenaming });
  L.current = { lib, items, layout, studio, insets, ops, onOpen, onMoveItem, onDeleteItem, onFiles, onKeyDown, onRenaming };

  /* ---------- the camera, through the kit's handle ---------- */

  /** Move the camera by dx, dy screen pixels at the same zoom. The kit's handle has no pan of its own yet, so this
      asks it to frame the rect that is exactly the visible area, moved (see "needs": a panBy on the handle). */
  const panBy = (dx: number, dy: number) => {
    const h = stage.current, box = boxRef.current;
    if (!h || !box || (!dx && !dy)) return;
    const c = h.getCamera(), ins = L.current.insets;
    const aw = Math.max(120, box.clientWidth - ins.l - ins.r), ah = Math.max(120, box.clientHeight - ins.t - ins.b);
    const x = c.x + dx, y = c.y + dy, z = c.z;
    h.flyTo({ x: (ins.l - x) / z, y: (ins.t - y) / z, w: aw / z, h: ah / z }, { animate: false, maxZoom: z, pad: 0 });
  };

  /** The first look at a library: its whole width from the title down, as far as the window reaches. Everything
      at once would be too small to read on a library of any size; this is large enough to read, and the rest is a
      scroll away. */
  const firstView = useCallback(({ w: aw, h: ah }: { w: number; h: number }): Rect | null => {
    const lay = L.current.layout;
    if (!lay.sections.length) return null;
    const x0 = Math.min(TITLE.x, ...lay.sections.map((x) => x.x));
    const x1 = Math.max(TITLE.x + 1, ...lay.sections.map((x) => x.x + x.w));
    const bottom = Math.max(...lay.sections.map((x) => x.y + x.h));
    const w = x1 - x0;
    const h = (w + 48) * (ah / aw) - 48;
    // everything already fits at that size: frame it all, as usual
    if (bottom - TITLE.y <= h) return null;
    return { x: x0, y: TITLE.y, w, h: Math.max(1, h) };
  }, []);

  const itemRect = (id: string): Rect | null => {
    const p = L.current.layout.items.get(id);
    return p ? { x: p.wx, y: p.wy, w: p.w, h: p.h } : null;
  };
  apiRef.current = {
    flyToSection: (id) => { const s = L.current.layout.byId.get(id); if (s) stage.current?.flyTo({ x: s.x, y: s.y, w: s.w, h: s.h }, { pad: 32 }); },
    fitIds: (ids) => { const u = union(ids.map(itemRect)); if (u) stage.current?.flyTo(u, { pad: 48 }); },
    reveal: (id) => { const r = itemRect(id); if (r) stage.current?.reveal(r); },
    spotFor: (w, h) => {
      const lay = L.current.layout;
      // the first section starts the board, right under the title
      if (!lay.sections.length) return { x: 0, y: 0 };
      const drawn = objs.current.map((o) => stage.current?.rectOf(o.id) ?? null);
      return freeSpot([TITLE, ...lay.sections, ...drawn.filter((r): r is Rect => !!r)], w, h, stage.current?.viewCenter() ?? { x: 0, y: 0 });
    },
  };

  /* ---------- fly to a section when asked (a new section, /library/:kind, the inspector's "Move to") ---------- */

  const [flash, setFlash] = useState<{ id: string; n: number } | null>(null);
  const handled = useRef(0);
  useEffect(() => {
    if (!focusSec || focusSec.n === handled.current || !layout.byId.has(focusSec.id)) return;
    handled.current = focusSec.n;
    apiRef.current?.flyToSection(focusSec.id);
    stage.current?.select([`sec:${focusSec.id}`]);
    setFlash({ id: focusSec.id, n: focusSec.n });
  }, [focusSec?.n, layout]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- a tile's own gestures: drag it to another section (studio), or pan with a finger ---------- */

  const tg = useRef<TileG | null>(null);
  const rz = useRef<ResizeG | null>(null);
  const suppress = useRef(false);
  const raf = useRef(0);
  const rzRaf = useRef(0);
  const [dragging, setDragging] = useState<{ id: string; secId: string } | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const overRef = useRef<string | null>(null);
  const landing = useRef<{ id: string; wx: number; wy: number } | null>(null);
  const attached = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void; down: (e: PointerEvent) => void } | null>(null);

  const later = (fn: () => void) => window.setTimeout(fn, 0);
  const suppressClick = () => { suppress.current = true; later(() => { suppress.current = false; }); };

  const z = () => stage.current?.getCamera().z ?? 1;

  const loop = () => {
    raf.current = 0;
    const G = tg.current, box = boxRef.current?.getBoundingClientRect();
    if (!G || G.mode !== 'drag') return;
    // near an edge of the canvas: the camera follows
    if (box && G.px >= box.left && G.px <= box.right && G.py >= box.top && G.py <= box.bottom) {
      const edge = 64;
      let vx = 0, vy = 0;
      if (G.px < box.left + edge) vx = (box.left + edge - G.px) / edge; else if (G.px > box.right - edge) vx = -(G.px - box.right + edge) / edge;
      if (G.py < box.top + edge) vy = (box.top + edge - G.py) / edge; else if (G.py > box.bottom - edge) vy = -(G.py - box.bottom + edge) / edge;
      if (vx || vy) panBy(vx * 14, vy * 14);
    }
    const gh = ghostRef.current;
    if (gh) placeGhost(gh, G, z());
    const el = document.elementFromPoint(G.px, G.py) as HTMLElement | null;
    const sid = el?.closest<HTMLElement>('[data-sec]')?.dataset.sec ?? null;
    const over = sid && sid !== G.secId ? sid : null;
    if (over !== overRef.current) { overRef.current = over; setDragOver(over); }
    raf.current = requestAnimationFrame(loop);
  };

  const beginDrag = (G: TileG) => {
    window.clearTimeout(G.timer);
    G.mode = 'drag';
    suppress.current = true;
    if (G.touch) navigator.vibrate?.(8);
    setDragging({ id: G.itemId, secId: G.secId });
    if (!raf.current) raf.current = requestAnimationFrame(loop);
  };

  const detach = () => {
    const a = attached.current;
    if (!a) return;
    window.removeEventListener('pointermove', a.move);
    window.removeEventListener('pointerup', a.up);
    window.removeEventListener('pointercancel', a.up);
    window.removeEventListener('pointerdown', a.down, true);
    attached.current = null;
  };

  const finishTile = (cancel: boolean) => {
    const G = tg.current;
    if (!G) return;
    tg.current = null;
    window.clearTimeout(G.timer);
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    if (G.mode === 'drag') {
      const over = overRef.current;
      overRef.current = null;
      setDragOver(null);
      setDragging(null);
      if (!cancel && over) {
        const c = L.current;
        const it = c.items.find((i) => i.id === G.itemId);
        const sec = c.layout.byId.get(over);
        if (it && sec && !canHold(sec.kind, it)) {
          // a voice stays a voice and a skill stays a skill: it goes back where it was
          toast(`${sec.title} holds ${kindWord(sec.kind as LibraryKind, 2)}. ${it.name} stays where it was.`);
        } else if (it && sec) {
          const k = z();
          const p = stage.current?.screenToWorld(G.px - G.offX * k, G.py - G.offY * k);
          if (p) landing.current = { id: G.itemId, wx: p.x, wy: p.y };
          c.onMoveItem(G.itemId, over);
        }
      }
    }
    if (G.mode !== 'wait') suppressClick();
  };

  const finishResize = (cancel: boolean) => {
    const R = rz.current;
    if (!R) return;
    rz.current = null;
    cancelAnimationFrame(rzRaf.current);
    rzRaf.current = 0;
    boxRef.current?.classList.remove('is-resizing');
    suppressClick();
    if (!cancel && (R.w !== R.w0 || R.h !== R.h0)) actions.updateSection(L.current.lib.id, R.secId, { w: R.w, h: R.h });
    setResize(null);
  };

  const H = useRef({ onMove: (_e: PointerEvent) => {}, onUp: (_e: PointerEvent) => {}, onOther: (_e: PointerEvent) => {} });
  H.current = {
    onMove: (e) => {
      const R = rz.current;
      if (R && e.pointerId === R.pid) {
        const k = z();
        R.w = Math.max(SEC_MIN_W, snap(R.w0 + (e.clientX - R.sx) / k));
        R.h = Math.max(SEC_MIN_H, snap(R.h0 + (e.clientY - R.sy) / k));
        if (!rzRaf.current) rzRaf.current = requestAnimationFrame(() => { rzRaf.current = 0; const Q = rz.current; if (Q) setResize({ id: Q.secId, w: Q.w, h: Q.h }); });
        return;
      }
      const G = tg.current;
      if (!G || e.pointerId !== G.pid) return;
      if (e.pointerType === 'mouse' && e.buttons === 0) { H.current.onUp(e); return; }
      G.px = e.clientX; G.py = e.clientY;
      const d = Math.hypot(e.clientX - G.sx, e.clientY - G.sy);
      if (G.mode === 'wait') {
        if (G.touch && d > 8) { window.clearTimeout(G.timer); G.mode = 'pan'; }
        else if (!G.touch && d > 5) beginDrag(G);
      }
      if (G.mode === 'pan') panBy(e.clientX - G.lx, e.clientY - G.ly);
      G.lx = e.clientX; G.ly = e.clientY;
    },
    onUp: (e) => {
      const cancel = e.type === 'pointercancel';
      if (rz.current && e.pointerId === rz.current.pid) finishResize(cancel);
      if (tg.current && e.pointerId === tg.current.pid) finishTile(cancel);
      if (!rz.current && !tg.current) detach();
    },
    // a second finger: the tile lets go (the kit doesn't see the first finger, so there's no pinch from a tile)
    onOther: (e) => {
      if (tg.current && e.pointerId !== tg.current.pid) finishTile(true);
      if (rz.current && e.pointerId !== rz.current.pid) finishResize(true);
      if (!rz.current && !tg.current) detach();
    },
  };

  const attach = () => {
    if (attached.current) return;
    const move = (e: PointerEvent) => H.current.onMove(e);
    const up = (e: PointerEvent) => H.current.onUp(e);
    const down = (e: PointerEvent) => H.current.onOther(e);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('pointerdown', down, true);
    attached.current = { move, up, down };
  };

  useEffect(() => () => {
    detach();
    cancelAnimationFrame(raf.current);
    cancelAnimationFrame(rzRaf.current);
    if (tg.current) window.clearTimeout(tg.current.timer);
    tg.current = null;
    rz.current = null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** a press on a tile (the kit leaves tiles to us: data-ck-own) */
  const onTilePress = useCallback((e: RPointerEvent<HTMLElement>, itemId: string) => {
    const c = L.current;
    if (tg.current || rz.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // the tile's own controls (play, colour dots) do their own thing
    if ((e.target as HTMLElement).closest('button:not(.lb-it-open)')) return;
    const touch = e.pointerType === 'touch';
    // a client's click only opens it; a finger can still pan the board from a tile
    if (!touch && !c.studio) return;
    const p = c.layout.items.get(itemId);
    if (!p) return;
    const r = e.currentTarget.getBoundingClientRect(), k = z();
    const G: TileG = {
      pid: e.pointerId, itemId, secId: p.secId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, px: e.clientX, py: e.clientY,
      touch, mode: 'wait', timer: 0, offX: (e.clientX - r.left) / k, offY: (e.clientY - r.top) / k,
    };
    // a long press lifts it on a touch screen
    if (touch && c.studio) G.timer = window.setTimeout(() => { if (tg.current === G && G.mode === 'wait') beginDrag(G); }, 380);
    tg.current = G;
    attach();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** the corner of a section */
  const onResizePress = useCallback((e: RPointerEvent<HTMLElement>, secId: string) => {
    if (!L.current.studio || tg.current || rz.current) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const s = L.current.layout.byId.get(secId);
    if (!s) return;
    e.preventDefault();
    // from what's on screen: a frame that grew to fit its things starts from its grown height
    rz.current = { pid: e.pointerId, secId, sx: e.clientX, sy: e.clientY, w0: s.w, h0: s.h, w: s.w, h: s.h };
    boxRef.current?.classList.add('is-resizing');
    attach();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const open = useCallback((id: string) => { if (!suppress.current) L.current.onOpen(id); }, []);

  /* the ghost appears where the tile was lifted */
  useLayoutEffect(() => {
    const G = tg.current, gh = ghostRef.current;
    if (!dragging || !gh || !G || G.mode !== 'drag') return;
    placeGhost(gh, G, z());
  }, [dragging]); // eslint-disable-line react-hooks/exhaustive-deps

  /* a tile dropped into another section glides from where it was dropped to its place in the grid */
  useLayoutEffect(() => {
    const land = landing.current;
    if (!land) return;
    const p = layout.items.get(land.id);
    const s = p ? layout.byId.get(p.secId) : undefined;
    if (!p || !s) return;
    landing.current = null;
    const el = boxRef.current?.querySelector<HTMLElement>(`[data-tile][data-id="${CSS.escape(land.id)}"]`);
    if (!el || reducedMotion()) return;
    const target = el.style.transform;
    el.style.transition = 'none';
    el.style.transform = `translate(${land.wx - s.x}px, ${land.wy - s.y}px)`;
    void el.offsetWidth;
    el.style.transition = '';
    el.style.transform = target;
  }, [layout]);

  /* ---------- keyboard focus inside a section: bring what has focus into view (not the whole section) ---------- */

  const onFocusIn = useCallback((e: RFocusEvent<HTMLElement>) => {
    // the kit would bring the whole section into view; inside a big one, only what has focus needs to be
    e.stopPropagation();
    const el = e.target as HTMLElement;
    // a name being edited is already where the camera flew to show them
    if (!el.matches(':focus-visible') || el.closest('.lb-sh-tin')) return;
    const h = stage.current;
    if (!h) return;
    const tile = el.closest<HTMLElement>('[data-tile]')?.dataset.id;
    if (tile) { apiRef.current?.reveal(tile); return; }
    const r = el.getBoundingClientRect();
    const a = h.screenToWorld(r.left, r.top), b = h.screenToWorld(r.right, r.bottom);
    h.reveal({ x: a.x, y: a.y, w: Math.max(1, b.x - a.x), h: Math.max(1, b.y - a.y) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- what the kit asks of this host ---------- */

  const onMoveNodes = useCallback((keys: string[], dx: number, dy: number) => {
    const c = L.current;
    keys.forEach((k) => {
      if (!k.startsWith('sec:')) return;
      const s = c.layout.byId.get(k.slice(4));
      // from where it is drawn (a frame above may have pushed it down)
      if (s) actions.updateSection(c.lib.id, s.id, { x: snap(s.x + dx), y: snap(s.y + dy) });
    });
  }, []);

  const onActivate = useCallback((key: string) => {
    if (key.startsWith('sec:')) apiRef.current?.flyToSection(key.slice(4));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = useCallback((e: KeyboardEvent): boolean => {
    const c = L.current;
    if (c.onKeyDown(e)) return true;
    // Delete takes a selected section with it (undoable from the toast); the kit deletes what was drawn
    if ((e.key === 'Delete' || e.key === 'Backspace') && c.studio && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const sel = stage.current?.getSelection() ?? [];
      const secs = sel.filter((k) => k.startsWith('sec:'));
      if (!secs.length) return false;
      e.preventDefault();
      secs.forEach((k) => c.ops.remove(k.slice(4)));
      return secs.length === sel.length;
    }
    return false;
  }, []);

  const contextMenu = useCallback((key: string | null, target: HTMLElement): MenuEntry[] => {
    const c = L.current;
    if (key === null) {
      return [{ label: 'Copy link to this library', icon: 'link', onSelect: () => void copyText(`${siteRoot()}${routes.library(c.lib.id)}`, 'Link copied') }];
    }
    if (!key.startsWith('sec:')) return [];
    const id = key.slice(4);
    const sec = c.lib.sections.find((x) => x.id === id);
    if (!sec) return [];
    const out: MenuEntry[] = [];
    const tileId = target.closest<HTMLElement>('[data-tile]')?.dataset.id;
    const it = tileId ? c.items.find((i) => i.id === tileId) : undefined;
    if (it) {
      out.push({ label: `Open ${it.name}`, icon: KIND_LABEL[it.kind].icon, hint: '↵', onSelect: () => c.onOpen(it.id) });
      out.push({ label: 'Copy item ID', icon: 'copy', hint: it.id, onSelect: () => void copyText(it.id, 'Library ID copied') });
      if (c.studio) out.push('sep', { label: `Delete ${it.name}`, icon: 'trash', danger: true, onSelect: () => c.onDeleteItem(it) });
      return out;
    }
    if (c.studio) {
      if (sec.kind !== 'custom') out.push({ label: addLabel(sec.kind), icon: 'plus', onSelect: () => c.ops.create(sec.kind as LibraryKind, id) });
      else MAKE_ANY.forEach((k) => out.push({ label: `Add ${oneWord(k)}`, icon: KIND_LABEL[k].icon, onSelect: () => c.ops.create(k, id) }));
      out.push('sep');
      out.push({ label: 'Rename', icon: 'text', onSelect: () => c.onRenaming(id) });
      out.push({ label: 'Change kind…', icon: 'layers', onSelect: () => c.ops.changeKind(id) });
    }
    out.push({ label: 'Fit to section', icon: 'fit', hint: '⇧2', onSelect: () => apiRef.current?.flyToSection(id) });
    out.push({ label: 'Copy section ID', icon: 'copy', hint: id, onSelect: () => void copyText(id, 'Section ID copied') });
    if (c.studio) out.push('sep', { label: 'Delete section', icon: 'trash', danger: true, onSelect: () => c.ops.remove(id) });
    return out;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onDropFiles = useCallback((files: File[]) => { L.current.onFiles(files); }, []);
  const seed = useCallback((): BoardObject[] => legacyNotes(lib.id), [lib.id]);
  const onObjectsChange = useCallback((o: BoardObject[]) => { objs.current = o; }, []);

  const layers: LayerEntry[] = useMemo(
    () => [...lib.sections].sort((a, b) => a.y - b.y || a.x - b.x).map((s) => ({ id: `sec:${s.id}`, label: s.title, icon: sectionIcon(s.kind), group: 'Sections' })),
    [lib.sections],
  );

  /* ---------- the world ---------- */

  const bySec = useMemo(() => {
    const m = new Map<string, { it: LibraryItem; p: Placed }[]>();
    items.forEach((it) => {
      const p = layout.items.get(it.id);
      if (!p) return;
      const list = m.get(p.secId) ?? [];
      list.push({ it, p });
      m.set(p.secId, list);
    });
    return m;
  }, [items, layout]);

  const dragItem = dragging ? items.find((i) => i.id === dragging.id) : undefined;
  const dragPlaced = dragging ? layout.items.get(dragging.id) : undefined;
  const dragTo = dragOver ? layout.byId.get(dragOver) : undefined;
  const dragOk = !!dragTo && !!dragItem && canHold(dragTo.kind, dragItem);
  // a section lights up for a file dragged in from outside, or for a tile it can hold
  const over = overSec ?? (dragOk ? dragOver : null);
  const searching = !!hits;

  return (
    <div
      ref={boxRef}
      className={`lb-canvas${dragging ? ' is-dragging' : ''}`}
      // a long press that lifts a tile (or pulls a corner) is not a right-click: no menu over it
      onContextMenuCapture={(e) => { if (tg.current || rz.current) { e.preventDefault(); e.stopPropagation(); } }}
    >
      <CanvasStage
        handle={stage}
        className="lb-stage"
        storageKey={boardKey(lib.id)}
        label={`${lib.name}, library canvas`}
        readOnly={!studio}
        insets={insets}
        rightInset={rightInset}
        zoomLift={zoomLift}
        seedObjects={seed}
        firstView={firstView}
        onObjectsChange={onObjectsChange}
        onMoveNodes={onMoveNodes}
        onActivate={onActivate}
        onKeyDown={onKey}
        contextMenu={contextMenu}
        onDropFiles={onDropFiles}
        uploadAccept={UPLOADS}
        islandSlot={studio ? <SectionButton onAdd={onAddSection} /> : null}
        layers={layers}
        chrome={chrome}
      >
        <TitleBlock lib={lib} wsName={wsName} sections={lib.sections.length} total={items.length} />
        {empty ? <EmptyBoard studio={studio} onAdd={onAddSection} /> : null}
        {layout.sections.map((sec) => {
          const entries = bySec.get(sec.id) ?? EMPTY_LIST;
          return (
            <Section
              key={sec.id}
              sec={sec}
              entries={entries}
              hits={hits}
              searching={searching}
              studio={studio}
              selectedId={selectedId}
              fresh={fresh}
              dragId={dragging?.id}
              over={over === sec.id}
              flash={flash?.id === sec.id ? flash.n : 0}
              renaming={renaming === sec.id}
              onRenaming={onRenaming}
              ops={ops}
              onOpen={open}
              onPress={onTilePress}
              onResizePress={onResizePress}
              onFocusIn={onFocusIn}
            />
          );
        })}
      </CanvasStage>
      {dragItem && dragPlaced ? createPortal(
        <div ref={ghostRef} className="lb-ghost" aria-hidden="true" style={{ width: dragPlaced.w }}>
          <div className={`lb-it lb-it-${dragItem.kind}`}><TileBody item={dragItem} /></div>
          {dragTo ? (
            <span className={`lb-ghost-to${dragOk ? '' : ' is-no'}`}>
              {dragOk ? `Move to ${dragTo.title}` : `${dragTo.title} holds ${kindWord(dragTo.kind as LibraryKind, 2)}`}
            </span>
          ) : null}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}

const EMPTY_LIST: { it: LibraryItem; p: Placed }[] = [];

/** The ghost follows the pointer at the canvas's scale; --lb-z keeps its label a readable size at any zoom. */
function placeGhost(gh: HTMLElement, G: { px: number; py: number; offX: number; offY: number }, z: number) {
  gh.style.transform = `translate3d(${G.px - G.offX * z}px, ${G.py - G.offY * z}px, 0) scale(${z})`;
  gh.style.setProperty('--lb-z', String(z));
}

/* ====================================================================================================
   the title block, like a project canvas's
   ==================================================================================================== */

const TitleBlock = memo(function TitleBlock({ lib, wsName, sections, total }: { lib: Library; wsName: string; sections: number; total: number }) {
  return (
    <header className="lb-titleb" data-ck-bounds="" style={{ left: TITLE.x, top: TITLE.y, width: TITLE.w }}>
      <p className="lb-titleb-k">Library · {sections} {sections === 1 ? 'section' : 'sections'} · {things(total)}</p>
      <h1 className="lb-titleb-h">{lib.name}</h1>
      {lib.description ? <p className="lb-titleb-d">{lib.description}</p> : null}
    </header>
  );
});

function EmptyBoard({ studio, onAdd }: { studio: boolean; onAdd: (k: SectionKind) => void }) {
  return (
    <div className="lb-emptyb" data-ck-bounds="" style={{ left: EMPTY_CARD.x, top: EMPTY_CARD.y, width: EMPTY_CARD.w }}>
      <b>{studio ? 'Start with a section' : 'Nothing in this library yet'}</b>
      <span>{studio
        ? 'A section holds one kind of thing, or anything if it’s custom. Pick one here or with Library Section on the left, or drop files anywhere.'
        : 'The studio adds to it as they make things for you. You can still leave a comment or a stamp.'}</span>
      {studio ? (
        <div className="lb-emptyb-k">
          {SECTION_KINDS.map((k) => (
            <button key={k} type="button" className="chip" onClick={() => onAdd(k)} title={SECTION_HINT[k]}>
              <Icon name={sectionIcon(k)} size={15} />{sectionMenuLabel(k)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ====================================================================================================
   a section: a frame on the canvas with the standard header, square tiles, and a corner to pull
   ==================================================================================================== */

type SectionProps = {
  sec: SecLayout;
  entries: { it: LibraryItem; p: Placed }[];
  hits: Set<string> | null;
  searching: boolean;
  studio: boolean;
  selectedId?: string;
  fresh: Set<string>;
  dragId?: string;
  over: boolean;
  flash: number;
  renaming: boolean;
  onRenaming: (id: string | null) => void;
  ops: SectionOps;
  onOpen: (id: string) => void;
  onPress: (e: RPointerEvent<HTMLElement>, id: string) => void;
  onResizePress: (e: RPointerEvent<HTMLElement>, secId: string) => void;
  onFocusIn: (e: RFocusEvent<HTMLElement>) => void;
};

const Section = memo(function Section({
  sec, entries, hits, searching, studio, selectedId, fresh, dragId, over, flash, renaming, onRenaming, ops,
  onOpen, onPress, onResizePress, onFocusIn,
}: SectionProps) {
  const key = `sec:${sec.id}`;
  const selected = useCkSelected(key);
  const hid = `lb-sec-${sec.id}`;
  const n = hits ? entries.filter((e) => hits.has(e.it.id)).length : entries.length;

  return (
    <section
      className={`lb-sec${over ? ' is-over' : ''}${searching && n === 0 ? ' is-quiet' : ''}${sec.kind === 'custom' ? ' is-custom' : ''}`}
      data-ck-node={key}
      data-sec={sec.id}
      data-id={sec.id}
      data-kind={sec.kind}
      data-selected={selected ? 'true' : undefined}
      tabIndex={0}
      aria-labelledby={renaming ? undefined : hid}
      aria-label={renaming ? sec.title : undefined}
      style={{ left: sec.x, top: sec.y, width: sec.w, height: sec.h }}
      onFocus={onFocusIn}
    >
      {flash ? <span key={flash} className="lb-sec-flash" aria-hidden="true" /> : null}
      <SectionHead
        sec={sec}
        all={entries.length}
        shown={n}
        searching={searching}
        studio={studio}
        renaming={renaming}
        onRenaming={onRenaming}
        ops={ops}
        variant="canvas"
        headingId={hid}
      />
      {sec.empty ? (
        <p className="lb-sec-empty" style={{ top: HEAD }}><Icon name={sectionIcon(sec.kind)} size={20} />{emptyCopy(sec.kind, studio)}</p>
      ) : null}
      {entries.map(({ it, p }) => {
        const cls = [
          hits && !hits.has(it.id) ? 'is-dim' : '',
          dragId === it.id ? 'is-lifted' : '',
          fresh.has(it.id) ? 'is-new' : '',
        ].filter(Boolean).join(' ');
        return (
          <Tile key={it.id} item={it} onOpen={onOpen} onPress={onPress} selected={selectedId === it.id} className={cls || undefined} x={p.x} y={p.y} w={p.w} />
        );
      })}
      {studio ? (
        <span className="lb-sec-rz" data-ck-own="" aria-hidden="true" title="Drag to resize" onPointerDown={(e) => onResizePress(e, sec.id)} />
      ) : null}
    </section>
  );
});
