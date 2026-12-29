/* ====================================================================================================
   CanvasKit · CanvasStage — the one canvas every board in AIVideo uses (a project's Canvas, a Library).
   ====================================================================================================

   WHAT THE KIT DOES
   - The viewport: a dot grid that scales with zoom; a camera (translate + scale) written straight to the DOM from
     refs once a frame (React never re-renders while you pan or zoom). Pan by dragging empty space with the Hand,
     holding Space, the middle button, two-finger trackpad scroll, or one finger on empty space; zoom with ⌘/Ctrl +
     wheel or a pinch toward the pointer (10%–200%). The camera is kept per storageKey.
   - The island on the left (Select V, Hand H, the pink + Add, your islandSlot, Shapes S, Frame F, Text T,
     Comment C, Stamp E, Layers L), its popovers, the Layers panel, the zoom pill, a hint while a tool waits.
   - The board document: shapes, lines, arrows, frames, text, sticky notes, images, comments and stamps people add.
     Stored per storageKey in this browser, undoable (⌘Z, ⇧⌘Z). Selection, shift-select, marquee, move, resize,
     a toolbar over the selection, a right-click menu, Delete, ⌘D, [ and ].
   - Read-only (clients): Select, Hand, Comment and Stamp only. They can comment and stamp; nothing else changes.

   WHAT THE HOST DOES
   Render your own content as `children`. It sits inside the scaled world, in world units (absolute, left/top or
   transform: translate — both work). Mark it up so the kit can work with it:
     data-ck-node="key"   a selectable thing (a direction, a section). Click selects, shift-click adds, the marquee
                          catches it, Layers lists it, Enter / double-click calls onActivate(key). Keys must not
                          start with "ck_" (that prefix is the kit's own objects).
     data-ck-handle       an element inside a node (e.g. its header): dragging from here moves the node, and the rest
                          of the selection, and calls onMoveNodes(keys, dx, dy) on release. Without a handle (or
                          without onMoveNodes) a node can be selected but not dragged.
     data-ck-movable      on the node itself instead: the whole node is a handle.
     data-ck-own          the kit leaves pointer-downs here alone (your own drag-and-drop, resize corners…).
                          Buttons, links, inputs, textareas, selects, labels and contenteditable are always left alone.
     data-ck-bounds       counted by Fit (when you don't pass contentBounds), e.g. a title block.
     data-ck-scroll       an element that scrolls with the wheel instead of panning the canvas.
   Read selection in a node with `useCkSelected(key)` (render data-selected="true" for the kit's outline), the whole
   set with `useCkSelection()`, or listen with onSelectionChange. A frame someone draws carries along any node that
   sits wholly inside it when it is dragged (by its title, or by its inside once it is selected).

   PROPS (all optional except storageKey and label)
     storageKey        string   where camera and board live, e.g. "project.prj_x" or "library.lib_y"
     label             string   accessible name of the canvas region
     readOnly          boolean  clients: comment and stamp only
     children          ReactNode  your world content
     contentBounds()   → Rect | null   what Fit should show (default: every [data-ck-node] and [data-ck-bounds])
     insets            {t,r,b,l}       room your floating chrome takes (Fit and fly-to keep clear of it)
     onDropFiles(files, worldPoint) → File[] | void
                       files dropped on the canvas or picked in + › Upload files…. Handle them and return nothing,
                       or return the ones the kit should place as images. Without it, the kit places images.
     onDropAsset(json, worldPoint)   a drop carrying 'text/aivideo-asset' JSON (the media panel)
     islandSlot        ReactNode rendered directly below the pink + (also when readOnly: pass null if clients
                       shouldn't have it). Build it from IslandButton + IslandPopover + usePopover (exported) so it
                       looks and behaves like the rest of the island (40px, soft square when pressed, tooltip with
                       name and key, glass popover to the right of the island, Esc / click-away / Tab close).
     addMenuExtra      AddMenuItem[] extra rows at the end of the + popover
                       ({ label, icon (a src/ui/Icon name or any node), hint, onSelect, disabled? })
     layers            LayerEntry[]  your entries for the Layers panel, listed first
                       ({ id: node key, label, icon, group, onSelect?, visible?, onToggleVisible? })
     onMoveNodes(keys, dx, dy)       your nodes were dragged (or nudged with the arrow keys) by dx, dy world units
     onActivate(key)                 Enter or double-click on one of your nodes
     onSelectionChange(keys)         every change, objects ("ck_…") and your keys together
     contextMenu(key | null, target) → MenuEntry[]   your rows in the right-click menu (null: empty canvas; a board
                       object's id: your rows come first, above the kit's own)
     selActions(objs)  → ReactNode   your verbs for the selected board objects, first in the selection toolbar
                       (buttons with className "ck2-tbb is-wide"). With them the toolbar keeps only Duplicate and
                       Delete beside them; order and lock stay in the right-click menu and on their keys.
     onKeyDown(e) → boolean          your own shortcuts, asked first; return true when you handled the key
     initialSelection  string[]      selected when the canvas opens
     initialFocus()    → Rect | null fly here when the canvas opens (instead of the stored camera)
     firstView(room)   → Rect | null what the very first look frames, when no camera is stored yet (instead of
                       everything on the board, which on a large board is too small to read). `room` is the
                       free area of the window, in pixels
     seedObjects()     → BoardObject[] the board's first contents when nothing is stored yet (migrations)
     onObjectsChange(objects)        the board changed
     chrome            ReactNode  your floating screen-space UI (a top bar, a Present button). It sits above the
                       canvas in the stage's stacking context; give it z-index 21+ to sit over the island.
     className         string     on the stage's root. CSS hooks: --ck2-hint-top (where the tool hint sits, default
                       16px) — set it on your class when your top bar is there.
     leftExtra         ReactNode  more islands under the tool island (e.g. a section index)
     zoomLift          number     lift the zoom pill (px) above your bottom chrome
     dock              ReactNode  your controls at the bottom right, left of the view pill (search, Present)
     peers             Peer[]     the others on the board; their pointers show while "Collaborator cursors" is on
     rightInset        number     keep the zoom pill clear of a right-hand panel (px)
     uploadAccept      string     the + › Upload files… file types (default "image/*")
     handle            Ref<CanvasStageHandle>
   The stage fills its nearest positioned ancestor (position: absolute; inset: 0). One stage per storageKey: it
   remounts (fresh camera, selection, history) when the key changes. Undo covers the board only; your own
   content's moves go through your store as usual.

   HANDLE (CanvasStageHandle)
     flyTo(rect, { animate?, maxZoom?, pad?, ms? })  fit({ animate?, ms? })  fitKeys(keys)  reveal(rect)  zoomBy(f)
     zoomTo(z)  screenToWorld(clientX, clientY)  worldToScreen(x, y) (client px)  viewCenter()  getCamera()
     setCamera(cam) (put the camera somewhere at once: no glide, written to the DOM before it returns)
     getTool()  setTool(tool)  getSelection()  select(keys)  rectOf(key)
     addImage({ src, name, w?, ratio? }, at?) → id     addObjects(objects) (undoable, selected)
     place(objects) (undoable, selection untouched)    getObjects()

   IMPORTS  everything comes from '@/canvaskit' (CanvasStage, useCkSelected, useCkSelection, IslandButton,
   IslandPopover, usePopover, keepCanvasFocus, CkIcon, the board types and helpers). IslandButton's tooltip is its
   `label` plus `hotkey`. Put onPointerDown={keepCanvasFocus} on your own floating buttons (a top bar) too: a mouse
   click then doesn't park focus on the button, so Space keeps panning and the tool keys keep working.

   EXAMPLE (a library)
     function SectionButton() {          // the island slot: same button, same popover as the rest of the island
       const p = usePopover();
       return <>
         <IslandButton label="Library section" icon={<Icon name="library" />} haspopup expanded={p.open}
           btnRef={p.btn} onClick={() => p.setOpen((o) => !o)} />
         {p.open ? <IslandPopover anchor={p.btn} onClose={p.close} label="Library section">
           <div className="menu-h">Add a section</div>
           <button type="button" role="menuitem" className="menu-i"
             onClick={() => { p.setOpen(false); addSection('character'); }}><Icon name="character" /><span>Characters</span></button>…
         </IslandPopover> : null}
       </>;
     }
     <CanvasStage storageKey={`library.${lib.id}`} label={`${lib.name}, library canvas`} readOnly={!studio}
       handle={stage} islandSlot={studio ? <SectionButton /> : null} layers={sections.map(...)}
       onMoveNodes={(keys, dx, dy) => keys.forEach((k) => actions.updateSection(lib.id, k.slice(4), { x: …+dx, y: …+dy }))}
       onDropFiles={(files, at) => { fileIntoSections(files, at); }} seedObjects={() => oldNotesAsText(lib.id)}
       chrome={<TopBar />} leftExtra={<SectionIndex />}>
       {sections.map((s) => <Section key={s.id} sec={s} />)}
       // each: <section data-ck-node={`sec:${s.id}`} data-selected={useCkSelected(`sec:${s.id}`) ? 'true' : undefined}>
       //         <header data-ck-handle>…</header> <div data-ck-own>tiles with their own drag</div> …
     </CanvasStage>
   ==================================================================================================== */
import {
  createContext, useCallback, useContext, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type DragEvent as RDragEvent, type FocusEvent as RFocusEvent, type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent, type ReactNode, type Ref, type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { getState, sel, useAppState } from '@/data/store';
import { Icon } from '@/ui/Icon';
import { toast } from '@/ui/toast';
import {
  KIND_NAME, Z_MAX, Z_MIN, clamp, contains, fitCam, grow, intersects, isLine, isMark, readBoard, readCam, readImage, roughRect, shifted,
  stampLabel, uid, union, useBoard, writeBoard, writeCam,
  type BoardObject, type Cam, type ColorKey, type CommentObj, type Insets, type LineKind, type Point, type Rect, type ShapeKind, type StampKind,
} from './board';
import { EDIT_TOOLS, Island, ZoomPill, isShapeTool, type AddMenuItem, type AddWhat, type Tool } from './Island';
import { LayersPanel, type LayerEntry } from './Layers';
import { DraftPin, ObjView, SelToolbar, ThreadCard, ToolHint, type ObjOps } from './Objects';
import { CkIcon } from './icons';
import { createValue } from './value';
import { canvasSettings, useCanvasSettings } from './settings';
import './canvaskit.css';

export type { LayerEntry } from './Layers';
/** someone else on the board */
export type Peer = { id: string; name: string; color: string; ink: string };
export type { AddMenuItem, Tool } from './Island';

/** a row in the right-click menu */
export type MenuEntry =
  | { label: string; icon?: string | ReactNode; hint?: string; danger?: boolean; disabled?: boolean; onSelect: () => void }
  | 'sep';

export type CanvasStageHandle = {
  /** `ms` is how long the glide takes (default 460) */
  flyTo: (rect: Rect, opts?: { animate?: boolean; maxZoom?: number; pad?: number; ms?: number }) => void;
  fit: (opts?: { animate?: boolean; ms?: number }) => void;
  fitKeys: (keys: string[]) => void;
  /** fly only if the rect isn't already in view */
  reveal: (rect: Rect) => void;
  zoomBy: (f: number) => void;
  zoomTo: (z: number) => void;
  screenToWorld: (clientX: number, clientY: number) => Point;
  /** client coordinates of a world point */
  worldToScreen: (x: number, y: number) => Point;
  viewCenter: () => Point;
  getCamera: () => Cam;
  /** put the camera here now: no glide, and the DOM shows it before this returns */
  setCamera: (cam: Cam) => void;
  getTool: () => Tool;
  setTool: (t: Tool) => void;
  getSelection: () => string[];
  select: (keys: string[]) => void;
  /** world rect of a board object or a [data-ck-node] */
  rectOf: (key: string) => Rect | null;
  addImage: (img: { src: string; name: string; w?: number; ratio?: number; video?: string }, at?: Point) => string;
  addObjects: (objects: BoardObject[]) => void;
  /** put things on the board without touching the selection (something that arrives while the person works) */
  place: (objects: BoardObject[]) => void;
  /** the board as it is now */
  getObjects: () => BoardObject[];
};

export type CanvasStageProps = {
  storageKey: string;
  label: string;
  readOnly?: boolean;
  children?: ReactNode;
  contentBounds?: () => Rect | null;
  insets?: Partial<Insets>;
  onDropFiles?: (files: File[], at: Point) => File[] | void;
  onDropAsset?: (json: string, at: Point) => void;
  islandSlot?: ReactNode;
  addMenuExtra?: AddMenuItem[];
  /** optional: the host takes over the pink + (it opens the host's own panel); the Add popover is then not shown */
  onPlus?: () => void;
  /** with onPlus: the host's panel is open, so the + reads as pressed */
  plusActive?: boolean;
  plusLabel?: string;
  /** with onPlus: id of the panel the + opens */
  plusControls?: string;
  layers?: LayerEntry[];
  onMoveNodes?: (keys: string[], dx: number, dy: number) => void;
  onActivate?: (key: string) => void;
  onSelectionChange?: (keys: string[]) => void;
  contextMenu?: (key: string | null, target: HTMLElement) => MenuEntry[];
  /** your own verbs for the selected board objects, shown first in the selection toolbar (return null for none) */
  selActions?: (objs: BoardObject[]) => ReactNode;
  onKeyDown?: (e: KeyboardEvent) => boolean | void;
  initialSelection?: string[];
  initialFocus?: () => Rect | null;
  firstView?: (room: { w: number; h: number }) => Rect | null;
  seedObjects?: () => BoardObject[];
  onObjectsChange?: (objects: BoardObject[]) => void;
  chrome?: ReactNode;
  /** your controls for the bottom right, to the left of the view pill (a search, Present) */
  dock?: ReactNode;
  /** the others on this board: with "Collaborator cursors" on, each one's pointer is shown, with their name */
  peers?: Peer[];
  leftExtra?: ReactNode;
  zoomLift?: number;
  rightInset?: number;
  uploadAccept?: string;
  handle?: Ref<CanvasStageHandle>;
  className?: string;
};

/* ---------- selection, for host nodes ---------- */

const SelCtx = createContext<ReadonlySet<string>>(new Set());
/** inside CanvasStage's children: is this node selected? */
export function useCkSelected(key: string): boolean { return useContext(SelCtx).has(key); }
export function useCkSelection(): ReadonlySet<string> { return useContext(SelCtx); }

export const isObjKey = (k: string) => k.startsWith('ck_');

/* ---------- small helpers ---------- */

const CONTROL = 'button, a, input, textarea, select, label, summary, [contenteditable="true"], [data-ck-own]';
function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}
function isControl(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && typeof el.closest === 'function' && !!el.closest('button, a, summary, [role="menuitem"], [role="tab"]');
}
function reducedMotion() {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}
const LAYERS_KEY = 'aivideo.ck.layers';
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* blocked */ } };
const sameRect = (a: Rect | null, b: Rect | null) => (!a && !b) || (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
const escSel = (v: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : v.replace(/"/g, '\\"'));

type DrawKind = ShapeKind | LineKind | 'frame';
type Drawing = { kind: DrawKind; x0: number; y0: number; x1: number; y1: number };

/** a line something can be lined up with: where it is, and from where to where it runs */
type Edge = { at: number; a: number; b: number };
type G =
  | { t: 'pan'; id: number; sx: number; sy: number; cx: number; cy: number; moved: boolean; touch: boolean; onTap?: () => void }
  | { t: 'pinch'; d0: number; z0: number; mx: number; my: number; cx: number; cy: number }
  | { t: 'move'; id: number; sx: number; sy: number; started: boolean; els: HTMLElement[]; ids: string[]; keys: string[]; dx: number; dy: number; raf: number; onTap?: () => void; box?: Rect | null; xs?: Edge[]; ys?: Edge[] }
  | { t: 'marq'; id: number; sx: number; sy: number; base: ReadonlySet<string>; started: boolean; onTap: () => void }
  | { t: 'draw'; id: number; kind: DrawKind; sx: number; sy: number; wx: number; wy: number; ex: number; ey: number; started: boolean; raf: number; shift: boolean }
  | { t: 'place'; id: number; kind: 'text' | 'sticky' | 'comment' | 'stamp'; sx: number; sy: number; touch: boolean }
  | { t: 'resize'; id: number; oid: string; h: string; sx: number; sy: number; o0: BoardObject; ex: number; ey: number; shift: boolean; raf: number };

type AnchorStage = { shown: () => Cam; size: () => { w: number; h: number }; subscribe: (f: () => void) => () => void };

/* ====================================================================================================
   the stage
   ==================================================================================================== */

/** One stage per storageKey: switching boards starts a fresh camera, selection and undo history. */
export function CanvasStage(props: CanvasStageProps) {
  return <Stage key={props.storageKey} {...props} />;
}

function Stage(props: CanvasStageProps) {
  const {
    storageKey, label, readOnly = false, children, islandSlot, addMenuExtra, onPlus, plusActive, plusLabel, plusControls, layers, chrome, dock, peers, leftExtra,
    zoomLift = 0, rightInset = 0, uploadAccept = 'image/*', handle, className,
  } = props;
  const P = useRef(props);
  P.current = props;
  const s = useAppState();
  const me = sel.me(s);
  const meRef = useRef(me);
  meRef.current = me;
  const roRef = useRef(readOnly);
  roRef.current = readOnly;
  const hintId = useId();

  const board = useBoard(storageKey, props.seedObjects);
  const { objects } = board;
  const find = (id: string) => board.live.current.find((o) => o.id === id);

  const rootRef = useRef<HTMLDivElement>(null);
  const vpRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const marqRef = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  /* ---------- tools ---------- */
  const [tool, setToolState] = useState<Tool>('select');
  const toolRef = useRef<Tool>('select');
  const setTool = useCallback((t: Tool) => {
    const next = roRef.current && EDIT_TOOLS.includes(t) ? 'select' : t;
    toolRef.current = next;
    setToolState(next);
  }, []);
  const [shape, setShape] = useState<ShapeKind | LineKind>('rect');
  const shapeRef = useRef(shape);
  shapeRef.current = shape;
  const [stamp, setStamp] = useState<StampKind>('like');
  const stampRef = useRef(stamp);
  stampRef.current = stamp;
  const [space, setSpaceState] = useState(false);
  const spaceRef = useRef(false);
  const setSpace = useCallback((v: boolean) => { spaceRef.current = v; setSpaceState(v); }, []);
  // a client can't keep an editing tool if the page turns read-only under them
  useEffect(() => { if (readOnly && EDIT_TOOLS.includes(toolRef.current)) setTool('select'); }, [readOnly, setTool]);

  /* ---------- selection, editing, open things ---------- */
  const [selection, setSelState] = useState<ReadonlySet<string>>(() => new Set(props.initialSelection ?? []));
  const selRef = useRef<ReadonlySet<string>>(selection);
  const setSelection = useCallback((next: ReadonlySet<string>) => { selRef.current = next; setSelState(next); }, []);
  const [editing, setEditingState] = useState<string | null>(null);
  const editingRef = useRef<string | null>(null);
  const setEditing = useCallback((id: string | null) => { editingRef.current = id; setEditingState(id); }, []);
  /** the object an edit created (an empty one is dropped as if it never was) */
  const newEdit = useRef<string | null>(null);
  const [draft, setDraftState] = useState<Point | null>(null);
  const draftRef = useRef<Point | null>(null);
  const setDraft = useCallback((p: Point | null) => { draftRef.current = p; setDraftState(p); }, []);
  const [layersOpen, setLayersOpenState] = useState(() => lsGet(LAYERS_KEY) === '1');
  const setLayersOpen = useCallback((v: boolean) => { setLayersOpenState(v); lsSet(LAYERS_KEY, v ? '1' : '0'); }, []);
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; items: MenuEntry[] } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const setBusy = useCallback((v: boolean) => { if (busyRef.current !== v) { busyRef.current = v; setBusyState(v); } }, []);
  const [selBox, setSelBox] = useState<Rect | null>(null);

  useEffect(() => { P.current.onSelectionChange?.([...selection]); }, [selection]);
  useEffect(() => { P.current.onObjectsChange?.(objects); }, [objects]);

  /* ====================================================================================================
     camera: refs and one DOM write a frame
     ==================================================================================================== */
  const cam = useRef<Cam>({ x: 0, y: 0, z: 1 });
  /** what the DOM shows right now (cam can be a frame ahead) */
  const shown = useRef<Cam>({ x: 0, y: 0, z: 1 });
  const size = useRef({ w: 1, h: 1 });
  const placed = useRef(false);
  const frame = useRef(0);
  const flyRaf = useRef(0);
  const movingT = useRef(0);
  const saveT = useRef(0);
  const lastZ = useRef(-1);
  const [zoom] = useState(() => createValue(100));
  const settings = useCanvasSettings();
  const guideV = useRef<HTMLElement>(null);
  const guideH = useRef<HTMLElement>(null);
  const camSubs = useRef(new Set<() => void>());
  const anchorStage = useMemo<AnchorStage>(() => ({
    shown: () => shown.current,
    size: () => size.current,
    subscribe: (f) => { camSubs.current.add(f); return () => { camSubs.current.delete(f); }; },
  }), []);

  const insets = (): Insets => {
    const i = P.current.insets ?? {};
    return { t: i.t ?? 72, r: i.r ?? 32 + (P.current.rightInset ?? 0), b: i.b ?? 76, l: i.l ?? 96 };
  };

  const write = (c: Cam) => {
    const w = worldRef.current, vp = vpRef.current;
    if (!w || !vp) return;
    shown.current = c;
    w.style.transform = `translate3d(${c.x}px, ${c.y}px, 0) scale(${c.z})`;
    // the dot grid moves with the board and keeps a comfortable spacing at any zoom
    let g = 24 * c.z;
    while (g < 12) g *= 2;
    while (g > 48) g /= 2;
    vp.style.backgroundSize = `${g}px ${g}px`;
    vp.style.backgroundPosition = `${c.x}px ${c.y}px`;
    if (c.z !== lastZ.current) {
      lastZ.current = c.z;
      w.style.setProperty('--ck-z', String(c.z));
      zoom.set(Math.round(c.z * 100));
    }
    // will-change only while moving, so text re-rasterises crisply when the camera rests
    vp.classList.add('is-moving');
    window.clearTimeout(movingT.current);
    movingT.current = window.setTimeout(() => vpRef.current?.classList.remove('is-moving'), 160);
    window.clearTimeout(saveT.current);
    saveT.current = window.setTimeout(() => writeCam(P.current.storageKey, cam.current), 400);
    camSubs.current.forEach((f) => f());
  };
  const set = (c: Cam) => {
    cam.current = c;
    if (!frame.current) frame.current = requestAnimationFrame(() => { frame.current = 0; write(cam.current); });
  };
  const cancelFly = () => { if (flyRaf.current) { cancelAnimationFrame(flyRaf.current); flyRaf.current = 0; } };
  /** glide: the centre travels in a straight line and zoom changes in log space, so it reads as one move */
  const fly = (to: Cam, ms = 460) => {
    cancelFly();
    if (reducedMotion()) { set(to); return; }
    const from = { ...cam.current };
    const { w, h } = size.current;
    const cx0 = (w / 2 - from.x) / from.z, cy0 = (h / 2 - from.y) / from.z;
    const cx1 = (w / 2 - to.x) / to.z, cy1 = (h / 2 - to.y) / to.z;
    const lz0 = Math.log(from.z), lz1 = Math.log(to.z);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const z = Math.exp(lz0 + (lz1 - lz0) * e);
      const c = t >= 1 ? to : { z, x: w / 2 - (cx0 + (cx1 - cx0) * e) * z, y: h / 2 - (cy0 + (cy1 - cy0) * e) * z };
      cam.current = c;
      write(c);
      flyRaf.current = t < 1 ? requestAnimationFrame(step) : 0;
    };
    flyRaf.current = requestAnimationFrame(step);
  };
  /** zoom by f around a viewport point */
  const zoomAt = (sx: number, sy: number, f: number, animate = false) => {
    const c = cam.current;
    const z = clamp(c.z * f, Z_MIN, Z_MAX);
    if (z === c.z) return;
    const k = z / c.z;
    const next = { z, x: sx - (sx - c.x) * k, y: sy - (sy - c.y) * k };
    if (animate) fly(next, 200); else { cancelFly(); set(next); }
  };
  const viewMid = () => { const { w, h } = size.current, i = insets(); return [(i.l + w - i.r) / 2, (i.t + h - i.b) / 2] as const; };
  const zoomBy = (f: number) => { const [x, y] = viewMid(); zoomAt(x, y, f, true); };
  const zoomTo = (z: number) => zoomBy(z / cam.current.z);

  /* ---------- world ↔ screen ---------- */
  const toWorld = (clientX: number, clientY: number): Point => {
    const r = vpRef.current?.getBoundingClientRect();
    const c = cam.current;
    return { x: (clientX - (r?.left ?? 0) - c.x) / c.z, y: (clientY - (r?.top ?? 0) - c.y) / c.z };
  };
  const toScreen = (x: number, y: number): Point => {
    const r = vpRef.current?.getBoundingClientRect();
    const c = cam.current;
    return { x: x * c.z + c.x + (r?.left ?? 0), y: y * c.z + c.y + (r?.top ?? 0) };
  };
  const viewCenter = (): Point => { const [x, y] = viewMid(), c = cam.current; return { x: (x - c.x) / c.z, y: (y - c.y) / c.z }; };

  /** a DOM element's box in world units (from what is on screen now) */
  const elRect = (el: Element): Rect => {
    const r = el.getBoundingClientRect(), v = vpRef.current?.getBoundingClientRect();
    const c = shown.current;
    return { x: (r.left - (v?.left ?? 0) - c.x) / c.z, y: (r.top - (v?.top ?? 0) - c.y) / c.z, w: r.width / c.z, h: r.height / c.z };
  };
  const objEl = (id: string) => worldRef.current?.querySelector<HTMLElement>(`[data-ck-obj="${escSel(id)}"]`) ?? null;
  const nodeEl = (key: string) => worldRef.current?.querySelector<HTMLElement>(`[data-ck-node="${escSel(key)}"]`) ?? null;
  const objRect = (o: BoardObject): Rect => {
    if (isMark(o) || isLine(o) || o.hidden) return roughRect(o);
    const el = objEl(o.id);
    return el && el.offsetWidth ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : roughRect(o);
  };
  const rectOf = (key: string): Rect | null => {
    if (isObjKey(key)) { const o = find(key); return o ? objRect(o) : null; }
    const el = nodeEl(key);
    return el ? elRect(el) : null;
  };
  const hostBounds = (): Rect | null => {
    const cb = P.current.contentBounds;
    if (cb) return cb();
    const w = worldRef.current;
    return w ? union([...w.querySelectorAll('[data-ck-node], [data-ck-bounds]')].map(elRect)) : null;
  };
  const contentRect = () => union([hostBounds(), ...board.live.current.filter((o) => !o.hidden).map(objRect)]);

  const flyTo = (r: Rect, o: { animate?: boolean; maxZoom?: number; pad?: number; ms?: number } = {}) => {
    const { w, h } = size.current;
    const to = fitCam(grow(r, o.pad ?? 32), w, h, insets(), o.maxZoom ?? 1);
    if (o.animate === false) { cancelFly(); set(to); } else fly(to, o.ms);
  };
  const fit = (o: { animate?: boolean; ms?: number } = {}) => {
    const r = contentRect();
    if (r) flyTo(r, { animate: o.animate, pad: 24, ms: o.ms });
    else { const i = insets(); const to = { x: i.l + 40, y: i.t + 40, z: 1 }; if (o.animate === false) set(to); else fly(to, o.ms); }
  };
  /** the camera, placed at once (nothing glides, and nothing waits for a frame) */
  const setCamera = (c: Cam) => {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) return;
    cancelFly();
    if (frame.current) { cancelAnimationFrame(frame.current); frame.current = 0; }
    const next = { x: c.x, y: c.y, z: clamp(c.z, Z_MIN, Z_MAX) };
    placed.current = true;
    cam.current = next;
    write(next);
  };
  const fitKeys = (keys: string[]) => {
    const r = union(keys.map(rectOf));
    if (r) flyTo(r, { pad: 48 });
  };
  const inView = (r: Rect) => {
    const c = cam.current, { w, h } = size.current, i = insets();
    const x0 = r.x * c.z + c.x, y0 = r.y * c.z + c.y, x1 = (r.x + r.w) * c.z + c.x, y1 = (r.y + r.h) * c.z + c.y;
    return x0 >= i.l && y0 >= i.t * 0.5 && x1 <= w - i.r && y1 <= h - i.b * 0.5;
  };
  /** centre it, keeping about the same zoom */
  const flyNear = (r: Rect) => flyTo(r, { pad: 48, maxZoom: clamp(cam.current.z, 0.5, 1) });
  const reveal = (r: Rect) => { if (!inView(r)) flyNear(r); };

  /* ---------- first frame, and keeping up with the viewport's size ---------- */
  useLayoutEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    placed.current = false;
    const measure = () => {
      const r = vp.getBoundingClientRect();
      size.current = { w: r.width || 1, h: r.height || 1 };
      // the Layers panel's height follows the canvas's
      rootRef.current?.style.setProperty('--ck2-vh', `${Math.round(size.current.h)}px`);
    };
    const place = () => {
      if (placed.current || size.current.w < 10 || size.current.h < 10) return;
      placed.current = true;
      const focus = P.current.initialFocus?.();
      const stored = readCam(P.current.storageKey);
      const { w, h } = size.current;
      let c: Cam;
      if (focus) c = fitCam(grow(focus, 32), w, h, insets(), 1);
      else if (stored) c = stored;
      else {
        const i = insets();
        const r = P.current.firstView?.({ w: Math.max(120, w - i.l - i.r), h: Math.max(120, h - i.t - i.b) }) ?? contentRect();
        c = r ? fitCam(grow(r, 24), w, h, i, 1) : { x: i.l + 40, y: i.t + 40, z: 1 };
      }
      cam.current = c;
      write(c);
    };
    measure();
    place();
    const ro = new ResizeObserver(() => { measure(); place(); camSubs.current.forEach((f) => f()); });
    ro.observe(vp);
    return () => {
      ro.disconnect();
      cancelFly();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(movingT.current);
      window.clearTimeout(saveT.current);
      // keep the last position even if the page closes mid-pan
      if (placed.current) writeCam(P.current.storageKey, cam.current);
    };
  }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- wheel, Safari pinch, and no native scrolling ---------- */
  useEffect(() => {
    const vp = vpRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const sc = (e.target as Element | null)?.closest?.('[data-ck-scroll]') as HTMLElement | null;
      if (!mod && sc && sc.scrollHeight > sc.clientHeight + 1) return;
      e.preventDefault();
      cancelFly();
      setCtx(null);
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? size.current.h : 1;
      const r = vp.getBoundingClientRect();
      if (mod) {
        const dy = e.deltaY * unit;
        // a trackpad pinch sends small deltas, a mouse wheel big ones: both feel the same
        zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-dy * (Math.abs(dy) < 40 ? 0.012 : 0.0022)));
        return;
      }
      let dx = e.deltaX * unit, dy = e.deltaY * unit;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      const c = cam.current;
      set({ z: c.z, x: c.x - dx, y: c.y - dy });
    };
    let gz = 1;
    const onGestureStart = (e: Event) => { e.preventDefault(); gz = cam.current.z; };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (pts.current.size) return; // fingers: the pointer pinch already has it
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      const r = vp.getBoundingClientRect();
      zoomAt((ge.clientX ?? r.left + r.width / 2) - r.left, (ge.clientY ?? r.top + r.height / 2) - r.top, clamp(gz * (ge.scale ?? 1), Z_MIN, Z_MAX) / cam.current.z);
    };
    // focusing something near an edge makes the browser scroll this box: the camera does that job instead
    const onScroll = () => {
      if (!vp.scrollLeft && !vp.scrollTop) return;
      const c = cam.current;
      set({ z: c.z, x: c.x - vp.scrollLeft, y: c.y - vp.scrollTop });
      vp.scrollLeft = 0; vp.scrollTop = 0;
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    vp.addEventListener('gesturestart', onGestureStart);
    vp.addEventListener('gesturechange', onGestureChange);
    vp.addEventListener('scroll', onScroll);
    return () => {
      vp.removeEventListener('wheel', onWheel);
      vp.removeEventListener('gesturestart', onGestureStart);
      vp.removeEventListener('gesturechange', onGestureChange);
      vp.removeEventListener('scroll', onScroll);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ====================================================================================================
     board operations
     ==================================================================================================== */
  const meta = () => ({ by: meRef.current.id, at: new Date().toISOString() });
  /** may this person change it at all (locked or not) */
  const mayChange = (o: BoardObject) => (isMark(o) ? o.by === meRef.current.id || !roRef.current : !roRef.current);
  const canEdit = (o: BoardObject) => mayChange(o) && !o.locked;

  const addObjects = (list: BoardObject[], edit = false) => {
    if (!list.length) return;
    if (edit) board.begin();
    board.update((cur) => [...cur, ...list], edit ? 'live' : 'push');
    setSelection(new Set(list.map((o) => o.id)));
    if (edit) { newEdit.current = list[0].id; setEditing(list[0].id); }
  };
  const patch = (ids: Set<string>, fn: (o: BoardObject) => BoardObject, mode: 'push' | 'live' = 'push') =>
    board.update((cur) => (cur.some((o) => ids.has(o.id)) ? cur.map((o) => (ids.has(o.id) ? fn(o) : o)) : cur), mode);

  const startEdit = (id: string) => {
    const o = find(id);
    if (!o || !canEdit(o) || (o.kind !== 'text' && o.kind !== 'sticky' && o.kind !== 'frame')) return;
    if (editingRef.current && editingRef.current !== id) endEdit(editingRef.current);
    board.begin();
    newEdit.current = null;
    setSelection(new Set([id]));
    setEditing(id);
  };
  const endEdit = (id: string) => {
    if (editingRef.current !== id) return;
    setEditing(null);
    const o = find(id);
    if (o && (o.kind === 'text' || o.kind === 'sticky') && !o.text.trim()) {
      // an empty text or sticky is not worth keeping
      if (newEdit.current === id) board.discard();
      else board.update((cur) => cur.filter((x) => x.id !== id), 'live');
      setSelection(new Set([...selRef.current].filter((k) => k !== id)));
    } else if (o && o.kind === 'frame' && !o.title.trim()) {
      patch(new Set([id]), (x) => (x.kind === 'frame' ? { ...x, title: 'Frame' } : x), 'live');
    }
    newEdit.current = null;
    board.end();
  };
  const setText = (id: string, text: string) => patch(new Set([id]), (o) => (o.kind === 'text' || o.kind === 'sticky' ? { ...o, text } : o), 'live');
  const setTitle = (id: string, title: string) => patch(new Set([id]), (o) => (o.kind === 'frame' ? { ...o, title } : o), 'live');
  const setRatio = (id: string, ratio: number) => patch(new Set([id]), (o) => (o.kind === 'image' ? { ...o, ratio } : o), 'live');

  const selectedObjs = () => [...selRef.current].filter(isObjKey).map(find).filter((o): o is BoardObject => !!o);

  const deleteObjs = (list: BoardObject[]) => {
    const gone = list.filter(canEdit);
    if (!gone.length) return;
    const ids = new Set(gone.map((o) => o.id));
    board.update((cur) => cur.filter((o) => !ids.has(o.id)));
    setSelection(new Set([...selRef.current].filter((k) => !ids.has(k))));
    const what = gone.length > 1 ? `${gone.length} items deleted` : `${KIND_NAME[gone[0].kind]} deleted`;
    const back = (cur: BoardObject[]) => [...cur, ...gone.filter((g) => !cur.some((o) => o.id === g.id))];
    toast(what, {
      action: {
        label: 'Undo',
        // the toast outlives the canvas: if it has closed, put them back in storage so they're there next time
        run: () => { if (alive.current) board.update(back); else { const cur = readBoard(storageKey) ?? []; writeBoard(storageKey, back(cur)); } },
      },
    });
  };
  const duplicate = () => {
    const src = selectedObjs().filter((o) => canEdit(o) && o.kind !== 'comment');
    if (!src.length) return;
    const copies = src.map((o) => ({ ...shifted(o, 24, 24), id: uid(), ...meta() }) as BoardObject);
    addObjects(copies);
  };
  const reorder = (dir: 1 | -1) => {
    const ids = new Set(selectedObjs().filter(canEdit).map((o) => o.id));
    if (!ids.size) return;
    board.update((cur) => {
      const a = [...cur];
      if (dir === 1) { for (let i = a.length - 2; i >= 0; i--) if (ids.has(a[i].id) && !ids.has(a[i + 1].id)) [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
      else { for (let i = 1; i < a.length; i++) if (ids.has(a[i].id) && !ids.has(a[i - 1].id)) [a[i], a[i - 1]] = [a[i - 1], a[i]]; }
      return a.every((o, i) => o === cur[i]) ? cur : a;
    });
  };
  const recolor = (c: ColorKey) => {
    const ids = new Set(selectedObjs().filter(canEdit).map((o) => o.id));
    patch(ids, (o) => (isMark(o) || o.kind === 'image' ? o : { ...o, color: c }));
  };
  const toggleLock = (list: BoardObject[]) => {
    const ok = list.filter(mayChange);
    if (!ok.length) return;
    const to = !ok.every((o) => o.locked);
    patch(new Set(ok.map((o) => o.id)), (o) => ({ ...o, locked: to || undefined }));
  };
  const toggleHidden = (o: BoardObject) => {
    if (!mayChange(o)) return;
    patch(new Set([o.id]), (x) => ({ ...x, hidden: !x.hidden || undefined }));
    if (!o.hidden) setSelection(new Set([...selRef.current].filter((k) => k !== o.id)));
  };

  /* ---------- comments ---------- */
  const sendComment = (text: string) => {
    const now = new Date().toISOString();
    const msg = { id: uid(), by: meRef.current.id, text, at: now };
    const d = draftRef.current;
    if (d) {
      const c: CommentObj = { id: uid(), kind: 'comment', x: Math.round(d.x), y: Math.round(d.y), by: meRef.current.id, at: now, thread: [msg] };
      board.update((cur) => [...cur, c]);
      setDraft(null);
      setSelection(new Set([c.id]));
      return;
    }
    const open = openComment();
    if (open) patch(new Set([open.id]), (o) => (o.kind === 'comment' ? { ...o, thread: [...o.thread, msg], resolved: undefined } : o));
  };
  const openComment = (): CommentObj | undefined => {
    const one = selRef.current.size === 1 ? find([...selRef.current][0]) : undefined;
    return one?.kind === 'comment' ? one : undefined;
  };
  const canModerate = (c: CommentObj) => c.by === meRef.current.id || !roRef.current;

  /* ---------- placing ---------- */
  const makeAt = (what: AddWhat | 'frame', r: Rect): BoardObject => {
    const m = meta();
    const x = Math.round(r.x), y = Math.round(r.y), w = Math.round(r.w), h = Math.round(r.h);
    switch (what) {
      case 'frame': {
        const n = board.live.current.filter((o) => o.kind === 'frame').length + 1;
        return { id: uid(), kind: 'frame', x, y, w: Math.max(80, w), h: Math.max(60, h), title: `Frame ${n}`, ...m };
      }
      case 'arrow': case 'line':
        return { id: uid(), kind: what, x, y, x2: x + w, y2: y + h, ...m };
      case 'text':
        return { id: uid(), kind: 'text', x, y, w: Math.max(80, w), text: '', ...m };
      case 'sticky':
        return { id: uid(), kind: 'sticky', x, y, w: Math.max(120, w), text: '', ...m };
      default:
        return { id: uid(), kind: what, x, y, w: Math.max(16, w), h: Math.max(16, h), ...m };
    }
  };
  /** + popover: put a new thing in the middle of what's on screen */
  const addAtCenter = (what: AddWhat) => {
    if (roRef.current) return;
    const c = viewCenter();
    const dims = what === 'frame' ? [640, 400] : what === 'text' ? [420, 40] : what === 'sticky' ? [240, 168] : what === 'arrow' || what === 'line' ? [200, 0] : [200, 200];
    const o = makeAt(what, { x: c.x - dims[0] / 2, y: c.y - dims[1] / 2, w: dims[0], h: dims[1] });
    setTool('select');
    addObjects([o], what === 'text' || what === 'sticky');
  };
  const placeImages = async (files: File[], at: Point) => {
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (files.length > imgs.length) toast(imgs.length ? 'Only images go on the canvas. The other files were skipped.' : 'Only images go on the canvas');
    if (!imgs.length) return;
    const W = 320, GAP = 24;
    let x = at.x - (imgs.length * W + (imgs.length - 1) * GAP) / 2;
    const made: BoardObject[] = [];
    let temp = false;
    for (const f of imgs) {
      const r = await readImage(f);
      if (!alive.current) return;
      if (!r) continue;
      made.push({ id: uid(), kind: 'image', x: Math.round(x), y: Math.round(at.y - (W * r.ratio) / 2), w: W, src: r.src, ratio: r.ratio, name: f.name.replace(/\.[^.]+$/, ''), ...meta() });
      x += W + GAP;
      temp = temp || r.temp;
    }
    if (!made.length) { toast('Those images couldn’t be read'); return; }
    addObjects(made);
    if (temp) toast('Images over 4 MB stay on this canvas until you close the page');
  };
  const takeFiles = (files: File[], at: Point) => {
    if (roRef.current || !files.length) return;
    const fn = P.current.onDropFiles;
    const rest = fn ? fn(files, at) : files;
    if (rest && rest.length) void placeImages(rest, at);
  };

  /* ====================================================================================================
     pointers: pan, pinch, select, move, marquee, draw, place, resize
     ==================================================================================================== */
  const g = useRef<G | null>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const attached = useRef<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void } | null>(null);
  /** elements a finished move left a temporary offset on, cleared once the new positions render */
  const pendingClear = useRef<HTMLElement[]>([]);

  useLayoutEffect(() => {
    if (!pendingClear.current.length) return;
    pendingClear.current.forEach((el) => { el.style.translate = ''; });
    pendingClear.current = [];
  });

  const vpBox = () => vpRef.current?.getBoundingClientRect() ?? new DOMRect();

  const endGestureClasses = () => {
    const vp = vpRef.current;
    vp?.classList.remove('is-panning', 'is-dragging', 'is-resizing');
    if (marqRef.current) marqRef.current.hidden = true;
  };

  /** stop whatever one pointer was doing, as if it were cancelled (a second finger makes it a pinch) */
  const abortGesture = () => {
    hideGuides();
    const G = g.current;
    if (!G) return;
    if (G.t === 'move') {
      cancelAnimationFrame(G.raf);
      G.els.forEach((el) => { el.style.translate = ''; });
    }
    if (G.t === 'draw') { cancelAnimationFrame(G.raf); setDrawing(null); }
    if (G.t === 'resize') { cancelAnimationFrame(G.raf); board.discard(); }
    g.current = null;
    endGestureClasses();
    setBusy(false);
  };

  const detach = () => {
    const a = attached.current;
    if (!a) return;
    window.removeEventListener('pointermove', a.move);
    window.removeEventListener('pointerup', a.up);
    window.removeEventListener('pointercancel', a.up);
    attached.current = null;
  };
  const attach = () => {
    if (attached.current) return;
    const move = (e: PointerEvent) => H.current.onMove(e);
    const up = (e: PointerEvent) => H.current.onUp(e);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    attached.current = { move, up };
  };
  useEffect(() => () => {
    detach();
    const G = g.current;
    if (G && 'raf' in G) cancelAnimationFrame(G.raf);
    g.current = null;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const startPan = (e: { pointerId: number; clientX: number; clientY: number }, touch: boolean, onTap?: () => void) => {
    const c = cam.current;
    g.current = { t: 'pan', id: e.pointerId, sx: e.clientX, sy: e.clientY, cx: c.x, cy: c.y, moved: false, touch, onTap };
  };

  /* ---------- smart guides: while things are moved, their edges and middles catch on their neighbours' ---------- */
  const hideGuides = () => { if (guideV.current) guideV.current.hidden = true; if (guideH.current) guideH.current.hidden = true; };
  /** at the start of a move: the box of what moves, and every line of what stays that it could meet */
  const lineUpWith = (M: Extract<G, { t: 'move' }>) => {
    M.box = null; M.xs = []; M.ys = [];
    const w = worldRef.current;
    if (!w || !canvasSettings.get().guides) return;
    M.box = union(M.els.map(elRect));
    const mine = (el: Element) => M.els.some((m) => m === el || m.contains(el) || el.contains(m));
    w.querySelectorAll<HTMLElement>('[data-ck-obj], [data-ck-node]').forEach((el) => {
      const k = el.dataset.kind;
      if (k === 'comment' || k === 'stamp' || k === 'arrow' || k === 'line' || !el.offsetWidth || mine(el)) return;
      const r = elRect(el);
      M.xs!.push({ at: r.x, a: r.y, b: r.y + r.h }, { at: r.x + r.w / 2, a: r.y, b: r.y + r.h }, { at: r.x + r.w, a: r.y, b: r.y + r.h });
      M.ys!.push({ at: r.y, a: r.x, b: r.x + r.w }, { at: r.y + r.h / 2, a: r.x, b: r.x + r.w }, { at: r.y + r.h, a: r.x, b: r.x + r.w });
    });
  };
  /** one step of a move: the offset after it has caught on the nearest line (⌘ held: it moves free), guides drawn */
  const linedUp = (M: Extract<G, { t: 'move' }>, dx: number, dy: number, free: boolean): [number, number] => {
    const b = M.box;
    if (!b || free) { hideGuides(); return [dx, dy]; }
    const reach = 6 / cam.current.z;
    const nearest = (edges: Edge[], marks: number[]) => {
      let best: (Edge & { d: number }) | null = null;
      for (const m of marks) for (const e of edges) {
        const d = e.at - m;
        if (Math.abs(d) < reach && (!best || Math.abs(d) < Math.abs(best.d))) best = { ...e, d };
      }
      return best;
    };
    const x = nearest(M.xs ?? [], [b.x + dx, b.x + b.w / 2 + dx, b.x + b.w + dx]);
    const y = nearest(M.ys ?? [], [b.y + dy, b.y + b.h / 2 + dy, b.y + b.h + dy]);
    const nx = dx + (x?.d ?? 0), ny = dy + (y?.d ?? 0);
    const v = guideV.current, h = guideH.current;
    if (v) {
      v.hidden = !x;
      if (x) { const top = Math.min(x.a, b.y + ny), end = Math.max(x.b, b.y + b.h + ny); v.style.left = `${x.at}px`; v.style.top = `${top}px`; v.style.height = `${end - top}px`; }
    }
    if (h) {
      h.hidden = !y;
      if (y) { const left = Math.min(y.a, b.x + nx), end = Math.max(y.b, b.x + b.w + nx); h.style.top = `${y.at}px`; h.style.left = `${left}px`; h.style.width = `${end - left}px`; }
    }
    return [nx, ny];
  };

  /** begin moving the selection (objects, things inside selected frames, and the host's nodes) */
  const startMove = (e: RPointerEvent, next: ReadonlySet<string>, onTap?: () => void) => {
    const objs = [...next].filter(isObjKey).map(find).filter((o): o is BoardObject => !!o && canEdit(o) && !o.hidden);
    const ids = new Set(objs.map((o) => o.id));
    const nodeKeys = !roRef.current && P.current.onMoveNodes ? [...next].filter((k) => !isObjKey(k)) : [];
    const keys = new Set(nodeKeys);
    // frames carry what's inside them
    objs.filter((o) => o.kind === 'frame').forEach((f) => {
      const fr = objRect(f);
      board.live.current.forEach((o) => {
        if (ids.has(o.id) || o.hidden || o.locked || o.kind === 'frame') return;
        const r = objRect(o);
        if (contains(fr, { x: r.x + r.w / 2, y: r.y + r.h / 2, w: 0, h: 0 })) ids.add(o.id);
      });
      if (!roRef.current && P.current.onMoveNodes) {
        worldRef.current?.querySelectorAll<HTMLElement>('[data-ck-node]').forEach((el) => {
          const k = el.dataset.ckNode;
          if (k && !keys.has(k) && contains(fr, elRect(el))) keys.add(k);
        });
      }
    });
    const els = [...[...ids].map(objEl), ...[...keys].map(nodeEl)].filter((el): el is HTMLElement => !!el);
    if (!els.length) return;
    g.current = { t: 'move', id: e.pointerId, sx: e.clientX, sy: e.clientY, started: false, els, ids: [...ids], keys: [...keys], dx: 0, dy: 0, raf: 0, onTap };
  };

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    const t = e.target as HTMLElement;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    attach();
    cancelFly();
    if (ctx) setCtx(null);

    // a second finger: pinch, whatever the first one was doing
    if (pts.current.size === 2) {
      abortGesture();
      const [a, b] = [...pts.current.values()];
      const r = vpBox();
      const c = cam.current;
      g.current = { t: 'pinch', d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: c.z, mx: (a.x + b.x) / 2 - r.left, my: (a.y + b.y) / 2 - r.top, cx: c.x, cy: c.y };
      return;
    }
    if (pts.current.size > 2) return;

    const drop = () => { pts.current.delete(e.pointerId); if (!pts.current.size) detach(); };
    const touch = e.pointerType === 'touch';
    const middle = e.pointerType === 'mouse' && e.button === 1;

    // a press anywhere outside the text being edited finishes the edit
    const ed = editingRef.current;
    if (ed && !t.closest(`[data-ck-obj="${escSel(ed)}"]`)) (document.activeElement as HTMLElement | null)?.blur?.();

    if (middle || toolRef.current === 'hand' || spaceRef.current) {
      e.preventDefault();
      startPan(e, touch);
      return;
    }
    if (t.closest(CONTROL)) { drop(); return; }

    const tl = toolRef.current;
    if (tl !== 'select') {
      if (roRef.current && EDIT_TOOLS.includes(tl)) { setTool('select'); drop(); return; }
      if (isShapeTool(tl) || tl === 'frame') {
        e.preventDefault();
        const w = toWorld(e.clientX, e.clientY);
        g.current = { t: 'draw', id: e.pointerId, kind: tl, sx: e.clientX, sy: e.clientY, wx: w.x, wy: w.y, ex: w.x, ey: w.y, started: false, raf: 0, shift: e.shiftKey };
        return;
      }
      if (tl === 'comment') {
        // an existing pin opens instead of starting a new one
        const pin = t.closest<HTMLElement>('[data-ck-obj]');
        const o = pin ? find(pin.dataset.ckObj ?? '') : undefined;
        if (o?.kind === 'comment') { setDraft(null); setSelection(new Set([o.id])); drop(); return; }
      }
      g.current = { t: 'place', id: e.pointerId, kind: tl as 'text' | 'sticky' | 'comment' | 'stamp', sx: e.clientX, sy: e.clientY, touch };
      return;
    }

    // ----- the Select tool -----
    const oEl = t.closest<HTMLElement>('[data-ck-obj]');
    const rz = t.closest<HTMLElement>('[data-ck-rz]');
    let frameTap: string | null = null;
    if (oEl) {
      const id = oEl.dataset.ckObj ?? '';
      const o = find(id);
      if (!o) { drop(); return; }
      if (rz && canEdit(o)) {
        e.preventDefault();
        // a rename in progress finishes first, so the resize is its own undo step
        if (editingRef.current) (document.activeElement as HTMLElement | null)?.blur?.();
        board.begin();
        setBusy(true);
        vpRef.current?.classList.add('is-resizing');
        g.current = { t: 'resize', id: e.pointerId, oid: id, h: rz.dataset.ckRz ?? 'se', sx: e.clientX, sy: e.clientY, o0: o, ex: e.clientX, ey: e.clientY, shift: e.shiftKey, raf: 0 };
        return;
      }
      if (t.closest('[data-ck-body]')) {
        // inside a frame: like empty canvas (a drag draws a selection rectangle) and a click selects the frame…
        // …but once the frame is selected, a mouse drag inside it moves it (and what it holds), as in any design tool
        if (!touch && !e.shiftKey && selRef.current.has(id) && canEdit(o) && editingRef.current !== id) {
          if (draftRef.current) setDraft(null);
          const cur = selRef.current;
          g.current = null;
          startMove(e, cur, cur.size > 1 ? () => setSelection(new Set([id])) : undefined);
          if (g.current) return;
        }
        frameTap = id;
      } else {
        if (draftRef.current) setDraft(null);
        if (e.shiftKey) {
          const n = new Set(selRef.current);
          if (n.has(id)) n.delete(id); else n.add(id);
          setSelection(n);
          drop();
          return;
        }
        const cur = selRef.current;
        const next = cur.has(id) ? cur : new Set([id]);
        if (next !== cur) setSelection(next);
        const movable = canEdit(o) && editingRef.current !== id;
        // a click on one of several selected things narrows the selection to it, unless it was dragged
        const narrow = cur.has(id) && cur.size > 1 ? () => setSelection(new Set([id])) : undefined;
        if (!movable) { if (touch) startPan(e, true); else drop(); return; }
        startMove(e, next, narrow);
        if (!g.current) drop();
        return;
      }
    }

    const nEl = frameTap ? null : t.closest<HTMLElement>('[data-ck-node]');
    if (nEl) {
      const key = nEl.dataset.ckNode ?? '';
      if (draftRef.current) setDraft(null);
      if (e.shiftKey) {
        const n = new Set(selRef.current);
        if (n.has(key)) n.delete(key); else n.add(key);
        setSelection(n);
        drop();
        return;
      }
      const cur = selRef.current;
      const next = cur.has(key) ? cur : new Set([key]);
      const onHandle = !!t.closest('[data-ck-handle]') || nEl.hasAttribute('data-ck-movable');
      const movable = !roRef.current && !!P.current.onMoveNodes && onHandle;
      // a finger on something it can't move pans the board (big frames never trap a touch); a tap selects it
      if (touch && !movable) { startPan(e, true, () => setSelection(next)); return; }
      if (next !== cur) setSelection(next);
      if (!movable) { drop(); return; }
      startMove(e, next, cur.has(key) && cur.size > 1 ? () => setSelection(new Set([key])) : undefined);
      if (!g.current) drop();
      return;
    }

    // empty canvas (or the inside of a frame): a finger pans, a mouse draws a selection rectangle; a tap clears
    const base: ReadonlySet<string> = e.shiftKey ? new Set(selRef.current) : new Set<string>();
    const tap = () => {
      if (draftRef.current) { setDraft(null); return; }
      if (frameTap) { setSelection(e.shiftKey ? new Set([...selRef.current, frameTap]) : new Set([frameTap])); return; }
      if (!e.shiftKey && selRef.current.size) setSelection(new Set());
    };
    if (touch) { startPan(e, true, tap); return; }
    g.current = { t: 'marq', id: e.pointerId, sx: e.clientX, sy: e.clientY, base, started: false, onTap: tap };
  };

  const onMove = (e: PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = g.current;
    if (!G) return;
    if (G.t === 'pinch') {
      const [a, b] = [...pts.current.values()];
      if (!a || !b) return;
      const r = vpBox();
      const mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      const z = clamp((G.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / G.d0, Z_MIN, Z_MAX);
      const k = z / G.z0;
      set({ z, x: mx - (G.mx - G.cx) * k, y: my - (G.my - G.cy) * k });
      return;
    }
    if (e.pointerId !== G.id) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) { onUp(e); return; }
    const dx = e.clientX - G.sx, dy = e.clientY - G.sy;
    const d = Math.hypot(dx, dy);

    switch (G.t) {
      case 'pan':
        if (!G.moved && d > (G.touch ? 8 : 3)) { G.moved = true; vpRef.current?.classList.add('is-panning'); }
        if (G.moved) set({ z: cam.current.z, x: G.cx + dx, y: G.cy + dy });
        return;
      case 'move': {
        if (!G.started) {
          if (d < 4) return;
          G.started = true;
          setBusy(true);
          vpRef.current?.classList.add('is-dragging');
          lineUpWith(G);
        }
        const z = cam.current.z;
        [G.dx, G.dy] = linedUp(G, dx / z, dy / z, e.metaKey || e.ctrlKey);
        if (!G.raf) G.raf = requestAnimationFrame(() => {
          const M = g.current;
          if (!M || M.t !== 'move') return;
          M.raf = 0;
          M.els.forEach((el) => { el.style.translate = `${M.dx}px ${M.dy}px`; });
        });
        return;
      }
      case 'marq': {
        if (!G.started && d < 4) return;
        G.started = true;
        const m = marqRef.current, r = vpBox();
        if (!m) return;
        m.hidden = false;
        m.style.transform = `translate(${Math.min(G.sx, e.clientX) - r.left}px, ${Math.min(G.sy, e.clientY) - r.top}px)`;
        m.style.width = `${Math.abs(dx)}px`;
        m.style.height = `${Math.abs(dy)}px`;
        return;
      }
      case 'draw': {
        const w = toWorld(e.clientX, e.clientY);
        G.ex = w.x; G.ey = w.y; G.shift = e.shiftKey;
        if (!G.started && d < 3) return;
        if (!G.started) { G.started = true; setBusy(true); }
        if (!G.raf) G.raf = requestAnimationFrame(() => {
          const D = g.current;
          if (!D || D.t !== 'draw') return;
          D.raf = 0;
          setDrawing(drawRect(D));
        });
        return;
      }
      case 'place':
        // a finger that moves is panning
        if (G.touch && d > 8) startPan({ pointerId: G.id, clientX: G.sx, clientY: G.sy }, true);
        return;
      case 'resize':
        G.ex = e.clientX; G.ey = e.clientY; G.shift = e.shiftKey;
        if (!G.raf) G.raf = requestAnimationFrame(() => {
          const R = g.current;
          if (!R || R.t !== 'resize') return;
          R.raf = 0;
          const next = resized(R);
          board.update((cur) => cur.map((o) => (o.id === R.oid ? next : o)), 'live');
        });
        return;
    }
  };

  /** the drawn box in world units; Shift makes it square (or snaps a line to 45°) */
  const drawRect = (D: Extract<G, { t: 'draw' }>): Drawing => {
    let x1 = D.ex, y1 = D.ey;
    if (D.shift) {
      const dx = x1 - D.wx, dy = y1 - D.wy;
      if (D.kind === 'arrow' || D.kind === 'line') {
        const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dx, dy);
        x1 = D.wx + Math.cos(a) * L; y1 = D.wy + Math.sin(a) * L;
      } else {
        const m = Math.max(Math.abs(dx), Math.abs(dy));
        x1 = D.wx + Math.sign(dx || 1) * m; y1 = D.wy + Math.sign(dy || 1) * m;
      }
    }
    return { kind: D.kind, x0: D.wx, y0: D.wy, x1, y1 };
  };

  /** the object being resized, from where the pointer is now */
  const resized = (R: Extract<G, { t: 'resize' }>): BoardObject => {
    const z = cam.current.z;
    const dx = (R.ex - R.sx) / z, dy = (R.ey - R.sy) / z;
    const o = R.o0, h = R.h;
    if (isLine(o)) {
      let px = (h === 'p1' ? o.x : o.x2) + dx, py = (h === 'p1' ? o.y : o.y2) + dy;
      if (R.shift) {
        const ox = h === 'p1' ? o.x2 : o.x, oy = h === 'p1' ? o.y2 : o.y;
        const a = Math.round(Math.atan2(py - oy, px - ox) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(px - ox, py - oy);
        px = ox + Math.cos(a) * L; py = oy + Math.sin(a) * L;
      }
      return h === 'p1' ? { ...o, x: Math.round(px), y: Math.round(py) } : { ...o, x2: Math.round(px), y2: Math.round(py) };
    }
    if (o.kind === 'text' || o.kind === 'sticky') {
      const min = o.kind === 'text' ? 80 : 140;
      const w = clamp(Math.round(o.w + (h === 'w' ? -dx : dx)), min, 2400);
      return { ...o, w, x: h === 'w' ? o.x + o.w - w : o.x };
    }
    if (o.kind === 'image') {
      const ratio = o.ratio ?? 0.75;
      const w = clamp(Math.round(o.w + (h.includes('w') ? -dx : dx)), 40, 4000);
      return { ...o, w, x: h.includes('w') ? o.x + o.w - w : o.x, y: h.includes('n') ? Math.round(o.y + o.w * ratio - w * ratio) : o.y };
    }
    if (o.kind === 'frame' || o.kind === 'rect' || o.kind === 'ellipse' || o.kind === 'triangle') {
      const min = o.kind === 'frame' ? 80 : 16;
      let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
      if (h.includes('w')) x1 += dx;
      if (h.includes('e')) x2 += dx;
      if (h.includes('n')) y1 += dy;
      if (h.includes('s')) y2 += dy;
      let w = Math.max(min, Math.abs(x2 - x1)), hh = Math.max(min, Math.abs(y2 - y1));
      if (R.shift) { const k = Math.max(w / o.w, hh / o.h); w = Math.max(min, o.w * k); hh = Math.max(min, o.h * k); }
      // the corner opposite the handle stays put
      const x = h.includes('w') ? o.x + o.w - w : o.x, y = h.includes('n') ? o.y + o.h - hh : o.y;
      return { ...o, x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) };
    }
    return o;
  };

  const onUp = (e: PointerEvent) => {
    pts.current.delete(e.pointerId);
    const G = g.current;
    const cancel = e.type === 'pointercancel';
    if (G) {
      if (G.t === 'pinch') {
        if (pts.current.size < 2) g.current = null;
      } else if (e.pointerId === G.id) {
        g.current = null;
        finish(G, e, cancel);
      }
    }
    if (!pts.current.size) detach();
  };

  const finish = (G: Exclude<G, { t: 'pinch' }>, e: PointerEvent, cancel: boolean) => {
    const dist = Math.hypot(e.clientX - G.sx, e.clientY - G.sy);
    switch (G.t) {
      case 'pan':
        vpRef.current?.classList.remove('is-panning');
        if (!G.moved && !cancel) G.onTap?.();
        return;
      case 'move': {
        cancelAnimationFrame(G.raf);
        vpRef.current?.classList.remove('is-dragging');
        setBusy(false);
        hideGuides();
        if (!G.started) { if (!cancel) G.onTap?.(); return; }
        if (cancel) { G.els.forEach((el) => { el.style.translate = ''; }); return; }
        // where the last step left it, lined up or not
        const dx = Math.round(G.dx), dy = Math.round(G.dy);
        if (!dx && !dy) { G.els.forEach((el) => { el.style.translate = ''; }); return; }
        // hold the final offset until the committed positions render (the layout effect above takes it off)
        G.els.forEach((el) => { el.style.translate = `${dx}px ${dy}px`; });
        pendingClear.current = G.els;
        const els = G.els;
        requestAnimationFrame(() => {
          if (pendingClear.current !== els) return;
          els.forEach((el) => { el.style.translate = ''; });
          pendingClear.current = [];
        });
        if (G.ids.length) { const ids = new Set(G.ids); patch(ids, (o) => shifted(o, dx, dy)); }
        if (G.keys.length) P.current.onMoveNodes?.(G.keys, dx, dy);
        return;
      }
      case 'marq': {
        if (marqRef.current) marqRef.current.hidden = true;
        if (!G.started || cancel) { if (!cancel) G.onTap(); return; }
        const r = vpBox(), c = cam.current;
        const box: Rect = {
          x: (Math.min(G.sx, e.clientX) - r.left - c.x) / c.z, y: (Math.min(G.sy, e.clientY) - r.top - c.y) / c.z,
          w: Math.abs(e.clientX - G.sx) / c.z, h: Math.abs(e.clientY - G.sy) / c.z,
        };
        const hit: string[] = [];
        board.live.current.forEach((o) => {
          if (o.hidden || o.locked) return;
          const or = objRect(o);
          // a frame is caught only when the rectangle holds all of it (so a drag inside a frame doesn't pick it)
          if (o.kind === 'frame' ? contains(box, or) : intersects(box, or)) hit.push(o.id);
        });
        worldRef.current?.querySelectorAll<HTMLElement>('[data-ck-node]').forEach((el) => {
          const k = el.dataset.ckNode;
          if (k && intersects(box, elRect(el))) hit.push(k);
        });
        setSelection(new Set([...G.base, ...hit]));
        return;
      }
      case 'draw': {
        cancelAnimationFrame(G.raf);
        setDrawing(null);
        setBusy(false);
        if (cancel) return;
        let o: BoardObject;
        const line = G.kind === 'arrow' || G.kind === 'line';
        if (!G.started) {
          // a click: the default size, centred where it landed
          const [w, h] = G.kind === 'frame' ? [640, 400] : line ? [200, 0] : [200, 200];
          o = makeAt(G.kind, { x: G.wx - w / 2, y: G.wy - h / 2, w, h });
        } else {
          const end = toWorld(e.clientX, e.clientY);
          const d = drawRect({ ...G, ex: end.x, ey: end.y, shift: e.shiftKey });
          o = line
            ? makeAt(G.kind, { x: d.x0, y: d.y0, w: d.x1 - d.x0, h: d.y1 - d.y0 })
            : makeAt(G.kind, { x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) });
        }
        setTool('select');
        addObjects([o]);
        return;
      }
      case 'place': {
        if (cancel || dist > (G.touch ? 10 : 6)) return;
        const w = toWorld(e.clientX, e.clientY);
        if (G.kind === 'text') { setTool('select'); addObjects([makeAt('text', { x: w.x - 6, y: w.y - 20, w: 420, h: 40 })], true); }
        else if (G.kind === 'sticky') { setTool('select'); addObjects([makeAt('sticky', { x: w.x - 120, y: w.y - 60, w: 240, h: 168 })], true); }
        else if (G.kind === 'comment') { setSelection(new Set()); setDraft({ x: w.x, y: w.y }); }
        else {
          const st: BoardObject = { id: uid(), kind: 'stamp', x: Math.round(w.x), y: Math.round(w.y), stamp: stampRef.current, ...meta(), by: meRef.current.id };
          board.update((cur) => [...cur, st]);
        }
        return;
      }
      case 'resize':
        cancelAnimationFrame(G.raf);
        vpRef.current?.classList.remove('is-resizing');
        setBusy(false);
        if (cancel) { board.discard(); return; }
        { const next = resized(G); board.update((cur) => cur.map((o) => (o.id === G.oid ? next : o)), 'live'); }
        board.end();
        return;
    }
  };

  /* ---------- double-click: edit text, rename a frame, open the host's thing ---------- */
  const onDoubleClick = (e: RMouseEvent<HTMLDivElement>) => {
    if (toolRef.current !== 'select' || spaceRef.current) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, button, a, [data-ck-own]')) return;
    const oEl = t.closest<HTMLElement>('[data-ck-obj]');
    if (oEl && !t.closest('[data-ck-body]')) {
      const id = oEl.dataset.ckObj ?? '';
      startEdit(id);
      return;
    }
    const key = !oEl ? t.closest<HTMLElement>('[data-ck-node]')?.dataset.ckNode : undefined;
    if (key) P.current.onActivate?.(key);
  };

  /* ---------- keyboard focus on something off screen brings it into view ---------- */
  const onFocus = (e: RFocusEvent<HTMLDivElement>) => {
    const el = e.target as HTMLElement;
    if (!el.matches(':focus-visible') || el === vpRef.current) return;
    const owner = el.closest<HTMLElement>('[data-ck-obj], [data-ck-node]');
    if (!owner) return;
    const r = elRect(owner);
    if (!inView(r)) reveal(r);
  };

  /* ---------- drops ---------- */
  const onDragOver = (e: RDragEvent<HTMLDivElement>) => {
    if (roRef.current) return;
    const types = e.dataTransfer.types;
    const ok = types.includes('Files') || (types.includes('text/aivideo-asset') && !!P.current.onDropAsset);
    if (!ok) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropping) setDropping(true);
  };
  const onDrop = (e: RDragEvent<HTMLDivElement>) => {
    setDropping(false);
    if (roRef.current) return;
    const at = toWorld(e.clientX, e.clientY);
    const raw = e.dataTransfer.getData('text/aivideo-asset');
    if (raw && P.current.onDropAsset) { e.preventDefault(); P.current.onDropAsset(raw, at); return; }
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length) { e.preventDefault(); takeFiles(files, at); }
  };

  /* ---------- right-click ---------- */
  const onContextMenu = (e: RMouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (t.closest('textarea, input')) return;
    e.preventDefault();
    if (g.current) return;
    const oEl = t.closest<HTMLElement>('[data-ck-obj]');
    const onObj = !!oEl && !t.closest('[data-ck-body]');
    const nEl = onObj ? null : t.closest<HTMLElement>('[data-ck-node]');
    // the menu key (or Shift+F10) has no pointer position: open it at the focused thing
    let px = e.clientX, py = e.clientY;
    if (!px && !py) {
      const r = (oEl ?? nEl ?? vpRef.current)?.getBoundingClientRect();
      if (r) { px = r.left + Math.min(r.width / 2, 160); py = r.top + Math.min(r.height / 2, 120); }
    }
    const items: MenuEntry[] = [];
    const host = P.current.contextMenu;
    if (onObj && oEl) {
      const o = find(oEl.dataset.ckObj ?? '');
      if (!o) return;
      if (!selRef.current.has(o.id)) setSelection(new Set([o.id]));
      const many = selRef.current.has(o.id) ? selectedObjs() : [o];
      const ok = canEdit(o);
      if (o.kind === 'comment') {
        items.push({ label: 'Open comment', icon: 'note', hint: '↵', onSelect: () => setSelection(new Set([o.id])) });
        if (canModerate(o)) {
          items.push({ label: o.resolved ? 'Reopen' : 'Resolve', icon: 'check', onSelect: () => patch(new Set([o.id]), (x) => (x.kind === 'comment' ? { ...x, resolved: !x.resolved || undefined } : x)) });
          items.push('sep', { label: 'Delete comment', icon: 'trash', danger: true, onSelect: () => deleteObjs([o]) });
        }
      } else if (ok) {
        if (o.kind === 'text' || o.kind === 'sticky') items.push({ label: 'Edit', icon: 'text', hint: '↵', onSelect: () => startEdit(o.id) });
        if (o.kind === 'frame') items.push({ label: 'Rename', icon: 'text', hint: '↵', onSelect: () => startEdit(o.id) });
        if (o.kind !== 'stamp') {
          items.push({ label: 'Duplicate', icon: 'copy', hint: '⌘D', onSelect: duplicate });
          items.push({ label: 'Bring forward', icon: <CkIcon name="forward" />, hint: ']', onSelect: () => reorder(1) });
          items.push({ label: 'Send backward', icon: <CkIcon name="backward" />, hint: '[', onSelect: () => reorder(-1) });
          items.push('sep', { label: 'Lock', icon: 'lock', onSelect: () => toggleLock(many) });
        }
        items.push({ label: 'Hide', icon: 'eye', onSelect: () => many.forEach(toggleHidden) });
        items.push('sep', { label: many.length > 1 ? `Delete ${many.length} items` : 'Delete', icon: 'trash', hint: '⌫', danger: true, onSelect: () => deleteObjs(many) });
        // what the host can do with it comes first
        const mine = host?.(o.id, t) ?? [];
        if (mine.length) items.unshift(...mine, 'sep');
      } else if (o.locked && mayChange(o)) {
        // locked: the one thing to offer is a way back
        items.push({ label: 'Unlock', icon: <CkIcon name="unlock" />, onSelect: () => toggleLock(many) });
        items.push({ label: 'Hide', icon: 'eye', onSelect: () => many.forEach(toggleHidden) });
      }
    } else if (nEl) {
      const key = nEl.dataset.ckNode ?? '';
      if (!selRef.current.has(key)) setSelection(new Set([key]));
      items.push(...(host?.(key, t) ?? []));
    } else {
      const w = toWorld(px, py);
      if (!roRef.current) {
        items.push({ label: 'Add text here', icon: 'text', hint: 'T', onSelect: () => addObjects([makeAt('text', { x: w.x - 6, y: w.y - 20, w: 420, h: 40 })], true) });
        items.push({ label: 'Add a sticky note here', icon: 'note', hint: 'N', onSelect: () => addObjects([makeAt('sticky', { x: w.x - 120, y: w.y - 60, w: 240, h: 168 })], true) });
      }
      items.push({ label: 'Comment here', icon: <CkIcon name="comment" />, hint: 'C', onSelect: () => { setSelection(new Set()); setDraft(w); } });
      const extra = host?.(null, t) ?? [];
      if (extra.length) items.push('sep', ...extra);
      items.push('sep', { label: 'Fit to content', icon: 'fit', hint: '⌘0', onSelect: () => fit() }, { label: 'Zoom to 100%', icon: 'zoomIn', hint: '⇧0', onSelect: () => zoomTo(1) });
    }
    const clean = items.filter((it, i) => it !== 'sep' || (i > 0 && i < items.length - 1 && items[i - 1] !== 'sep'));
    if (clean.length) setCtx({ x: px, y: py, items: clean });
  };

  /* ====================================================================================================
     keyboard
     ==================================================================================================== */
  const selectAll = () => {
    const keys = board.live.current.filter((o) => !o.hidden && !o.locked).map((o) => o.id);
    worldRef.current?.querySelectorAll<HTMLElement>('[data-ck-node]').forEach((el) => { if (el.dataset.ckNode) keys.push(el.dataset.ckNode); });
    setSelection(new Set(keys));
  };
  const nudge = (dx: number, dy: number) => {
    const objs = selectedObjs().filter(canEdit);
    if (objs.length) patch(new Set(objs.map((o) => o.id)), (o) => shifted(o, dx, dy));
    const keys = [...selRef.current].filter((k) => !isObjKey(k));
    if (keys.length && !roRef.current) P.current.onMoveNodes?.(keys, dx, dy);
  };
  const escape = () => {
    if (draftRef.current) { setDraft(null); return; }
    if (toolRef.current !== 'select') { setTool('select'); return; }
    if (selRef.current.size) setSelection(new Set());
  };
  const enter = (): boolean => {
    const active = document.activeElement as HTMLElement | null;
    const owner = active?.closest?.('[data-ck-obj], [data-ck-node]') as HTMLElement | null;
    const key = owner?.dataset.ckObj ?? owner?.dataset.ckNode ?? (selRef.current.size === 1 ? [...selRef.current][0] : undefined);
    if (!key) return false;
    if (isObjKey(key)) {
      const o = find(key);
      if (!o) return false;
      if (o.kind === 'comment') setSelection(new Set([o.id]));
      else startEdit(o.id);
      return true;
    }
    P.current.onActivate?.(key);
    return true;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const root = rootRef.current;
    const t = e.target as Node | null;
    const mine = !t || t === document.body || t === document.documentElement || !!root?.contains(t);
    if (!mine || isTyping(e.target)) return;
    if (P.current.onKeyDown?.(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key;

    if (k === ' ' && !mod) {
      if (isControl(e.target)) return;
      e.preventDefault();
      if (!spaceRef.current) setSpace(true);
      return;
    }
    if (mod) {
      const lk = k.toLowerCase();
      if (lk === 'z') { e.preventDefault(); if (e.shiftKey) board.redo(); else board.undo(); }
      else if (lk === 'y') { e.preventDefault(); board.redo(); }
      else if (k === '0') { e.preventDefault(); fit(); }
      else if (k === '=' || k === '+') { e.preventDefault(); zoomBy(1.25); }
      else if (k === '-' || k === '_') { e.preventDefault(); zoomBy(0.8); }
      else if (lk === 'a' && !e.shiftKey) { e.preventDefault(); selectAll(); }
      else if (lk === 'd') { e.preventDefault(); duplicate(); }
      return;
    }
    if (e.altKey) return;
    if (e.shiftKey && e.code === 'Digit1') { e.preventDefault(); fit(); return; }
    if (e.shiftKey && e.code === 'Digit2') { e.preventDefault(); if (selRef.current.size) fitKeys([...selRef.current]); return; }
    if (e.shiftKey && e.code === 'Digit0') { e.preventDefault(); zoomTo(1); return; }

    const ro = roRef.current;
    switch (k.length === 1 ? k.toLowerCase() : k) {
      case 'v': setTool('select'); break;
      case 'h': setTool('hand'); break;
      case 's': if (!ro) setTool(shapeRef.current); break;
      case 'r': if (!ro) { setShape('rect'); setTool('rect'); } break;
      case 'o': if (!ro) { setShape('ellipse'); setTool('ellipse'); } break;
      case 'f': if (!ro) setTool('frame'); break;
      case 't': if (!ro) setTool('text'); break;
      case 'n': if (!ro) setTool('sticky'); break;
      case 'c': setTool('comment'); break;
      case 'e': setTool('stamp'); break;
      case 'l': setLayersOpen(!layersOpenRef.current); break;
      case ']': reorder(1); break;
      case '[': reorder(-1); break;
      case 'Escape': escape(); break;
      case 'Delete': case 'Backspace': {
        const objs = selectedObjs();
        if (!objs.length) return;
        e.preventDefault();
        deleteObjs(objs);
        return;
      }
      case 'Enter':
        if (isControl(e.target)) return;
        if (enter()) e.preventDefault();
        return;
      case 'ArrowLeft': case 'ArrowRight': case 'ArrowUp': case 'ArrowDown': {
        if (isControl(e.target)) return;
        e.preventDefault();
        const dx = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0, dy = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
        if (selRef.current.size && !ro) nudge(dx * (e.shiftKey ? 40 : 8), dy * (e.shiftKey ? 40 : 8));
        else if (!selRef.current.size) { const c = cam.current, st = e.shiftKey ? 320 : 80; fly({ z: c.z, x: c.x - dx * st, y: c.y - dy * st }, 160); }
        return;
      }
      default: return;
    }
  };
  const layersOpenRef = useRef(layersOpen);
  layersOpenRef.current = layersOpen;

  useEffect(() => {
    const down = (e: KeyboardEvent) => H.current.onKey(e);
    const up = (e: KeyboardEvent) => { if (e.key === ' ' && spaceRef.current) setSpace(false); };
    const blur = () => { if (spaceRef.current) setSpace(false); };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [setSpace]);

  /* ---------- latest handlers for listeners registered once ---------- */
  const H = useRef({ onMove, onUp, onKey, setText, setTitle, endEdit, setRatio });
  H.current = { onMove, onUp, onKey, setText, setTitle, endEdit, setRatio };

  const ops = useMemo<ObjOps>(() => ({
    setText: (id, t) => H.current.setText(id, t),
    setTitle: (id, t) => H.current.setTitle(id, t),
    endEdit: (id) => H.current.endEdit(id),
    setRatio: (id, r) => H.current.setRatio(id, r),
    person: (id) => sel.person(getState(), id),
  }), []);

  /* ---------- the handle ---------- */
  const api = useRef<CanvasStageHandle | null>(null);
  api.current = {
    flyTo, fit, fitKeys, reveal, zoomBy, zoomTo,
    screenToWorld: toWorld, worldToScreen: toScreen, viewCenter,
    getCamera: () => ({ ...cam.current }),
    setCamera,
    getTool: () => toolRef.current,
    setTool,
    getSelection: () => [...selRef.current],
    select: (keys) => setSelection(new Set(keys)),
    rectOf,
    addImage: (img, at) => {
      const p = at ?? viewCenter();
      const w = img.w ?? 320;
      const o: BoardObject = { id: uid(), kind: 'image', x: Math.round(p.x - w / 2), y: Math.round(p.y - (w * (img.ratio ?? 0.75)) / 2), w, src: img.src, name: img.name, ...(img.ratio ? { ratio: img.ratio } : {}), ...(img.video ? { video: img.video } : {}), ...meta() };
      addObjects([o]);
      return o.id;
    },
    addObjects: (list) => addObjects(list),
    place: (list) => { if (list.length) board.update((cur) => [...cur, ...list], 'push'); },
    getObjects: () => board.live.current,
  };
  useImperativeHandle(handle, () => ({
    flyTo: (...a) => api.current!.flyTo(...a),
    fit: (...a) => api.current!.fit(...a),
    fitKeys: (...a) => api.current!.fitKeys(...a),
    reveal: (...a) => api.current!.reveal(...a),
    zoomBy: (...a) => api.current!.zoomBy(...a),
    zoomTo: (...a) => api.current!.zoomTo(...a),
    screenToWorld: (...a) => api.current!.screenToWorld(...a),
    worldToScreen: (...a) => api.current!.worldToScreen(...a),
    viewCenter: () => api.current!.viewCenter(),
    getCamera: () => api.current!.getCamera(),
    setCamera: (c) => api.current!.setCamera(c),
    getTool: () => api.current!.getTool(),
    setTool: (t) => api.current!.setTool(t),
    getSelection: () => api.current!.getSelection(),
    select: (k) => api.current!.select(k),
    rectOf: (k) => api.current!.rectOf(k),
    addImage: (...a) => api.current!.addImage(...a),
    addObjects: (l) => api.current!.addObjects(l),
    place: (l) => api.current!.place(l),
    getObjects: () => api.current!.getObjects(),
  }), []);

  /* ---------- where the selection toolbar goes ---------- */
  useLayoutEffect(() => {
    const objs = [...selection].filter(isObjKey).map((id) => objects.find((o) => o.id === id))
      .filter((o): o is BoardObject => !!o && !o.hidden && o.kind !== 'comment');
    const r = objs.length && !editing ? union(objs.map(objRect)) : null;
    setSelBox((prev) => (sameRect(prev, r) ? prev : r));
  }, [selection, objects, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ====================================================================================================
     render
     ==================================================================================================== */
  const activeTool: Tool = space ? 'hand' : tool;
  const frames = objects.filter((o) => o.kind === 'frame' && !o.hidden);
  const mids = objects.filter((o) => o.kind !== 'frame' && !isMark(o) && !o.hidden);
  const marks = objects.filter((o) => isMark(o) && !o.hidden);
  const single = selection.size === 1;
  const one = single ? objects.find((o) => selection.has(o.id)) : undefined;
  const thread = one?.kind === 'comment' ? one : undefined;
  const selObjs = objects.filter((o) => selection.has(o.id) && !o.hidden && o.kind !== 'comment');
  const showBar = !!selBox && !busy && tool === 'select' && !thread && selObjs.length > 0 && selObjs.some(mayChange);

  const hint = (() => {
    switch (tool) {
      case 'rect': case 'ellipse': case 'triangle': return `Drag to draw a ${KIND_NAME[tool].toLowerCase()}, or click for one`;
      case 'arrow': return 'Drag to draw an arrow';
      case 'line': return 'Drag to draw a line';
      case 'frame': return 'Drag to draw a frame, or click for one';
      case 'text': return 'Click to add text';
      case 'sticky': return 'Click to place a sticky note';
      case 'comment': return 'Click anywhere to comment';
      case 'stamp': return `Click to leave a stamp · ${stampLabel(stamp)}`;
      default: return null;
    }
  })();

  const view = (o: BoardObject) => (
    <ObjView
      key={o.id} o={o} ops={ops}
      selected={selection.has(o.id)} single={single && selection.has(o.id)}
      editing={editing === o.id} editable={canEdit(o) && tool === 'select'}
    />
  );

  const vpClass = ['ck2-vp', `t-${activeTool}`, readOnly ? 'is-ro' : 'can-edit', busy ? 'is-busy' : '', settings.grid ? '' : 'no-grid'].filter(Boolean).join(' ');

  return (
    <div ref={rootRef} className={`ck2${className ? ' ' + className : ''}`} style={{ '--ck2-lift': `${zoomLift}px`, '--ck2-right': `${rightInset}px` } as CSSProperties}>
      <div
        ref={vpRef}
        className={vpClass}
        tabIndex={0}
        role="region"
        aria-roledescription="canvas"
        aria-label={label}
        aria-describedby={hintId}
        onPointerDown={onPointerDown}
        onDoubleClick={onDoubleClick}
        onContextMenu={onContextMenu}
        onDragOver={onDragOver}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false); }}
        onDrop={onDrop}
        onFocus={onFocus}
      >
        <div ref={worldRef} className="ck2-world">
          <div className="ck2-layer">{frames.map(view)}</div>
          <SelCtx.Provider value={selection}>{children}</SelCtx.Provider>
          <div className="ck2-layer">{mids.map(view)}</div>
          {selBox && selObjs.length > 1 && !busy ? (
            <div className="ck2-selbox" style={{ left: selBox.x, top: selBox.y, width: selBox.w, height: selBox.h }} aria-hidden="true" />
          ) : null}
          {drawing ? <DrawGhost d={drawing} /> : null}
          <div className="ck2-layer">
            {marks.map(view)}
            {draft ? <DraftPin x={draft.x} y={draft.y} me={me} /> : null}
          </div>
          <i ref={guideV} className="ck2-guide is-v" hidden aria-hidden="true" />
          <i ref={guideH} className="ck2-guide is-h" hidden aria-hidden="true" />
          {settings.cursors && peers?.length ? <PeerCursors peers={peers} world={worldRef} rect={elRect} /> : null}
        </div>
        <div ref={marqRef} className="ck2-marq" hidden />
        {dropping ? <div className="ck2-drop" aria-hidden="true" /> : null}
        <p id={hintId} className="vh">
          Drag empty space or use the arrow keys to move around. Command plus and minus zoom, Command 0 fits everything.
          {readOnly ? ' Press C to comment and E to stamp.' : ' Press V to select, S for shapes, F for a frame, T for text, N for a sticky note, C to comment, E to stamp, L for layers.'}
        </p>
      </div>

      <div className="ck2-screen">
        {showBar && selBox ? (
          <Anchored stage={anchorStage} rect={selBox} place="above">
            <SelToolbar
              objs={selObjs}
              extra={P.current.selActions?.(selObjs) ?? null}
              onColor={recolor}
              onDuplicate={duplicate}
              onForward={() => reorder(1)}
              onBackward={() => reorder(-1)}
              onLock={() => toggleLock(selObjs)}
              onDelete={() => deleteObjs(selObjs)}
            />
          </Anchored>
        ) : null}
        {thread && !busy && !draft ? (
          <Anchored stage={anchorStage} rect={{ x: thread.x, y: thread.y, w: 0, h: 0 }} place="side">
            <ThreadCard
              key={thread.id}
              comment={thread}
              me={me}
              canModerate={canModerate(thread)}
              ops={ops}
              onSend={sendComment}
              onResolve={() => patch(new Set([thread.id]), (x) => (x.kind === 'comment' ? { ...x, resolved: !x.resolved || undefined } : x))}
              onDelete={() => deleteObjs([thread])}
              onClose={() => { setSelection(new Set()); vpRef.current?.focus({ preventScroll: true }); }}
            />
          </Anchored>
        ) : null}
        {draft ? (
          <Anchored stage={anchorStage} rect={{ x: draft.x, y: draft.y, w: 0, h: 0 }} place="side">
            <ThreadCard
              me={me}
              canModerate
              ops={ops}
              onSend={sendComment}
              onResolve={() => {}}
              onDelete={() => setDraft(null)}
              onClose={() => { setDraft(null); vpRef.current?.focus({ preventScroll: true }); }}
            />
          </Anchored>
        ) : null}
      </div>

      <div className="ck2-left">
        <Island
          tool={activeTool}
          onTool={setTool}
          readOnly={readOnly}
          shape={shape}
          stamp={stamp}
          onShape={(k) => { setShape(k); setTool(k); }}
          onStamp={(k) => { setStamp(k); setTool('stamp'); }}
          layersOpen={layersOpen}
          onLayers={() => setLayersOpen(!layersOpen)}
          slot={islandSlot}
          extra={addMenuExtra}
          onPlus={onPlus}
          plusActive={plusActive}
          plusLabel={plusLabel}
          plusControls={plusControls}
          onAdd={addAtCenter}
          onUpload={(files) => takeFiles(files, viewCenter())}
          uploadAccept={uploadAccept}
        />
        {leftExtra}
        {layersOpen ? (
          <LayersPanel
            entries={layers ?? []}
            objects={objects}
            selection={selection}
            canEdit={mayChange}
            name={(id) => (id === me.id ? 'You' : sel.person(s, id).short)}
            onPickEntry={(en) => {
              if (en.onSelect) { en.onSelect(); return; }
              setSelection(new Set([en.id]));
              const r = rectOf(en.id);
              if (r) flyNear(r);
            }}
            onPickObj={(o) => {
              if (!o.hidden) setSelection(new Set([o.id]));
              flyNear(objRect(o));
            }}
            onHide={toggleHidden}
            onLock={(o) => toggleLock([o])}
            onClose={() => setLayersOpen(false)}
          />
        ) : null}
      </div>

      {hint ? <ToolHint>{hint}</ToolHint> : null}
      <div className="ck2-dock">
        {dock}
        <ZoomPill zoom={zoom} onFit={() => fit()} onZoomBy={zoomBy} onReset={() => zoomTo(1)} />
      </div>
      {chrome}
      {ctx ? <CtxMenu x={ctx.x} y={ctx.y} items={ctx.items} onClose={() => setCtx(null)} /> : null}
    </div>
  );
}

/* ====================================================================================================
   pieces
   ==================================================================================================== */

/** The others on the board. Each pointer is drawn in the person's colour with their name, at a steady size at any
    zoom, and travels the way a hand does: it goes to something, rests there, goes to something else.
    (There is no server behind this prototype, so the travelling is played: between the things that are on the board.) */
function PeerCursors({ peers, world, rect }: { peers: Peer[]; world: RefObject<HTMLDivElement | null>; rect: (el: Element) => Rect }) {
  const [at, setAt] = useState<Record<string, Point>>({});
  const R = useRef(rect);
  R.current = rect;
  const ids = peers.map((p) => p.id).join(' ');
  useEffect(() => {
    const timers: number[] = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const somewhere = (): Point | null => {
      const els = [...(world.current?.querySelectorAll<HTMLElement>('[data-ck-node], [data-ck-obj], [data-ck-bounds]') ?? [])].filter((el) => el.offsetWidth > 0);
      if (!els.length) return null;
      const r = R.current(els[Math.floor(rnd() * els.length)]);
      return { x: r.x + r.w * (0.2 + rnd() * 0.6), y: r.y + r.h * (0.2 + rnd() * 0.6) };
    };
    peers.forEach((p, i) => {
      const go = () => {
        if (!document.hidden) { const to = somewhere(); if (to) setAt((cur) => ({ ...cur, [p.id]: to })); }
        timers[i] = window.setTimeout(go, 4200 + rnd() * 5200);
      };
      timers[i] = window.setTimeout(go, 900 + i * 700);
    });
    return () => timers.forEach((t) => window.clearTimeout(t));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, world]);
  return (
    <div className="ck2-peers" aria-hidden="true">
      {peers.map((p) => {
        const to = at[p.id];
        return to ? (
          <span key={p.id} className="ck2-peer" style={{ translate: `${to.x}px ${to.y}px`, '--peer': p.color, '--peer-ink': p.ink } as CSSProperties}>
            <svg viewBox="0 0 16 18" width="16" height="18"><path d="M2 1.5l11.4 7.9-5.3 1.1-2.7 5z" /></svg>
            <b>{p.name}</b>
          </span>
        ) : null;
      })}
    </div>
  );
}

/** what is being drawn, before it exists */
function DrawGhost({ d }: { d: Drawing }) {
  if (d.kind === 'arrow' || d.kind === 'line') {
    const x0 = Math.min(d.x0, d.x1) - 4, y0 = Math.min(d.y0, d.y1) - 4;
    const w = Math.abs(d.x1 - d.x0) + 8, h = Math.abs(d.y1 - d.y0) + 8;
    return (
      <svg className="ck2-ghost" style={{ left: x0, top: y0, width: w, height: h }} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <line x1={d.x0 - x0} y1={d.y0 - y0} x2={d.x1 - x0} y2={d.y1 - y0} />
      </svg>
    );
  }
  const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1), w = Math.max(1, Math.abs(d.x1 - d.x0)), h = Math.max(1, Math.abs(d.y1 - d.y0));
  return (
    <svg className={`ck2-ghost${d.kind === 'frame' ? ' is-frame' : ''}`} style={{ left: x, top: y, width: w, height: h }} width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      {d.kind === 'ellipse' ? <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0.5, w / 2 - 1)} ry={Math.max(0.5, h / 2 - 1)} />
        : d.kind === 'triangle' ? <polygon points={`${w / 2},1 ${w - 1},${h - 1} 1,${h - 1}`} />
          : <rect x={1} y={1} width={Math.max(0.5, w - 2)} height={Math.max(0.5, h - 2)} rx={d.kind === 'frame' ? 4 : Math.min(10, w / 4, h / 4)} />}
    </svg>
  );
}

/** Screen-space UI that follows a point of the world (the selection toolbar, a comment thread). It re-places itself
    on every camera write, outside React. */
function Anchored({ stage, rect, place, children }: { stage: AnchorStage; rect: Rect; place: 'above' | 'side'; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const R = useRef(rect);
  R.current = rect;
  /** its own size, measured on render and on resize, never during a pan (a read there would force layout every frame) */
  const dims = useRef({ w: 0, h: 0 });
  const measure = () => { const el = ref.current; if (el) dims.current = { w: el.offsetWidth, h: el.offsetHeight }; };
  const run = useRef(() => {});
  run.current = () => {
    const el = ref.current;
    if (!el) return;
    const c = stage.shown(), { w: vw, h: vh } = stage.size(), r = R.current;
    const { w: ew, h: eh } = dims.current;
    let x: number, y: number, off: boolean;
    if (place === 'above') {
      const cx = (r.x + r.w / 2) * c.z + c.x, top = r.y * c.z + c.y, bottom = (r.y + r.h) * c.z + c.y;
      off = bottom < 0 || top > vh || (r.x + r.w) * c.z + c.x < 0 || r.x * c.z + c.x > vw;
      x = cx - ew / 2;
      y = top - 12 - eh;
      // no room above (the hint and the host's top bar live there): sit under the selection
      if (y < 60) y = bottom + 12;
    } else {
      const px = r.x * c.z + c.x, py = r.y * c.z + c.y;
      off = px < -20 || py < -20 || px > vw + 20 || py > vh + 20;
      x = px + 26;
      y = py - 40;
      if (x + ew > vw - 12) x = px - 14 - ew;
    }
    x = clamp(x, 8, Math.max(8, vw - ew - 8));
    y = clamp(y, 8, Math.max(8, vh - eh - 8));
    el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    el.style.visibility = off ? 'hidden' : '';
  };
  useLayoutEffect(() => { measure(); run.current(); });
  useLayoutEffect(() => {
    const f = () => run.current();
    const un = stage.subscribe(f);
    const ro = new ResizeObserver(() => { measure(); run.current(); });
    if (ref.current) ro.observe(ref.current);
    return () => { un(); ro.disconnect(); };
  }, [stage]);
  return <div ref={ref} className="ck2-anch">{children}</div>;
}

/** right-click menu: open, edit, arrange, copy IDs. Esc and Tab close it and hand focus back. */
function CtxMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [returnTo] = useState(() => document.activeElement as HTMLElement | null);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - el.offsetWidth - 8)),
      top: Math.max(8, Math.min(y, window.innerHeight - el.offsetHeight - 8)),
    });
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [x, y]);

  useEffect(() => {
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close.current(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (returnTo && returnTo !== document.body && returnTo.isConnected) returnTo.focus({ preventScroll: true });
        close.current();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const btns = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
        const i = btns.indexOf(document.activeElement as HTMLElement);
        btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus();
      }
    };
    const shut = () => close.current();
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', shut);
    window.addEventListener('resize', shut);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', shut);
      window.removeEventListener('resize', shut);
    };
  }, [returnTo]);

  return createPortal(
    <div className="menu ck2-ctx" role="menu" ref={ref} style={{ left: pos.left, top: pos.top }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it === 'sep' ? <hr key={i} /> : (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={`menu-i${it.danger ? ' ck2-ctx-danger' : ''}`}
            disabled={it.disabled}
            onClick={() => { close.current(); it.onSelect(); }}
          >
            {typeof it.icon === 'string' ? <Icon name={it.icon} /> : it.icon ?? null}
            <span className="ellipsis">{it.label}</span>
            {it.hint ? <small className={it.hint.length > 3 ? 'mono' : undefined}>{it.hint}</small> : null}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}
