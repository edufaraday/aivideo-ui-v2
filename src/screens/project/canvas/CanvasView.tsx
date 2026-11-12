/* Canvas: the studio's working space for a project, on the shared CanvasKit (the same canvas, island, menus and
   controls as a Library). The project brings its own content: the title block, its Directions (the concepts the
   client chooses from in Present) or, for projects without directions, a Storyboard of its versions and the Library
   References it uses. Everything people draw and drop on top (shapes, frames, text, sticky notes, images, comments,
   stamps) is the kit's board. Clients can open it read-only (they comment and stamp); they normally get Present.
   On phones a free board is awkward, so the same content becomes a vertical list of cards (CanvasList). */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { actions, fmtAgo, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Direction, LibraryItem, Project, State, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { AvaGlyph } from '@/ui/NavIcon';
import { Avatar, AvatarStack } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import {
  CanvasStage, isObjKey, KIND_NAME, objLabel, useCkSelected,
  type BoardObject, type CanvasStageHandle, type LayerEntry, type MenuEntry, type Rect,
} from '@/canvaskit';
import { AssetsDrawer, mediaPanelId, type AssetRef } from '../AssetsDrawer';
import { flowSeed } from '@/flow/flow';
import { CanvasList } from './CanvasList';
import { BOARD_Y, onBoardLaid, openBoard } from './boardPort';
import { BOARD_KEY, boardObjects, legacyObjects, loadDoc, savePos, type Doc } from './canvasDoc';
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
      if (st.viewer.role !== 'guest') items.push({ label: `Ask AVA about ${d.code}`, icon: <AvaGlyph size={18} />, hint: '⌘J', onSelect: () => actions.avaToggle(true) });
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
    }
    return items;
  }, [s, project.id, openRef]);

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
  const empty = !dirs.length && !layout.story && !layout.refs && !objCount && !awaiting;

  return (
    <div className={`cv${found ? ' has-q' : ''}`}>
      {dimCss ? <style>{dimCss}</style> : null}
      <AssetsDrawer project={project} open={assetsOpen} onToggle={togglePanel} floating />
      <section className="cv-stage" aria-label={`Canvas for ${project.title}`}>
        <CanvasStage
          handle={stage}
          storageKey={BOARD_KEY(project.id)}
          label={`${project.title}, canvas`}
          readOnly={!studio}
          seedObjects={seed}
          initialSelection={initialDir ? [`dir:${initialDir}`] : undefined}
          initialFocus={initialFocus}
          onSelectionChange={onSelectionChange}
          onObjectsChange={onObjectsChange}
          onMoveNodes={onMoveNodes}
          onActivate={onActivate}
          contextMenu={contextMenu}
          onDropAsset={onDropAsset}
          onKeyDown={onKeyDown}
          layers={layers}
          onPlus={studio ? togglePanel : undefined}
          plusActive={assetsOpen}
          plusLabel={assetsOpen ? 'Close the media panel' : 'Media panel'}
          plusControls={mediaPanelId(project.id)}
          zoomLift={trayOn ? 80 : 0}
          chrome={(
            <div className="cv-actions">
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
