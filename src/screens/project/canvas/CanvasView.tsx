/* Canvas: the studio's working space for a project, on the shared CanvasKit (the same canvas, island, menus and
   controls as a Library). The project brings its own content: the title block, its Directions (the concepts the
   client chooses from in Present) or, for projects without directions, a Storyboard of its versions and the Library
   References it uses. Everything people draw and drop on top (shapes, frames, text, sticky notes, images, comments,
   stamps) is the kit's board. Clients can open it read-only (they comment and stamp); they normally get Present.
   On phones a free board is awkward, so the same content becomes a vertical list of cards (CanvasList).

   The board is also where pictures and clips are made (the Playground is gone). The island's pink + opens the media
   panel, whose prompt box makes takes; a take asked for while the board is open lands on the board (landing.ts) as
   well as in the panel. A selected picture has two verbs of its own, first in the selection toolbar: Reference
   (it goes into the prompt box, to make more like it) and To timeline (it goes to the Editor, in reading order
   when several are selected, or the pictures inside the selected frames). Someone who was asked to do something
   here sees that line under the brief, with its day, and can tick it. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { actions, docText, fmtAgo, fmtDue, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Direction, DocBlock, LibraryItem, Project, State, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { openChat } from '@/shell/side';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar, AvatarStack } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import {
  CanvasStage, isObjKey, KIND_NAME, objLabel, roughRect, uid, union, useCkSelected,
  type BoardObject, type CanvasStageHandle, type ImageObj, type LayerEntry, type MenuEntry, type Rect,
} from '@/canvaskit';
import { AssetsDrawer, mediaPanelId, useProjectAssets, type AssetRef, type DrawerAsset } from '../AssetsDrawer';
import { laneItem, uploadAsset } from '../media/assets';
import { useLocal } from '../media/local';
import { place } from '../media/place';
import type { PromptRef } from '../media/shared';
import { shortName } from '../playground/model';
import type { TimelineAdd } from '@/shell/events';
import { flowSeed } from '@/flow/flow';
import { keepInLibrary } from '@/screens/library/Keep';
import { CanvasList } from './CanvasList';
import { BOARD_Y, onBoardLaid, openBoard } from './boardPort';
import { BOARD_KEY, boardObjects, legacyObjects, loadDoc, savePos, type Doc } from './canvasDoc';
import { CAPTION, findRow, lastRowOf, readingOrder, release, reserve, setLastRow, takeSize, useSpots } from './landing';
import { usePhone } from './usePhone';
import './canvas.css';

/* ====================================================================================================
   model
   ==================================================================================================== */

type Box = { x: number; y: number; w: number; h: number };

/* Directions sit below the title block; d.frame is relative to the board origin BOARD_Y (boardPort.ts).
   The title block is capped (2-line title, 3-line brief) so it always ends above that line. */
const ASSETS_KEY = 'aivideo.canvas.assets';
const AR: Record<string, number> = { '9:16': 9 / 16, '16:9': 16 / 9, '1:1': 1, '4:5': 4 / 5 };
/** every thumbnail on the board is a square frame: the media sits whole inside it, whatever its shape */
const TILE = 220;
const REF_TILE = 168;
const TILE_PAD = 12;

/** A direction frame keeps its stored size; the 2×2 grid of images takes the height, the words take what's left. */
/** The frame a scene number names ("Scene 2"), while it still has room: by its title, else by its place in
    reading order. Pictures already in it (or anything else laid over its body) mean it is taken. */
function sceneFrameOf(objs: BoardObject[], n: number): Rect | null {
  if (!n) return null;
  const frames = objs.filter((o): o is Extract<BoardObject, { kind: 'frame' }> => o.kind === 'frame' && !o.hidden);
  const re = new RegExp(`\\bscene\\s*${n}\\b`, 'i');
  const f = frames.find((x) => re.test(x.title)) ?? [...frames].sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x))[n - 1];
  if (!f) return null;
  const body = { x: f.x + 12, y: f.y + SCENE_TOP, w: f.w - 24, h: f.h - SCENE_TOP - 12 };
  const busy = objs.some((o) => o.kind === 'image' && !o.hidden && o.x < body.x + body.w && o.x + o.w > body.x && o.y < body.y + body.h && o.y > body.y - 8);
  return busy ? null : body;
}
/** room at the top of a scene's frame for its line */
const SCENE_TOP = 50;
/** a row of takes inside a frame's body: as tall as it allows, side by side, shrunk together when they are many */
function rowInFrame(sizes: { w: number; h: number }[], body: Rect): Rect[] {
  const gap = 10;
  const ratios = sizes.map((x) => x.h / x.w);
  const availH = Math.max(40, body.h - CAPTION);
  const availW = Math.max(40, body.w - gap * (sizes.length - 1));
  const h = Math.min(availH, availW / ratios.reduce((a, r) => a + 1 / r, 0));
  let at = body.x;
  return ratios.map((r) => {
    const w = Math.round(h / r);
    const rect = { x: Math.round(at), y: Math.round(body.y), w, h: Math.round(h) };
    at += w + gap;
    return rect;
  });
}

function frameLayout(w: number, h: number, ar: number) {
  const pad = 20, head = 36, gap = 16, colGap = 24, cell = 10;
  const innerW = w - pad * 2;
  const innerH = Math.max(120, h - pad * 2 - head - gap);
  let cellH = (innerH - cell) / 2;
  let cellW = cellH * ar;
  let gridW = cellW * 2 + cell;
  const maxW = innerW * 0.64;
  if (gridW > maxW) { gridW = maxW; cellW = (gridW - cell) / 2; cellH = cellW / ar; }
  return { gridW: Math.round(gridW), gridH: Math.round(cellH * 2 + cell), textW: Math.round(innerW - gridW - colGap) };
}

function storySize(n: number) {
  return { w: 40 + n * TILE + (n - 1) * 16, h: 20 + 36 + 16 + TILE + 8 + 40 + 20 };
}
function refsSize(n: number) {
  const cols = Math.min(4, Math.max(1, n));
  const rows = Math.ceil(n / cols);
  return { cols, w: 40 + cols * REF_TILE + (cols - 1) * 16, h: 20 + 36 + 16 + rows * (REF_TILE + 50) + (rows - 1) * 16 + 20 };
}

/* ====================================================================================================
   view
   ==================================================================================================== */

export function CanvasView({ project }: { project: Project }) {
  const phone = usePhone();
  // a fresh board per project: camera, selection and the stored board all belong to one project
  return phone ? <CanvasList key={project.id} project={project} /> : <Canvas key={project.id} project={project} />;
}

function Canvas({ project }: { project: Project }) {
  const s = useAppState();
  const { query } = useLocation();
  const studio = s.viewer.role === 'studio';
  const dirs = useMemo(() => sel.directions(s, project.id), [s, project.id]);
  const versions = useMemo(() => sel.visibleVersions(s, project.id), [s, project.id]);
  const refs = useMemo(
    // v2: the Library is hidden for now, so the board has no References frame
    () => (dirs.length || true ? [] : sel.library(s, undefined, project.workspaceId).filter((i) => i.usedIn.includes(project.id))),
    [s, project.id, project.workspaceId, dirs.length],
  );
  const ar = AR[project.aspect] ?? 0.8;
  const stage = useRef<CanvasStageHandle>(null);
  // code outside React (the Flow, when it brings this project in) can reach this board's stage
  useEffect(() => openBoard(project.id, () => stage.current), [project.id]);
  // The Flow is bringing this project in and AVA is about to lay a storyboard here: the empty board's ways in
  // would arrive only to be replaced, so they wait. They show again as soon as the board is empty and nobody is
  // about to fill it (the storyboard was laid and then deleted, or it never came).
  const [awaiting, setAwaiting] = useState(() => !!flowSeed(project.id, 'canvas'));
  useEffect(() => {
    if (!awaiting) return;
    const off = onBoardLaid(project.id, () => setAwaiting(false));
    // the Flow lays the board in the same breath as it settles; if it ended any other way, nothing is coming
    const t = window.setInterval(() => { if (!flowSeed(project.id, 'canvas')) setAwaiting(false); }, 400);
    return () => { off(); window.clearInterval(t); };
  }, [awaiting, project.id]);

  /* ---------- state ---------- */
  const [pos, setPos] = useState<Doc['pos']>(() => loadDoc(project.id).pos);
  useEffect(() => { savePos(project.id, pos); }, [pos, project.id]);
  const [initialDir] = useState(() => {
    const d = query.get('d');
    return d && dirs.some((x) => x.id === d) ? d : null;
  });
  const [selDir, setSelDir] = useState<string | null>(initialDir);
  const [objs, setObjs] = useState<BoardObject[]>(() => boardObjects(project.id));
  const objCount = objs.length;
  const [assetsOpen, setAssetsOpen] = useState<boolean>(() => {
    try { return localStorage.getItem(ASSETS_KEY) === '1'; } catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(ASSETS_KEY, assetsOpen ? '1' : '0'); } catch { /* ignore */ }
  }, [assetsOpen]);

  // one selected direction is reflected in the URL (?d=), so "Copy link" and Present open the same thing
  useEffect(() => {
    const cur = new URLSearchParams(window.location.search).get('d');
    if (selDir !== cur) setQuery({ d: selDir });
  }, [selDir]);

  /* ---------- auto layout for projects without directions ---------- */
  const layout = useMemo(() => {
    const out: { story?: Box; refs?: Box & { cols: number } } = {};
    if (dirs.length) return out;
    let nextX = 0;
    if (versions.length) {
      const sz = storySize(versions.length);
      const p = pos['sys:story'];
      out.story = { x: p?.x ?? 0, y: p?.y ?? BOARD_Y, ...sz };
      nextX = sz.w + 80;
    }
    if (refs.length) {
      const sz = refsSize(refs.length);
      const p = pos['sys:refs'];
      out.refs = { x: p?.x ?? nextX, y: p?.y ?? BOARD_Y, ...sz };
    }
    return out;
  }, [dirs.length, versions.length, refs.length, pos]);

  // latest values for callbacks the kit keeps
  const live = useRef({ dirs, layout });
  live.current = { dirs, layout };

  /* ---------- the open media panel floats over the left of the board: Fit and fly-to keep clear of it ---------- */
  const stageEl = useRef<HTMLElement>(null);
  const [panelEdge, setPanelEdge] = useState(0);
  useLayoutEffect(() => {
    if (!assetsOpen) { setPanelEdge(0); return; }
    const measure = () => {
      const panel = document.querySelector<HTMLElement>('.ad.is-float')?.getBoundingClientRect();
      const box = stageEl.current?.getBoundingClientRect();
      setPanelEdge(panel && box ? Math.round(panel.right - box.left) : 0);
    };
    measure();
    // its edge can be dragged
    window.addEventListener('pointerup', measure);
    return () => window.removeEventListener('pointerup', measure);
  }, [assetsOpen]);
  const insets = useMemo(() => (panelEdge ? { l: panelEdge + 24 } : undefined), [panelEdge]);

  /* ---------- takes land on the board (landing.ts) ---------- */
  const spots = useSpots(project.id);
  /** the takes that were there when the board opened: only what is asked for from now on gets a place */
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!studio) return;
    const gens = s.generations.filter((g) => g.projectId === project.id && !g.upload && g.kind !== 'audio');
    if (!known.current) known.current = new Set(gens.map((g) => g.id));
    const st = stage.current;
    const box = stageEl.current?.getBoundingClientRect();
    if (!st || !box) return;
    // a new take gets its place: a row in the part of the board that is on screen, clear of what is there
    const fresh = gens.filter((g) => g.status === 'generating' && !known.current!.has(g.id));
    if (fresh.length) {
      fresh.forEach((g) => known.current!.add(g.id));
      const panel = document.querySelector<HTMLElement>('.ad.is-float')?.getBoundingClientRect();
      const left = Math.max(box.left + 96, panel ? panel.right + 24 : 0);
      const a = st.screenToWorld(left, box.top + 72);
      const b = st.screenToWorld(Math.max(left + 200, box.right - 32), box.bottom - 76);
      const title = document.querySelector<HTMLElement>('.cv-title');
      const { dirs: ds, layout: lay } = live.current;
      const taken: Rect[] = [
        ...st.getObjects().filter((o) => !o.hidden).map((o) => { const r = roughRect(o); return o.kind === 'image' ? { ...r, h: r.h + CAPTION } : r; }),
        ...ds.map((d) => ({ x: d.frame.x, y: d.frame.y + BOARD_Y, w: d.frame.w, h: d.frame.h })),
        ...(lay.story ? [lay.story] : []), ...(lay.refs ? [lay.refs] : []),
        ...(title ? [{ x: title.offsetLeft, y: title.offsetTop, w: title.offsetWidth, h: title.offsetHeight }] : []),
        ...spots.map((x) => ({ ...x, h: x.h + CAPTION })),
      ];
      // newest first in the store: the row reads in the order they were asked for
      const row = [...fresh].reverse();
      const free = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
      // beside what they follow: under the selected pictures (the take they are a variation of), else under the
      // row before this one while that is still in sight, else in the middle of what is on screen
      const chosen = union(st.getSelection().filter(isObjKey).map((k) => { const o = st.getObjects().find((x) => x.id === k); return o?.kind === 'image' ? { ...roughRect(o), h: roughRect(o).h + CAPTION } : null; }));
      const last = lastRowOf(project.id);
      const near = (r: Rect) => r.x < free.x + free.w * 1.5 && r.x + r.w > free.x - free.w * 0.5 && r.y < free.y + free.h * 1.5 && r.y + r.h > free.y - free.h * 0.5;
      // asked for a scene by its number ("draft images for Scene 2"): they go into that scene's frame, sized to sit in it
      const scene = chosen ? null : sceneFrameOf(st.getObjects(), Number(/\bscene\s*(\d+)\b/i.exec(row[0]?.prompt ?? '')?.[1] ?? 0));
      const rects = scene ? rowInFrame(row.map(takeSize), scene) : findRow(row.map(takeSize), free, taken, { beside: chosen, under: last && near(last) ? last : null });
      reserve(project.id, row.map((g, i) => ({ id: g.id, ...rects[i] })));
      const all = union(rects);
      if (all) {
        const whole = { ...all, h: all.h + CAPTION };
        // a variation joins its picture's line; only a row of its own is one the next row goes under
        if (!scene && (!chosen || whole.y !== Math.round(chosen.y))) setLastRow(project.id, whole);
        st.reveal(whole);
      }
      return;
    }
    // a take that is ready becomes a picture on the board, where its tile was
    const done: string[] = [];
    const land: BoardObject[] = [];
    spots.forEach((sp) => {
      const g = gens.find((x) => x.id === sp.id);
      if (g && g.status === 'generating') return;
      done.push(sp.id);
      const src = g ? g.poster ?? (g.kind === 'image' ? g.src : '') : '';
      if (g && src) land.push({ id: uid(), kind: 'image', x: sp.x, y: sp.y, w: sp.w, src, name: shortName(g.prompt), ratio: sp.h / sp.w, by: g.by, at: new Date().toISOString() });
    });
    if (land.length) st.place(land);
    if (done.length) release(project.id, done);
  }, [s.generations, spots, studio, project.id]);

  /* ---------- ?g=: "Open in the Canvas" from the media panel. The take is found on the board, or put there ---------- */
  const wanted = query.get('g');
  useEffect(() => {
    if (!wanted || !studio) return;
    const t = window.setTimeout(() => {
      const st = stage.current;
      const g = getState().generations.find((x) => x.id === wanted && x.projectId === project.id);
      setQuery({ g: null });
      if (!st || !g || g.status !== 'ready') return;
      const src = g.poster ?? (g.kind === 'image' ? g.src : '');
      if (!src) return;
      const on = st.getObjects().find((o) => o.kind === 'image' && o.src === src && !o.hidden);
      if (on) {
        st.select([on.id]);
        const r = st.rectOf(on.id);
        if (r) st.reveal(r);
      } else {
        const sz = takeSize(g);
        st.addImage({ src, name: shortName(g.prompt), w: sz.w, ratio: sz.h / sz.w });
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [wanted, studio, project.id]);

  /* ---------- a picture's own verbs: into the prompt as a reference, or onto the timeline ---------- */
  const stored = useProjectAssets(project);
  const local = useLocal(project.id);
  const assetOf = useCallback((o: ImageObj): DrawerAsset | undefined => {
    const all = [...local.uploads.map(uploadAsset), ...stored];
    return all.find((a) => a.kind !== 'audio' && (a.poster === o.src || a.src === o.src));
  }, [stored, local.uploads]);
  /** the pictures a selection means: the selected ones, and the ones inside selected frames, in reading order */
  const picturesIn = useCallback((picked: BoardObject[]): ImageObj[] => {
    const all = stage.current?.getObjects() ?? [];
    const frames = picked.filter((o) => o.kind === 'frame').map(roughRect);
    const inside = (o: BoardObject) => {
      const r = roughRect(o);
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
      return frames.some((f) => cx >= f.x && cx <= f.x + f.w && cy >= f.y && cy <= f.y + f.h);
    };
    const pics = all.filter((o): o is ImageObj => o.kind === 'image' && !o.hidden && (picked.some((x) => x.id === o.id) || inside(o)));
    return readingOrder(pics.map((o) => ({ ...roughRect(o), o }))).map((x) => x.o);
  }, []);
  const [refsReq, setRefsReq] = useState<{ n: number; refs: PromptRef[] } | null>(null);
  const asReference = useCallback((pics: ImageObj[]) => {
    if (!pics.length) return;
    setAssetsOpen(true);
    setRefsReq({ n: Date.now(), refs: pics.map((o) => ({ id: assetOf(o)?.id ?? o.id, name: o.name || 'Picture', thumb: o.src })) });
  }, [assetOf]);
  const toTimeline = useCallback((pics: ImageObj[]) => {
    if (!pics.length) return;
    const items: TimelineAdd[] = pics.map((o) => {
      const a = assetOf(o);
      // a clip's still on the board stands for the clip
      return a ? laneItem(a) : { lane: 'video', label: o.name || 'Picture', src: o.src, poster: o.src, duration: 5 };
    });
    place(items, { projectId: project.id, onCanvas: true, tl: null }, items.length === 1 ? undefined : `${items.length} pictures`);
  }, [assetOf, project.id]);
  const selActions = useCallback((picked: BoardObject[]) => {
    if (!studio || !picked.some((o) => o.kind === 'image' || o.kind === 'frame')) return null;
    const pics = picturesIn(picked);
    if (!pics.length) return null;
    const many = pics.length > 1;
    return (
      <>
        <button type="button" className="ck2-tbb is-wide" title={many ? `Use these ${pics.length} as references in the prompt` : 'Use as a reference in the prompt'} onClick={() => asReference(pics)}>
          <Icon name="sparkle" /><span>Reference</span>
        </button>
        <button type="button" className="ck2-tbb is-wide" title={many ? `Add these ${pics.length} to the timeline, in this order` : 'Add to the timeline in the Editor'} onClick={() => toTimeline(pics)}>
          <Icon name="film" /><span>To timeline</span>
        </button>
      </>
    );
  }, [studio, picturesIn, asReference, toTimeline]);

  /* ---------- what the kit asks of this host ---------- */
  const onSelectionChange = useCallback((keys: string[]) => {
    const ds = keys.filter((k) => k.startsWith('dir:'));
    setSelDir(keys.length === 1 && ds.length === 1 ? ds[0].slice(4) : null);
  }, []);

  const onMoveNodes = useCallback((keys: string[], dx: number, dy: number) => {
    const { dirs: ds, layout: lay } = live.current;
    keys.forEach((k) => {
      if (!k.startsWith('dir:')) return;
      const d = ds.find((x) => x.id === k.slice(4));
      if (d) actions.moveDirection(d.id, d.frame.x + dx, d.frame.y + dy);
    });
    if (keys.includes('sys:story') || keys.includes('sys:refs')) {
      setPos((prev) => {
        const next = { ...prev };
        if (keys.includes('sys:story') && lay.story) next['sys:story'] = { x: lay.story.x + dx, y: lay.story.y + dy };
        if (keys.includes('sys:refs') && lay.refs) next['sys:refs'] = { x: lay.refs.x + dx, y: lay.refs.y + dy };
        return next;
      });
    }
  }, []);

  const onActivate = useCallback((key: string) => {
    if (key.startsWith('dir:')) navigate(routes.present(project.id, key.slice(4)));
    else if (key === 'sys:story') navigate(routes.project(project.id));
    else if (key === 'sys:refs') navigate(routes.library());
  }, [project.id]);

  const openRef = useCallback((open: string) => {
    const i = open.indexOf(':');
    const kind = open.slice(0, i), id = open.slice(i + 1);
    if (kind === 'ver') navigate(routes.project(project.id, { v: Number(id) }));
    else if (kind === 'lib') navigate(routes.libraryItem(id));
  }, [project.id]);

  const contextMenu = useCallback((key: string | null, target: HTMLElement): MenuEntry[] => {
    const st = s;
    const items: MenuEntry[] = [];
    if (key?.startsWith('dir:')) {
      const d = st.directions.find((x) => x.id === key.slice(4));
      if (!d) return items;
      items.push({ label: `Present ${d.code}`, icon: 'present', hint: '↵', onSelect: () => navigate(routes.present(project.id, d.id)) });
      // AVA reads the selected direction from the URL (?d=), so the question starts in the right place
      if (st.viewer.role !== 'guest') items.push({ label: `Ask AVA about ${d.code}`, icon: <AvaGlyph size={18} />, hint: '⌘J', onSelect: () => openChat() });
      items.push('sep');
      items.push({ label: 'Copy link', icon: 'link', onSelect: () => void copyText(`${siteRoot()}${routes.present(project.id, d.id)}`, 'Link copied') });
      items.push({ label: 'Copy direction ID', icon: 'copy', hint: d.id, onSelect: () => void copyText(d.id, 'Direction ID copied') });
    } else if (key === 'sys:story') {
      const open = target.closest<HTMLElement>('[data-open]')?.dataset.open;
      if (open?.startsWith('ver:')) items.push({ label: `Open v${open.slice(4)}`, icon: 'film', onSelect: () => openRef(open) });
      items.push({ label: 'Open in the Editor', icon: 'film', onSelect: () => navigate(routes.project(project.id)) });
      items.push('sep', { label: 'Copy project ID', icon: 'copy', hint: project.id, onSelect: () => void copyText(project.id, 'Project ID copied') });
    } else if (key === 'sys:refs') {
      const open = target.closest<HTMLElement>('[data-open]')?.dataset.open;
      if (open?.startsWith('lib:')) {
        const id = open.slice(4);
        items.push({ label: 'Open in the Library', icon: 'library', onSelect: () => openRef(open) });
        items.push('sep', { label: 'Copy item ID', icon: 'copy', hint: id, onSelect: () => void copyText(id, 'Library ID copied') });
      } else {
        items.push({ label: 'Open the Library', icon: 'library', onSelect: () => navigate(routes.library()) });
      }
    } else if (key === null) {
      items.push({ label: 'Copy link to this canvas', icon: 'link', onSelect: () => void copyText(`${siteRoot()}${routes.canvas(project.id)}`, 'Link copied') });
    } else if (isObjKey(key) && st.viewer.role === 'studio') {
      // a picture, or a frame with pictures in it (the whole selection when it is part of one)
      const all = stage.current?.getObjects() ?? [];
      const chosen = stage.current?.getSelection() ?? [];
      const picked = all.filter((o) => (chosen.includes(key) ? chosen.includes(o.id) : o.id === key));
      const pics = picked.some((o) => o.kind === 'image' || o.kind === 'frame') ? picturesIn(picked) : [];
      if (pics.length) {
        items.push({ label: pics.length > 1 ? `Use ${pics.length} as references` : 'Use as a reference', icon: 'sparkle', onSelect: () => asReference(pics) });
        items.push({ label: pics.length > 1 ? `Add ${pics.length} to the timeline` : 'Add to the timeline', icon: 'film', onSelect: () => toTimeline(pics) });
        // one picture that worked can be kept: from then on it answers to its name after an @
        if (pics.length === 1) {
          const o = pics[0];
          const a = assetOf(o);
          const g = a?.kept ? st.generations.find((x) => x.id === a.id) : undefined;
          items.push({ label: 'Keep in the Library', icon: 'library', onSelect: () => keepInLibrary({ src: o.src, name: o.name || a?.name || 'Untitled', projectId: project.id, prompt: g?.prompt, video: a?.kind === 'video' ? a.src : undefined, generationId: g?.id }) });
        }
      }
    }
    return items;
  }, [s, project.id, openRef, picturesIn, asReference, toTimeline, assetOf]);

  const onDropAsset = useCallback((raw: string, at: { x: number; y: number }) => {
    let a: AssetRef;
    try { a = JSON.parse(raw) as AssetRef; } catch { return; }
    if (a.kind === 'audio') { toast('Sound can’t go on the canvas. Add it to the timeline in the Editor.'); return; }
    // a clip shows its still; an image shows itself (an <img> can't draw a video file)
    const src = a.kind === 'video' ? a.poster : a.src || a.poster;
    if (!src) { toast('This clip has no still to show on the canvas yet'); return; }
    // the image learns its own proportions when it loads
    stage.current?.addImage({ src, name: a.name, w: a.kind === 'video' ? 220 : 280 }, at);
  }, []);

  // A toggles the media panel, as before
  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (!studio || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'a' || e.key === 'A') { setAssetsOpen((o) => !o); return true; }
    return false;
  }, [studio]);

  const seed = useCallback((): BoardObject[] => legacyObjects(project.id), [project.id]);
  const onObjectsChange = useCallback((o: BoardObject[]) => setObjs(o), []);
  const initialFocus = useCallback((): Rect | null => {
    const d = initialDir ? live.current.dirs.find((x) => x.id === initialDir) : undefined;
    return d ? { x: d.frame.x, y: d.frame.y + BOARD_Y, w: d.frame.w, h: d.frame.h } : null;
  }, [initialDir]);

  const layers: LayerEntry[] = useMemo(() => [
    ...dirs.map((d): LayerEntry => ({ id: `dir:${d.id}`, label: `${d.code} · ${d.title}`, icon: 'present', group: 'Directions' })),
    ...(layout.story ? [{ id: 'sys:story', label: 'Storyboard', icon: 'film', group: 'Project' }] : []),
    ...(layout.refs ? [{ id: 'sys:refs', label: 'References', icon: 'library', group: 'Project' }] : []),
  ], [dirs, layout.story, layout.refs]);

  const togglePanel = useCallback(() => setAssetsOpen((o) => !o), []);
  /** open the media panel with the cursor in its prompt box */
  const startPrompt = useCallback(() => {
    setAssetsOpen(true);
    window.setTimeout(() => {
      const ta = document.querySelector<HTMLTextAreaElement>('.ad.is-float textarea');
      if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }, 120);
  }, []);

  /* ---------- search (/): what doesn't match fades, the list flies the camera to what does ---------- */
  const [q, setQ] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const [pulse, setPulse] = useState<{ r: Rect; n: number } | null>(null);
  const index = useMemo((): Found[] => {
    const name = (id: string) => sel.person(s, id).short;
    const out: Found[] = [];
    dirs.forEach((d) => out.push({
      key: `dir:${d.id}`, label: `${d.code} · ${d.title}`, kind: 'Direction', icon: 'present',
      text: [d.rationale, ...d.comments.map((c) => c.body)].join(' '),
      extra: [d.code, d.title, d.status, ...d.comments.map((c) => name(c.authorId))].join(' '),
    }));
    if (layout.story) out.push({
      key: 'sys:story', label: 'Storyboard', kind: `${versions.length} ${versions.length === 1 ? 'version' : 'versions'}`, icon: 'film',
      text: versions.map((v) => `v${v.n}`).join(' '),
      extra: ['storyboard', 'versions', ...versions.map((v) => (v.by === 'claude' ? 'Claude' : name(v.by)))].join(' '),
    });
    objs.forEach((o) => {
      if (o.hidden) return;
      const label = objLabel(o, name);
      const kind = KIND_NAME[o.kind];
      const text = o.kind === 'text' || o.kind === 'sticky' ? o.text
        : o.kind === 'comment' ? o.thread.map((m) => m.text).join(' ')
        : o.kind === 'frame' ? o.title : o.kind === 'image' ? o.name : '';
      const extra = [kind, label, o.kind === 'comment' ? o.thread.map((m) => name(m.by)).join(' ') : ''].join(' ');
      const icon = o.kind === 'frame' ? 'frame' : o.kind === 'image' ? 'image' : o.kind === 'text' ? 'text'
        : o.kind === 'sticky' ? 'note' : o.kind === 'comment' ? 'pin' : o.kind === 'stamp' ? 'star' : 'draw';
      out.push({ key: o.id, label, kind: o.kind === 'comment' && o.resolved ? 'Comment · resolved' : kind, icon, text, extra });
    });
    return out;
  }, [s, dirs, versions, layout.story, objs]);

  const terms = useMemo(() => q.trim().toLowerCase().split(/\s+/).filter(Boolean), [q]);
  const found = useMemo(() => {
    if (!terms.length) return null;
    const hit = index.filter((f) => {
      const hay = `${f.label} ${f.text} ${f.extra}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    // names first, then the words inside things
    const inLabel = (f: Found) => terms.every((t) => f.label.toLowerCase().includes(t));
    return [...hit.filter(inLabel), ...hit.filter((f) => !inLabel(f))];
  }, [index, terms]);

  const goTo = useCallback((f: Found) => {
    const st = stage.current;
    if (!st) return;
    const r = st.rectOf(f.key);
    st.select([f.key]);
    if (r) {
      st.flyTo(r, { pad: 120, maxZoom: 1 });
      setPulse({ r, n: Date.now() });
    }
  }, []);
  useEffect(() => {
    if (!pulse) return;
    const t = window.setTimeout(() => setPulse(null), 1700);
    return () => window.clearTimeout(t);
  }, [pulse]);

  // / focuses the search from anywhere on the canvas; Esc (outside a field) clears a search that's still fading the board
  const qRef = useRef(q);
  qRef.current = q;
  useEffect(() => {
    const overlay = () => !!document.querySelector('.menu[role="menu"], .ck2-pop, .dialog, .sheet, [aria-modal="true"]');
    const k = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable=""]');
      if (typing || e.metaKey || e.ctrlKey || e.altKey || overlay()) return;
      if (e.key === '/') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === 'Escape' && qRef.current && !t?.closest?.('.ava-dock, .ctray, .sb, .sb-overlay')) {
        setQ('');
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const dimCss = found
    ? `.cv.has-q :is([data-ck-obj], [data-ck-node], .cv-title) { opacity: .2; }`
      + (found.length ? `.cv.has-q :is(${found.map((f) => (isObjKey(f.key) ? `[data-ck-obj="${CSS.escape(f.key)}"]` : `[data-ck-node="${CSS.escape(f.key)}"]`)).join(', ')}) { opacity: 1; }` : '')
    : '';

  /* ---------- chrome ---------- */
  const presentDir = selDir ? dirs.find((d) => d.id === selDir) : undefined;
  const trayOn = false;
  const empty = !dirs.length && !layout.story && !layout.refs && !objCount && !awaiting && !spots.length;
  // what this person was asked to do here: the line from the Doc, under the brief
  const me = s.viewer.personId;
  const ask = studio ? sel.tasks(s, project.id).find((b) => !b.done && b.assigneeId === me && b.target?.view !== 'editor') : undefined;

  return (
    <div className={`cv${found ? ' has-q' : ''}`}>
      {dimCss ? <style>{dimCss}</style> : null}
      <AssetsDrawer project={project} open={assetsOpen} onToggle={togglePanel} floating refsRequest={refsReq} />
      <section ref={stageEl} className="cv-stage" aria-label={`Canvas for ${project.title}`}>
        <CanvasStage
          handle={stage}
          storageKey={BOARD_KEY(project.id)}
          label={`${project.title}, canvas`}
          readOnly={!studio}
          insets={insets}
          seedObjects={seed}
          initialSelection={initialDir ? [`dir:${initialDir}`] : undefined}
          initialFocus={initialFocus}
          onSelectionChange={onSelectionChange}
          onObjectsChange={onObjectsChange}
          onMoveNodes={onMoveNodes}
          onActivate={onActivate}
          contextMenu={contextMenu}
          selActions={selActions}
          onDropAsset={onDropAsset}
          onKeyDown={onKeyDown}
          layers={layers}
          onPlus={studio ? togglePanel : undefined}
          plusActive={assetsOpen}
          plusLabel={assetsOpen ? 'Close the media panel' : 'Media panel'}
          plusControls={mediaPanelId(project.id)}
          zoomLift={trayOn ? 80 : 0}
          chrome={(
            /* One row across the top, clear of the open media panel: the task on the left, search and Present on
               the right. When the row is short the search field gives way first (down to its icon; it opens again
               on focus), so what the person was asked to do stays readable. */
            <div className="cv-bar" style={{ left: panelEdge ? panelEdge + 12 : 16 }}>
              {ask ? <Ask project={project} ask={ask} /> : null}
              <CanvasSearch q={q} onQ={setQ} inputRef={searchRef} found={found} terms={terms} onGo={goTo} />
              <button
                type="button"
                className="btn sm"
                onClick={() => navigate(routes.present(project.id, presentDir?.id))}
                title={dirs.length ? 'Show directions one at a time, the way reviewers see them' : 'Present'}
              >
                <Icon name="present" />{presentDir ? `Present ${presentDir.code}` : 'Present'}
              </button>
            </div>
          )}
        >
          <TitleBlock project={project} count={dirs.length} />
          {spots.map((sp) => {
            const g = s.generations.find((x) => x.id === sp.id);
            return (
              <div key={sp.id} className="cv-take" data-ck-bounds="" role="img" aria-label={`Generating: ${g ? shortName(g.prompt) : 'a take'}`} style={{ left: sp.x, top: sp.y, width: sp.w }}>
                <span className="cv-take-m" style={{ height: sp.h }}><Icon name={g?.kind === 'image' ? 'image' : 'film'} /><i aria-hidden="true" /></span>
                <span className="cv-take-c">{g ? shortName(g.prompt) : ''}</span>
              </div>
            );
          })}
          {dirs.map((d) => <DirectionFrame key={d.id} d={d} s={s} ar={ar} x={d.frame.x} y={d.frame.y + BOARD_Y} />)}
          {layout.story ? <StoryFrame project={project} s={s} versions={versions} box={layout.story} onOpen={openRef} /> : null}
          {layout.refs ? <RefsFrame items={refs} box={layout.refs} onOpen={openRef} /> : null}
          {pulse ? (
            <div
              key={pulse.n} className="cv-pulse" aria-hidden="true"
              style={{ left: pulse.r.x - 10, top: pulse.r.y - 10, width: pulse.r.w + 20, height: pulse.r.h + 20 }}
            />
          ) : null}
          {empty ? (
            <div className={`cv-empty${studio ? '' : ' is-ro'}`} style={{ left: 0, top: BOARD_Y }} data-ck-bounds="">
              <EmptyArt />
              <div className="cv-empty-h">
                <span className="cv-empty-k mono">{studio ? 'Empty board' : 'Board'}</span>
                <b>{studio ? 'Start this board' : 'Nothing here yet'}</b>
                <span>{studio
                  ? 'Pick a way in. Everything stays movable, and you can drag media straight from the panel.'
                  : 'The studio hasn’t added anything yet. You can still leave a comment or a stamp.'}</span>
              </div>
              {studio ? (
                <div className="cv-starts">
                  <StartCard tone="ava" icon="sparkle" title="Generate an image" line="Describe it and AVA makes it" onClick={startPrompt} />
                  <StartCard icon="assets" title="Bring in media" line="Drag clips and pictures onto the board" onClick={() => setAssetsOpen(true)} />
                  <StartCard icon="frame" title="Frame out a scene" line="Draw frames to group your ideas" onClick={() => stage.current?.setTool('frame')} />
                  <StartCard tone="note" icon="note" title="Jot a note" line="Sticky notes for thoughts and feedback" onClick={() => stage.current?.setTool('sticky')} />
                </div>
              ) : null}
            </div>
          ) : null}
        </CanvasStage>
      </section>
    </div>
  );
}

/* ====================================================================================================
   search: the Library canvas's field (Search … /), with a short list of what it found
   ==================================================================================================== */

type Found = { key: string; label: string; kind: string; icon: string; text: string; extra: string };

/** the first term in bold wherever it appears */
function marked(str: string, terms: string[]): ReactNode {
  const t = terms.find((x) => str.toLowerCase().includes(x));
  if (!t) return str;
  const i = str.toLowerCase().indexOf(t);
  return <>{str.slice(0, i)}<mark>{str.slice(i, i + t.length)}</mark>{str.slice(i + t.length)}</>;
}

/** a few words around the first match inside a thing's text */
function snippet(text: string, terms: string[]): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const low = flat.toLowerCase();
  const i = terms.map((t) => low.indexOf(t)).filter((n) => n >= 0).sort((a, b) => a - b)[0];
  if (i === undefined) return '';
  const a = Math.max(0, i - 28);
  return `${a ? '…' : ''}${flat.slice(a, a + 90).trim()}${a + 90 < flat.length ? '…' : ''}`;
}

const SHOW = 8;

function CanvasSearch({ q, onQ, inputRef, found, terms, onGo }: {
  q: string; onQ: (v: string) => void; inputRef: RefObject<HTMLInputElement | null>;
  found: Found[] | null; terms: string[]; onGo: (f: Found) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => { setActive(0); }, [q]);
  const shown = found ? found.slice(0, SHOW) : [];
  const open = focused && !!found;
  const listId = 'cv-search-list';
  return (
    <div className={`cv-search-w${open ? ' is-open' : ''}`}>
      <label className="cv-search">
        <Icon name="search" />
        <input
          ref={inputRef}
          type="search"
          value={q}
          onChange={(e) => onQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              if (q) onQ('');
              else { e.currentTarget.blur(); document.querySelector<HTMLElement>('.cv .ck2-vp')?.focus({ preventScroll: true }); }
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              if (!shown.length) return;
              e.preventDefault();
              setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
            } else if (e.key === 'Enter') {
              const f = shown[active];
              if (!f) return;
              e.preventDefault();
              onGo(f);
            }
          }}
          placeholder="Search canvas"
          aria-label="Search this canvas"
          enterKeyHint="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `cv-sr-${active}` : undefined}
        />
        {q ? (
          <button
            type="button" className="cv-search-x" aria-label="Clear search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => { onQ(''); inputRef.current?.focus(); }}
          ><Icon name="close" size={14} /></button>
        ) : (
          <kbd aria-hidden="true">/</kbd>
        )}
      </label>
      {open ? (
        <div className="cv-results" onMouseDown={(e) => e.preventDefault()}>
          {shown.length ? (
            <>
              <p className="cv-results-h">
                <span>{found!.length} {found!.length === 1 ? 'match' : 'matches'}</span>
                <span className="cv-results-k"><kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>↵</kbd> to go</span>
              </p>
              <ul id={listId} role="listbox" aria-label="Matches on this canvas">
                {shown.map((f, i) => {
                  const sn = snippet(f.text, terms);
                  return (
                    <li
                      key={f.key} id={`cv-sr-${i}`} role="option" aria-selected={i === active}
                      className={`cv-result${i === active ? ' is-on' : ''}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => onGo(f)}
                    >
                      <span className="cv-result-ic"><Icon name={f.icon} /></span>
                      <span className="cv-result-b">
                        <span className="cv-result-t ellipsis">{marked(f.label, terms)}</span>
                        <span className="cv-result-s ellipsis">{sn && sn !== f.label ? marked(sn, terms) : f.kind}</span>
                      </span>
                      <span className="cv-result-k">{f.kind}</span>
                    </li>
                  );
                })}
              </ul>
              {found!.length > SHOW ? <p className="cv-results-more">{found!.length - SHOW} more fade in on the board. Add a word to narrow it.</p> : null}
            </>
          ) : (
            <p className="cv-results-none" id={listId}>Nothing on this canvas matches “{q.trim()}”. Search reads names, text, notes and comments.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

/* ====================================================================================================
   world nodes (the project's own content)
   ==================================================================================================== */

/** one way into an empty board: an icon, a short title, one quiet line */
function StartCard({ icon, title, line, tone, onClick }: { icon: string; title: string; line: string; tone?: 'ava' | 'note'; onClick: () => void }) {
  return (
    <button type="button" className={`cv-start${tone ? ` ${tone}` : ''}`} onClick={onClick}>
      <span className="cv-start-ic"><Icon name={icon} /></span>
      <span className="cv-start-t">{title}</span>
      <span className="cv-start-l">{line}</span>
      <svg className="cv-start-go" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 11 11 5M6 5h5v5" /></svg>
    </button>
  );
}

/** the empty board's quiet scenery: a frame, a card, a sticky, a connector and AVA's cursor, drawn in flat hairline */
function EmptyArt() {
  return (
    <div className="cv-empty-art" aria-hidden="true">
      <svg className="cv-art-l" viewBox="0 0 420 300" fill="none">
        <rect x="150" y="20" width="230" height="140" rx="12" className="cv-art-face" />
        <rect x="150" y="20" width="230" height="140" rx="12" className="cv-art-line" />
        <path d="M150 44h230" className="cv-art-line" />
        <circle cx="164" cy="32" r="2.5" className="cv-art-fill" />
        <rect x="172" y="29" width="54" height="6" rx="3" className="cv-art-fill" />
        <path d="M168 136l40-34 30 22 40-40 52 52" className="cv-art-mark" />
        <circle cx="330" cy="70" r="9" className="cv-art-mark" />
        <path d="M118 176C150 176 160 120 196 104" className="cv-art-link" />
        <circle cx="118" cy="176" r="3.5" className="cv-art-dot" />
        <circle cx="196" cy="104" r="3.5" className="cv-art-dot" />
        <rect x="18" y="150" width="120" height="120" rx="10" className="cv-art-face" />
        <rect x="18" y="150" width="120" height="120" rx="10" className="cv-art-line" strokeDasharray="4 5" />
        <rect x="30" y="162" width="96" height="66" rx="6" className="cv-art-well" />
        <rect x="30" y="238" width="62" height="5" rx="2.5" className="cv-art-fill" />
        <rect x="30" y="250" width="40" height="5" rx="2.5" className="cv-art-fill" />
        <g transform="rotate(-6 300 222)">
          <rect x="250" y="176" width="104" height="96" rx="6" className="cv-art-face" />
          <rect x="250" y="176" width="104" height="96" rx="6" className="cv-art-sticky" />
          <path d="M264 202h66M264 216h52M264 230h60" className="cv-art-ink" />
        </g>
        <g transform="translate(-22 -14)">
          <path d="M214 196l0 30 8-8 6 14 6-2.6-6-13.6 11.4-.4z" className="cv-art-ptr" />
          <rect x="236" y="226" width="34" height="16" rx="8" className="cv-art-tag" />
          <text x="253" y="237.5" textAnchor="middle" className="cv-art-tagt">AVA</text>
        </g>
      </svg>
    </div>
  );
}

/* no client or workspace name here: v2 never shows who the work is for, only the work */
function TitleBlock({ project, count }: { project: Project; count: number }) {
  return (
    <header className="cv-title" data-ck-bounds="">
      {count ? <p className="cv-title-k">{count} directions</p> : null}
      <h2>{project.title}</h2>
      {project.brief ? <p>{project.brief}</p> : null}
    </header>
  );
}

/** What this person was asked to do here: one line from the Doc, with its day. It stays readable at any zoom
    (it is not on the board), and it is the only thing here that is about them. Tick it and it is off their list. */
function Ask({ project, ask }: { project: Project; ask: DocBlock }) {
  const due = fmtDue(ask.due);
  return (
    <div className="cv-ask">
      <button type="button" className="cv-ask-ck" aria-label="Mark as done" title="Mark as done" onClick={() => { actions.toggleTask(project.id, ask.id, true); toast('Done. It’s off your list.', { action: { label: 'Undo', run: () => actions.toggleTask(project.id, ask.id, false) } }); }} />
      <Link to={routes.doc(project.id, ask.id)} className="cv-ask-t" title="Open it in the Doc">{docText(ask.html)}</Link>
      {due ? <span className={`cv-ask-d${due.late ? ' late' : ''}`}>{due.label}</span> : null}
    </div>
  );
}

function DirectionFrame({ d, s, ar, x, y }: { d: Direction; s: State; ar: number; x: number; y: number }) {
  const key = `dir:${d.id}`;
  const selected = useCkSelected(key);
  const L = frameLayout(d.frame.w, d.frame.h, ar);
  const last = d.comments[d.comments.length - 1];
  const lastBy = last ? sel.person(s, last.authorId) : undefined;
  const likers = d.likes.map((id) => sel.person(s, id).short).join(', ');
  return (
    <article
      className={`cv-node cv-frame cv-dir${d.status === 'passed' ? ' passed' : ''}`}
      data-ck-node={key}
      data-id={d.id}
      data-selected={selected ? 'true' : undefined}
      tabIndex={0}
      aria-label={`${d.code} ${d.title}${d.status === 'chosen' ? ', chosen' : d.status === 'passed' ? ', passed' : ''}. Press Enter to present.`}
      style={{ left: x, top: y, width: d.frame.w, height: d.frame.h }}
    >
      <header className="cv-frame-h" data-ck-handle="">
        <span className="cv-code mono">{d.code}</span>
        <h3 className="cv-frame-t ellipsis">{d.title}</h3>
        {d.status === 'chosen' ? <span className="cv-st on"><Icon name="check" />Chosen</span> : d.status === 'passed' ? <span className="cv-st">Passed</span> : null}
        <span className="spacer" />
        {d.likes.length ? <span className="cv-likes" title={`Liked by ${likers}`}><AvatarStack ids={d.likes} size="xs" /></span> : null}
      </header>
      <div className="cv-dir-b" style={{ gridTemplateColumns: `minmax(0, 1fr) ${L.gridW}px` }}>
        <div className="cv-dir-txt">
          <p className="cv-rat">{d.rationale}</p>
          {last && lastBy ? (
            <figure className="cv-quote">
              <Avatar person={lastBy} size="xs" />
              <blockquote>{last.body}</blockquote>
              <figcaption>{lastBy.short} · {fmtAgo(last.createdAt)}{d.comments.length > 1 ? ` · ${d.comments.length} comments` : ''}</figcaption>
            </figure>
          ) : null}
        </div>
        <div className="cv-imgs" data-n={Math.min(4, d.images.length)} style={{ width: L.gridW, height: L.gridH }}>
          {d.images.slice(0, 4).map((src, i) => (
            <div key={i} className="cv-img"><img src={src} alt={`${d.code} ${d.title}, image ${i + 1}`} draggable={false} decoding="async" loading="lazy" /></div>
          ))}
        </div>
      </div>
    </article>
  );
}

function StoryFrame({ project, s, versions, box, onOpen }: { project: Project; s: State; versions: Version[]; box: Box; onOpen: (open: string) => void }) {
  const selected = useCkSelected('sys:story');
  const ratio = AR[project.aspect];
  return (
    <section
      className="cv-node cv-frame"
      data-ck-node="sys:story"
      data-selected={selected ? 'true' : undefined}
      tabIndex={0}
      aria-label={`Storyboard, ${versions.length} ${versions.length === 1 ? 'version' : 'versions'}`}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    >
      <header className="cv-frame-h" data-ck-handle="">
        <h3 className="label">Storyboard</h3>
        <span className="cv-n">{versions.length} {versions.length === 1 ? 'version' : 'versions'}</span>
      </header>
      <ol className="cv-story">
        {versions.map((v) => {
          const by = v.by === 'claude' ? 'Claude' : sel.person(s, v.by).short;
          const state = project.approvedVersionId === v.id ? 'Approved' : project.reviewVersionId === v.id ? 'In review' : '';
          return (
            <li
              key={v.id} data-id={v.id} data-open={`ver:${v.n}`} style={{ width: TILE }}
              onDoubleClick={(e) => { e.stopPropagation(); onOpen(`ver:${v.n}`); }}
            >
              <SquareFrame src={v.poster} alt={`v${v.n} of ${project.title}`} size={TILE} ratio={ratio} />
              <p className="cv-cap">
                <Link to={routes.project(project.id, { v: v.n })} className="mono">v{v.n}</Link>
                <span className="mute">{by} · {fmtAgo(v.createdAt)}{state ? ` · ${state}` : ''}</span>
              </p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function RefsFrame({ items, box, onOpen }: { items: LibraryItem[]; box: Box & { cols: number }; onOpen: (open: string) => void }) {
  const selected = useCkSelected('sys:refs');
  return (
    <section
      className="cv-node cv-frame"
      data-ck-node="sys:refs"
      data-selected={selected ? 'true' : undefined}
      tabIndex={0}
      aria-label={`References, ${items.length} from the Library`}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    >
      <header className="cv-frame-h" data-ck-handle="">
        <h3 className="label">References</h3>
        <span className="cv-n">{items.length} from the Library</span>
      </header>
      <ul className="cv-refs" style={{ gridTemplateColumns: `repeat(${box.cols}, ${REF_TILE}px)` }}>
        {items.map((i) => (
          <li key={i.id} data-id={i.id} data-open={`lib:${i.id}`} onDoubleClick={(e) => { e.stopPropagation(); onOpen(`lib:${i.id}`); }}>
            <SquareFrame src={i.images[0]} alt={i.name} size={REF_TILE} icon={KIND_LABEL[i.kind].icon} />
            <p className="cv-cap">
              <Link to={routes.libraryItem(i.id)}>{i.name}</Link>
              <span className="mute">{KIND_LABEL[i.kind].one}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A square tile on a matte: the media sits whole and centred inside it, with its own small radius, whatever its
    proportions (9:16, 16:9, a product shot). `ratio` (width / height) is the first guess, e.g. the project's aspect;
    the picture's own proportions win once it loads, so a poster that doesn't match the project is never cropped. */
function SquareFrame({ src, alt, size, ratio, icon }: { src?: string; alt: string; size: number; ratio?: number; icon?: string }) {
  const [measured, setMeasured] = useState<number | undefined>(undefined);
  const r = measured ?? ratio;
  const inner = size - TILE_PAD * 2;
  const w = r ? (r >= 1 ? inner : Math.round(inner * r)) : inner;
  const h = r ? (r >= 1 ? Math.round(inner / r) : inner) : inner;
  return (
    <div className="cv-sq" style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src} alt={alt} draggable={false} decoding="async" loading="lazy"
          className={r ? undefined : 'is-unsized'}
          style={{ width: w, height: h }}
          onLoad={(e) => {
            const i = e.currentTarget;
            if (!i.naturalWidth || !i.naturalHeight) return;
            const m = i.naturalWidth / i.naturalHeight;
            if (!r || Math.abs(m - r) > 0.01) setMeasured(m);
          }}
        />
      ) : (
        <span className="cv-sq-ic"><Icon name={icon ?? 'image'} /></span>
      )}
    </div>
  );
}
