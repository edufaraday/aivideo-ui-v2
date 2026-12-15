/* All projects for the client in focus. v2: no statuses, folders only. Search, sort and layout live in the URL,
   so a link opens exactly this list: /projects?q=hub&sort=name&view=list
   Phones get the same list as cards: search opens from an icon, and the grid is forced.
   Folders group projects: the plain list shows folders, then loose projects; ?folder=<id> opens one in place.
   A search lists matching projects flat, wherever they live. */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type DragEvent as ReactDragEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from 'react';
import { actions, fmtAgoLong, sel, useAppState } from '@/data/store';
import type { Folder, Project, ProjectKind, State, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { openPath } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { AvatarStack, Menu } from '@/ui/parts';
import { ProjectCard } from '@/ui/ProjectCard';
import { copyText, toast } from '@/ui/toast';
import { usePhone } from '@/screens/project/canvas/usePhone';
import './projects.css';

type Sort = 'updated' | 'name';
type View = 'grid' | 'list';
type Params = { q: string; sort: Sort; folder: Folder | undefined };
type Group = { key: 'all'; label?: string; items: Project[] };

const SORTS: { value: Sort; label: string }[] = [
  { value: 'updated', label: 'Recently edited' },
  { value: 'name', label: 'Name' },
];
const VIEWS: readonly View[] = ['grid', 'list'];

const KIND_NAME: Record<ProjectKind, string> = {
  explainer: 'Explainer',
  ugc: 'UGC',
  ad: 'Ad',
  concept: 'Concept',
  music: 'Music video',
  podcast: 'Podcast',
};

/** Per-person convenience: the layout you picked last time, used when a link doesn't say. */
const VIEW_KEY = 'aivideo.projects.view';

function savedView(): View {
  try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
}

function oneOf<T extends string>(v: string | null, list: readonly T[], fallback: T): T {
  return v !== null && (list as readonly string[]).includes(v) ? (v as T) : fallback;
}

function readParams(query: URLSearchParams): Params {
  return {
    q: query.get('q') ?? '',
    sort: oneOf(query.get('sort'), SORTS.map((x) => x.value), 'updated'),
    folder: undefined,
  };
}

/** Same rule as ProjectCard: a project opens where this person left it (src/app/open.ts). */
const hrefFor = (s: State, p: Project): string => openPath(s, p);

/** The newest version this viewer may see (clients only see what was sent for review). */
function shownVersion(s: State, p: Project): Version | undefined {
  const vs = sel.visibleVersions(s, p.id);
  return vs[vs.length - 1];
}

/** Open notes on the version this viewer sees. For the studio that is sel.openNotes (the latest version);
    a client is counted on the version they were sent, never on one they can't open. */
function openNoteCount(s: State, p: Project, shown: Version | undefined): number {
  if (!shown) return 0;
  if (shown.id === sel.latest(s, p.id)?.id) return sel.openNotes(s, p.id).length;
  return sel.notes(s, p.id, shown.id).filter((n) => n.status === 'open' || n.status === 'claude').length;
}

function matchesQuery(p: Project, words: string[]): boolean {
  if (!words.length) return true;
  const hay = `${p.title} ${p.brief} ${p.id} ${KIND_NAME[p.kind] ?? p.kind}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

function sortProjects(list: Project[], sort: Sort): Project[] {
  const out = [...list];
  if (sort === 'name') out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }));
  else out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return out;
}

/** Everything the screen shows, derived from state and the URL. */
function deriveList(s: State, { q, sort, folder }: Params) {
  const all = sel.projects(s);
  const folders = sel.folders(s);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const filtering = words.length > 0;
  const known = new Set(folders.map((x) => x.id));
  const loose = (p: Project) => !p.folderId || !known.has(p.folderId);
  // inside a folder: only its projects. At the top: folders, then loose projects; a search lists everything flat.
  const scoped = folder ? all.filter((p) => p.folderId === folder.id) : filtering ? all : all.filter(loose);
  const shown = sortProjects(scoped.filter((p) => matchesQuery(p, words)), sort);
  const showFolders = !folder && !filtering && folders.length > 0;
  // pinned projects already live in the left menu: no second copy of them here
  const groups: Group[] = [{ key: 'all', label: showFolders && shown.length ? 'Projects' : undefined, items: shown }];
  const inFolder = (id: string) => all.filter((p) => p.folderId === id);
  return { total: all.length, shown, groups, searching: filtering, filtering, folders: showFolders ? folders : [], inFolder };
}

/* ====================================================================================================
   screen
   ==================================================================================================== */

export function Projects() {
  const s = useAppState();
  const { query } = useLocation();
  const studio = s.viewer.role === 'studio';

  const { q, sort } = readParams(query);
  // a folder from another client (or one just deleted) opens the top level instead
  const folder = ((x) => (x && x.workspaceId === s.workspaceId ? x : undefined))(sel.folder(s, query.get('folder')));
  const [renaming, setRenaming] = useState<string | null>(null);
  const phone = usePhone();
  const [fallbackView, setFallbackView] = useState<View>(savedView);
  // a table doesn't fit a phone: the cards are the list there, whatever the link says
  const view = phone ? 'grid' : oneOf(query.get('view'), VIEWS, fallbackView);

  const scroller = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [stuck, setStuck] = useState(false);
  const [text, setText] = useState(q);
  // phones: search starts as an icon and opens across the bar; it stays open while it holds a query
  const [searchOpen, setSearchOpen] = useState(false);
  const searchShown = !phone || searchOpen || !!text;

  // the URL is the source of truth; keep the field in step when it changes from elsewhere (Clear filters, back)
  useEffect(() => { setText((cur) => (cur === q ? cur : q)); }, [q]);

  const data = useMemo(() => deriveList(s, { q, sort, folder }), [s, q, sort, folder]);
  const hasAny = data.total > 0;

  // The toolbar sticks to the top of the scroll area: a hairline once it is stuck, and keyboard focus
  // (rows, cards) scrolls into view below it rather than under it.
  useEffect(() => {
    const sc = scroller.current;
    const b = bar.current;
    if (!sc || !b) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      setStuck(sc.scrollTop > 0 && b.getBoundingClientRect().top - sc.getBoundingClientRect().top <= 1);
    };
    const onScroll = () => { if (!raf) raf = window.requestAnimationFrame(check); };
    const pad = () => { sc.style.scrollPaddingTop = `${b.offsetHeight + 16}px`; };
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(pad);
    ro?.observe(b);
    pad();
    check();
    sc.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      sc.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
      ro?.disconnect();
      sc.style.scrollPaddingTop = '';
    };
  }, [hasAny]);

  // "/" focuses search, unless you're already typing somewhere or a dialog or menu is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.closest('input, textarea, select'))) return;
      if (document.querySelector('[aria-modal="true"], [role="menu"]')) return;
      const el = search.current;
      if (!el) return;
      e.preventDefault();
      setSearchOpen(true);
      el.focus();
      el.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // a link without ?view= opens the layout you picked last time, and the URL then says so (not on a phone: no table there)
  useEffect(() => {
    if (!phone && fallbackView === 'list' && !new URLSearchParams(window.location.search).get('view')) setQuery({ view: 'list' });
    // only on arrival
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setView = (v: View) => {
    setFallbackView(v);
    setQuery({ view: v === 'grid' ? null : v });
    try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage unavailable */ }
  };
  const setSearch = (v: string) => { setText(v); setQuery({ q: v || null }); };
  const clearAll = () => { setText(''); setSearchOpen(false); setQuery({ q: null }); };
  // the field is always in the DOM, so focusing it inside the tap brings up the phone's keyboard
  const openSearch = () => { setSearchOpen(true); search.current?.focus(); };
  const closeSearch = () => { setSearch(''); setSearchOpen(false); search.current?.blur(); };

  const openFolder = (id: string | null) => setQuery({ folder: id }, { push: true });
  /** New folder: named in place, on its tile at the top level, or in the breadcrumb when tiles aren't showing. */
  const newFolder = (projectId?: string) => {
    const id = actions.createFolder('New folder');
    if (projectId) actions.moveToFolder(projectId, id);
    if (projectId && (folder || data.filtering)) openFolder(id);
    else if (folder || data.filtering) { setText(''); setSearchOpen(false); setQuery({ folder: null, q: null }, { push: true }); }
    setRenaming(id);
  };
  const folderUi: FolderUi = { studio, renaming, setRenaming, newFolder, openFolder, current: folder };

  const sortLabel = SORTS.find((x) => x.value === sort)?.label ?? 'Recently edited';

  return (
    <FolderCtx.Provider value={folderUi}>
    <div className="page pj" ref={scroller}>
      <div className="page-in pj-in">
        <header className="pj-head">
          {folder ? (
            <div className="page-head">
              <FolderCrumbs folder={folder} />
            </div>
          ) : (
            <div className="page-head">
              <h1 className="t-title">Projects</h1>
            </div>
          )}
          {studio && hasAny ? (
            <button type="button" className="btn sm pj-newf" onClick={() => newFolder()}>
              <Icon name="folder" />New folder
            </button>
          ) : null}
        </header>

        {hasAny ? (
          <>
            <div className="pj-bar" ref={bar} data-stuck={stuck ? 'true' : undefined} data-search={phone && searchShown ? 'open' : undefined}>
              <p className="pj-count" hidden={phone && searchShown}>
                {data.searching ? `${data.shown.length} ${data.shown.length === 1 ? 'result' : 'results'}` : (() => { const n = folder ? data.inFolder(folder.id).length : data.total; return `${n} ${n === 1 ? 'project' : 'projects'}`; })()}
              </p>

              <div className="pj-tools">
                {phone && !searchShown ? (
                  <button type="button" className="ib pj-search-ib" aria-label="Search projects" onClick={openSearch}>
                    <Icon name="search" />
                  </button>
                ) : null}
                <div className="search pj-search" role="search" aria-hidden={phone && !searchShown ? true : undefined}>
                  <label className="pj-search-l">
                    <Icon name="search" />
                    <input
                      ref={search}
                      type="search"
                      value={text}
                      placeholder="Search projects"
                      aria-label="Search projects"
                      aria-keyshortcuts="/"
                      autoComplete="off"
                      spellCheck={false}
                      enterKeyHint="search"
                      tabIndex={phone && !searchShown ? -1 : undefined}
                      onChange={(e) => setSearch(e.currentTarget.value)}
                      onFocus={() => { if (phone) setSearchOpen(true); }}
                      onBlur={(e) => { if (!e.currentTarget.value) setSearchOpen(false); }}
                      onKeyDown={(e) => {
                        if (e.key !== 'Escape') return;
                        e.preventDefault();
                        if (text) setSearch('');
                        else e.currentTarget.blur();
                      }}
                    />
                  </label>
                  {text ? (
                    <button type="button" className="pj-x" aria-label="Clear search" title="Clear search" onPointerDown={(e) => e.preventDefault()} onClick={() => { setSearch(''); search.current?.focus(); }}>
                      <Icon name="close" size={13} />
                    </button>
                  ) : (
                    <kbd className="pj-kbd" aria-hidden="true">/</kbd>
                  )}
                </div>
                {phone && searchShown ? (
                  <button type="button" className="btn ghost sm pj-cancel" onPointerDown={(e) => e.preventDefault()} onClick={closeSearch}>Cancel</button>
                ) : null}

                {phone && searchShown ? null : <Menu
                  align="end"
                  width={220}
                  items={[
                    { header: 'Sort by' },
                    ...SORTS.map((o) => ({ label: o.label, checked: sort === o.value, onSelect: () => setQuery({ sort: o.value === 'updated' ? null : o.value }) })),
                  ]}
                  trigger={(t) => (
                    <button
                      type="button"
                      className={`btn ghost sm pj-sort${sort === 'updated' || phone ? ' pj-sort-icon' : ''}${sort !== 'updated' ? ' pj-sort-on' : ''}`}
                      {...t}
                      aria-label={`Sort by: ${sortLabel}`}
                      title={`Sort by: ${sortLabel}`}
                    >
                      <Icon name="filter" />
                      {/* the default order needs no words; any other order says what it is */}
                      {sort !== 'updated' && !phone ? <span className="pj-sort-t">{sortLabel}</span> : null}
                    </button>
                  )}
                />}

                <div className="seg pj-seg" role="group" aria-label="Layout" hidden={phone}>
                  <button type="button" aria-pressed={view === 'grid'} aria-label="Grid" title="Grid" onClick={() => setView('grid')}>
                    <Icon name="grid" size={15} />
                  </button>
                  <button type="button" aria-pressed={view === 'list'} aria-label="List" title="List" onClick={() => setView('list')}>
                    <Icon name="list" size={15} />
                  </button>
                </div>
              </div>
            </div>

            <p className="vh" role="status">{data.shown.length === 1 ? '1 project' : `${data.shown.length} projects`}</p>

            <div className="pj-body">
              {data.folders.length ? (
                <section className="sec pj-fsec" aria-labelledby="pj-sec-folders">
                  <div className="sec-h"><h2 className="label" id="pj-sec-folders">Folders</h2></div>
                  <div className="pj-folders">
                    {data.folders.map((x) => <FolderTile key={x.id} folder={x} projects={data.inFolder(x.id)} />)}
                  </div>
                </section>
              ) : null}
              {data.shown.length === 0 && data.folders.length ? null : data.shown.length === 0 && folder && !data.filtering ? (
                <div className="empty pj-empty">
                  <b>Nothing in this folder yet.</b>
                  {studio ? <span>Drag a project onto the folder, or use ⋯ on a project to move it here.</span> : null}
                  <button type="button" className="btn sm" onClick={() => openFolder(null)}>Back to Projects</button>
                </div>
              ) : data.shown.length === 0 ? (
                <div className="empty pj-empty">
                  <b>{data.searching ? `No projects match “${q.trim()}”.` : 'No projects here.'}</b>
                  <button type="button" className="btn sm" onClick={clearAll}>{data.searching ? 'Clear search' : 'Show all projects'}</button>
                </div>
              ) : view === 'list' ? (
                <ProjectTable groups={data.groups} sort={sort} />
              ) : (
                <div className="pj-secs">
                  {/* keyed sections, so the "all" grid stays mounted when a Pinned section appears above it */}
                  {data.groups.map((g) => (
                    <section className="sec" key={g.key} aria-labelledby={g.label ? `pj-sec-${g.key}` : undefined} aria-label={g.label ? undefined : 'Projects'}>
                      {g.label ? (
                        <div className="sec-h">
                          <h2 className="label" id={`pj-sec-${g.key}`}>{g.label}</h2>
                        </div>
                      ) : null}
                      <div className="grid-cards pj-grid">
                        {g.items.map((p) => (
                          <div key={p.id} className="pj-cell" draggable={studio || undefined} onDragStart={studio ? (e) => dragProject(e, p.id) : undefined}>
                            <ProjectCard project={p} showMembers menu={studio ? <CardMenu project={p} /> : undefined} />
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="empty pj-empty">
            <b>Nothing here yet.</b>
            <span>
              {studio
                ? 'Start a project with New. Projects Claude creates over the AIVideo MCP show up here too.'
                : 'When AIVideo Studio shares a draft or a set of directions with you, it shows up here.'}
            </span>
            {studio ? (
              <button type="button" className="btn pri" onClick={() => navigate(routes.doc(actions.createProject({ title: 'Untitled', kind: 'ad', brief: '' })))}>
                <Icon name="plus" />New project
              </button>
            ) : null}
          </div>
        )}
      </div>
    </div>
    </FolderCtx.Provider>
  );
}

/* ====================================================================================================
   folders
   ==================================================================================================== */

type FolderUi = {
  studio: boolean;
  renaming: string | null;
  setRenaming: (id: string | null) => void;
  newFolder: (projectId?: string) => void;
  openFolder: (id: string | null) => void;
  current: Folder | undefined;
};
const FolderCtx = createContext<FolderUi>({ studio: false, renaming: null, setRenaming: () => {}, newFolder: () => {}, openFolder: () => {}, current: undefined });

const DRAG_TYPE = 'application/x-aivideo-project';

function dragProject(e: ReactDragEvent, id: string) {
  // links and posters inside the card start the drag too; the id rides along either way
  e.dataTransfer.setData(DRAG_TYPE, id);
  e.dataTransfer.effectAllowed = 'move';
}

function moveProject(s: State, projectId: string, folderId: string | null) {
  const p = s.projects.find((x) => x.id === projectId);
  if (!p || (p.folderId ?? null) === folderId) return;
  const from = p.folderId ?? null;
  actions.moveToFolder(projectId, folderId);
  const name = folderId ? sel.folder(s, folderId)?.name : undefined;
  toast(name ? `Moved to ${name}` : 'Removed from folder', { action: { label: 'Undo', run: () => actions.moveToFolder(projectId, from) } });
}

/** Drop a dragged project here to move it into `folderId` (null: out of any folder). */
function useDropTarget(folderId: string | null) {
  const s = useAppState();
  const { studio } = useContext(FolderCtx);
  const [over, setOver] = useState(false);
  if (!studio) return { over: false, props: {} };
  const accepts = (e: ReactDragEvent) => e.dataTransfer.types.includes(DRAG_TYPE);
  return {
    over,
    props: {
      onDragOver: (e: ReactDragEvent) => { if (!accepts(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); },
      onDragLeave: (e: ReactDragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
      onDrop: (e: ReactDragEvent) => {
        setOver(false);
        const id = e.dataTransfer.getData(DRAG_TYPE);
        if (!id) return;
        e.preventDefault();
        moveProject(s, id, folderId);
      },
    },
  };
}

function folderHref(id: string): string {
  const u = new URL(window.location.href);
  u.searchParams.set('folder', id);
  return u.pathname + u.search;
}

function FolderTile({ folder: x, projects }: { folder: Folder; projects: Project[] }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const drop = useDropTarget(x.id);
  const posters = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => shownVersion(s, p)?.poster ?? p.poster).filter(Boolean).slice(0, 3);
  const n = projects.length;
  return (
    <div className="pj-ft" data-over={drop.over ? 'true' : undefined} {...drop.props}>
      <span className="pj-ft-stack" aria-hidden="true" data-n={posters.length}>
        {posters.length ? posters.map((src, i) => <img key={i} src={src} alt="" loading="lazy" decoding="async" style={{ zIndex: 3 - i }} />) : <Icon name="folder" />}
      </span>
      <span className="pj-ft-b">
        {ui.renaming === x.id ? (
          <RenameField folder={x} className="pj-ft-input" />
        ) : (
          <Link to={folderHref(x.id)} replace={false} className="pj-ft-name ellipsis">{x.name}</Link>
        )}
        <span className="pj-ft-n">{n === 0 ? 'Empty' : n === 1 ? '1 project' : `${n} projects`}</span>
      </span>
      {ui.studio && ui.renaming !== x.id ? <FolderMenu folder={x} count={n} /> : null}
    </div>
  );
}

function FolderMenu({ folder: x, count, onDeleted }: { folder: Folder; count: number; onDeleted?: () => void }) {
  const ui = useContext(FolderCtx);
  return (
    <Menu
      align="end"
      width={200}
      items={[
        { label: 'Rename', onSelect: () => ui.setRenaming(x.id) },
        { label: 'Delete folder', danger: true, onSelect: () => {
          actions.deleteFolder(x.id);
          onDeleted?.();
          toast(count ? `Deleted “${x.name}”. Its ${count === 1 ? 'project is' : `${count} projects are`} back in Projects.` : `Deleted “${x.name}”`);
        } },
      ]}
      trigger={(t) => (
        <button type="button" className="ib sm pj-ft-more" {...t} aria-label={`More for ${x.name}`} title="More">
          <Icon name="more" />
        </button>
      )}
    />
  );
}

/** Inline rename: Enter or leaving the field saves, Escape keeps the old name. */
function RenameField({ folder: x, className }: { folder: Folder; className?: string }) {
  const { setRenaming } = useContext(FolderCtx);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    if (name !== null && name.trim() && name.trim() !== x.name) actions.renameFolder(x.id, name);
    setRenaming(null);
  };
  return (
    <input
      className={className}
      defaultValue={x.name}
      aria-label="Folder name"
      autoFocus
      spellCheck={false}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => finish(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); finish(e.currentTarget.value); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      }}
    />
  );
}

/** "Projects › Folder", where Projects also takes a dropped project back out of the folder. */
function FolderCrumbs({ folder: x }: { folder: Folder }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const drop = useDropTarget(null);
  const count = s.projects.filter((p) => p.folderId === x.id).length;
  return (
    <div className="pj-crumbs">
      <h1 className="t-title pj-crumbs-h">
        <Link to={((u) => { u.searchParams.delete('folder'); return u.pathname + u.search; })(new URL(window.location.href))} className="pj-crumb-up" data-over={drop.over ? 'true' : undefined} {...drop.props}>Projects</Link>
        <Icon name="chevronRight" className="pj-crumb-sep" />
        {ui.renaming === x.id ? <RenameField folder={x} className="pj-crumb-input" /> : <span className="pj-crumb-cur ellipsis">{x.name}</span>}
      </h1>
      {ui.studio && ui.renaming !== x.id ? <FolderMenu folder={x} count={count} onDeleted={() => ui.openFolder(null)} /> : null}
    </div>
  );
}

/** Delete from a ⋯ menu: gone at once, with Undo in the toast. */
function removeProject(p: Project) {
  const d = actions.deleteProject(p.id);
  if (d) toast(`Deleted ${p.title}`, { action: { label: 'Undo', run: () => actions.restoreProject(d) }, ms: 6000 });
}

/** Folder moves for a project, shared by the card's ⋯ and the list row's ⋯. */
function folderItems(s: State, p: Project, ui: FolderUi) {
  const others = sel.folders(s).filter((x) => x.id !== p.folderId);
  return [
    ...(others.length ? [{ header: p.folderId ? 'Move to another folder' : 'Move to folder' }] : []),
    ...others.map((x) => ({ label: x.name, icon: 'folder', onSelect: () => moveProject(s, p.id, x.id) })),
    { label: 'New folder…', icon: 'plus', onSelect: () => ui.newFolder(p.id) },
    ...(p.folderId ? ['sep' as const, { label: 'Remove from folder', onSelect: () => moveProject(s, p.id, null) }] : []),
  ];
}

function CardMenu({ project: p }: { project: Project }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const href = hrefFor(s, p);
  return (
    <Menu
      align="end"
      width={240}
      items={[
        ...folderItems(s, p, ui),
        'sep',
        { label: 'Copy link', icon: 'link', onSelect: () => void copyText(siteRoot() + href, 'Link copied') },
        'sep',
        { label: 'Delete project', icon: 'trash', danger: true, onSelect: () => removeProject(p) },
      ]}
      trigger={(t) => (
        <button type="button" className="ib sm pj-card-more" {...t} aria-label={`More for ${p.title}`} title="More">
          <Icon name="more" />
        </button>
      )}
    />
  );
}

/* ====================================================================================================
   list view
   ==================================================================================================== */

function ProjectTable({ groups, sort }: { groups: Group[]; sort: Sort }) {
  return (
    <div className="pj-list">
      <table className="pj-table">
        <caption className="vh">Projects</caption>
        <thead>
          <tr>
            <th scope="col" className="label pj-c-proj" aria-sort={sort === 'name' ? 'ascending' : undefined}>Project</th>
            <th scope="col" className="label pj-c-ver">Version</th>
            <th scope="col" className="label pj-c-notes">Open notes</th>
            <th scope="col" className="label pj-c-people">People</th>
            <th scope="col" className="label pj-c-upd" aria-sort={sort === 'updated' ? 'descending' : undefined}>Edited</th>
            <th scope="col" className="pj-c-act"><span className="vh">Actions</span></th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            {g.label ? (
              <tr className="pj-group">
                <th scope="rowgroup" colSpan={6} className="label">{g.label}</th>
              </tr>
            ) : null}
            {g.items.map((p) => <ProjectRow key={p.id} project={p} />)}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function ProjectRow({ project: p }: { project: Project }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const href = hrefFor(s, p);
  const shown = shownVersion(s, p);
  const poster = shown?.poster ?? p.poster;
  const open = openNoteCount(s, p, shown);
  const pinned = sel.isPinned(s, p.id);
  const people = p.members.filter((m) => m !== 'claude');
  const ui = useContext(FolderCtx);

  const onClick = (e: ReactMouseEvent<HTMLTableRowElement>) => {
    const t = e.target as HTMLElement;
    // clicks from inside a portalled menu bubble here through React; only real clicks on the row count
    if (!e.currentTarget.contains(t) || t.closest('a, button')) return;
    if (window.getSelection()?.toString()) return;
    if (e.metaKey || e.ctrlKey) { window.open(href, '_blank', 'noopener'); return; }
    navigate(href);
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLTableRowElement>) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter') { e.preventDefault(); navigate(href); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const rows = [...(e.currentTarget.closest('table')?.querySelectorAll<HTMLElement>('tr.pj-row') ?? [])];
      rows[rows.indexOf(e.currentTarget) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
    }
  };

  const togglePin = (e: ReactMouseEvent<HTMLButtonElement>) => {
    const btn = e.currentTarget;
    const keyboard = e.detail === 0;
    actions.togglePin(p.id);
    // Unpinning from the Pinned group removes that row; keep keyboard focus on the same project below.
    if (keyboard) {
      window.requestAnimationFrame(() => {
        if (btn.isConnected) return;
        document.querySelector<HTMLElement>(`.pj-row[data-id="${CSS.escape(p.id)}"] .pj-pin`)?.focus();
      });
    }
  };

  return (
    <tr className="pj-row" data-id={p.id} tabIndex={0} onClick={onClick} onKeyDown={onKeyDown} draggable={studio || undefined} onDragStart={studio ? (e) => dragProject(e, p.id) : undefined}>
      <td className="pj-c-proj">
        <div className="pj-proj">
          <span className="pj-thumb" aria-hidden="true">
            {poster ? <img src={poster} alt="" loading="lazy" decoding="async" /> : <Icon name="film" size={14} />}
          </span>
          <span className="pj-name">
            <Link to={href} className="pj-title ellipsis" tabIndex={-1}>{p.title}</Link>
            <span className="pj-kind ellipsis">{KIND_NAME[p.kind] ?? p.kind} · {p.aspect}</span>
          </span>
        </div>
      </td>
      <td className="pj-c-ver">
        {shown ? <span className="mono pj-v">v{shown.n}</span> : <span className="faint" aria-label="No versions yet">—</span>}
      </td>
      <td className="pj-c-notes">
        {open ? (
          <span className="count yellow" aria-label={`${open} open ${open === 1 ? 'note' : 'notes'}`}>{open}</span>
        ) : (
          <span className="faint" aria-label="No open notes">—</span>
        )}
      </td>
      <td className="pj-c-people">
        {people.length ? <AvatarStack ids={people} max={4} size="xs" /> : <span className="faint" aria-label="No people yet">—</span>}
      </td>
      <td className="pj-c-upd">
        <time dateTime={p.updatedAt} title={new Date(p.updatedAt).toLocaleString()}>{fmtAgoLong(p.updatedAt)}</time>
      </td>
      <td className="pj-c-act">
        <div className="pj-acts">
          <button
            type="button"
            className="ib sm pj-pin"
            aria-pressed={pinned}
            aria-label={pinned ? `Unpin ${p.title}` : `Pin ${p.title} to the menu`}
            title={pinned ? 'Unpin' : 'Pin to the menu'}
            onClick={togglePin}
          >
            <Icon name="pin" />
          </button>
          <Menu
            align="end"
            width={250}
            items={[
              { label: 'Copy link', icon: 'link', onSelect: () => void copyText(siteRoot() + href, 'Link copied') },
              { label: 'Copy project ID', icon: 'copy', hint: p.id, onSelect: () => void copyText(p.id, 'Project ID copied') },
              ...(studio
                ? [
                    'sep' as const,
                    ...folderItems(s, p, ui),
                    ...(p.shareId ? ['sep' as const, { label: 'See the review link', icon: 'external', onSelect: () => navigate(routes.share(p.shareId!)) }] : []),
                    'sep' as const,
                    { label: 'Delete project', icon: 'trash', danger: true, onSelect: () => removeProject(p) },
                  ]
                : []),
            ]}
            trigger={(t) => (
              <button type="button" className="ib sm pj-more" {...t} aria-label={`More for ${p.title}`} title="More">
                <Icon name="more" />
              </button>
            )}
          />
        </div>
      </td>
    </tr>
  );
}
