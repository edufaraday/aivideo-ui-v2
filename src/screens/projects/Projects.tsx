/* All projects for the client in focus. v2: no statuses, folders only. Search, sort and layout live in the URL,
   so a link opens exactly this list: /projects?q=hub&sort=name&view=list
   Phones get the same list as cards: search opens from an icon, and the grid is forced.
   Folders group projects: the plain list shows folders, then loose projects; ?folder=<id> opens one in place.
   A folder is drawn as a folder (the object the Library uses, src/ui/folder.css): what is inside stands in it.
   A folder is the team's or private (only the person who made it sees it and what is in it), and it keeps the
   context for every project in it (src/screens/project/Context.tsx).
   Pinned projects come first, under a plain heading; pins are each person's own, also in a folder the team shares.
   A search or a filter (a team member, open notes) lists matching projects flat, wherever they live.
   The page is laid out as Storage is (the same top row, title type, crumb and sections: library/front.css), and
   sections are Storage's own lists (State.spaceSections) under a key of Projects. */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as ReactDragEvent, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { actions, fmtAgoLong, getState, sel, useAppState } from '@/data/store';
import type { Folder, Project, ProjectKind, SpaceSection, State, Version } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation, siteRoot } from '@/app/router';
import { openPath, startProject } from '@/app/open';
import { Icon } from '@/ui/Icon';
import { Avatar, AvatarStack, Dialog, Menu } from '@/ui/parts';
import { ProjectCard } from '@/ui/ProjectCard';
import { copyText, toast } from '@/ui/toast';
import { usePhone } from '@/screens/project/canvas/usePhone';
import { compOf } from '@/screens/project/video/comp';
import { ShareDialog } from '@/screens/share/ShareDialog';
import { FolderContextHost, contextCount, mindCount, openFolderContext } from '@/screens/project/Context';
import { InlineTitle } from '@/screens/library/bits';
import '@/ui/folder.css';
import '@/screens/library/front.css';
import './projects.css';

type Sort = 'updated' | 'name';
type View = 'grid' | 'list';
type Access = 'private' | 'team';
type Params = { q: string; sort: Sort; folder: Folder | undefined; /** only this person's projects */ by: string | null; /** only projects with open notes */ notes: boolean; /** under each person's name */ grouped: boolean };
type Group = { key: string; label?: string; person?: string; items: Project[] };

/** where this place keeps its sections: Storage's lists, under a key of Projects (the top, or one folder) */
const sectionsKey = (s: State, folder?: Folder): string => `${s.workspaceId}:projects${folder ? `:${folder.id}` : ''}`;

const SORTS: { value: Sort; label: string }[] = [
  { value: 'updated', label: 'Most recent' },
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
/** and who the last folder you made was for */
const ACCESS_KEY = 'aivideo.projects.folderAccess';
function savedAccess(): Access {
  try { return localStorage.getItem(ACCESS_KEY) === 'private' ? 'private' : 'team'; } catch { return 'team'; }
}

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
    by: query.get('by'),
    notes: query.get('show') === 'notes',
    grouped: query.get('group') === 'member',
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
function deriveList(s: State, { q, sort, folder, by, notes, grouped }: Params) {
  const all = sel.projects(s);
  const folders = sel.folders(s);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const known = new Set(folders.map((x) => x.id));
  const loose = (p: Project) => !p.folderId || !known.has(p.folderId);
  // what this page is about: one folder's projects, or all of them
  const here = folder ? all.filter((p) => p.folderId === folder.id) : all;
  // whose they are, the person with the most first
  const tally = new Map<string, number>();
  here.forEach((p) => { const o = sel.owner(s, p); tally.set(o, (tally.get(o) ?? 0) + 1); });
  const owners = [...tally].map(([id, n]) => ({ id, n })).sort((a, b) => b.n - a.n || sel.person(s, a.id).name.localeCompare(sel.person(s, b.id).name));
  const who = by && tally.has(by) ? by : null;
  const hasNotes = (p: Project) => openNoteCount(s, p, shownVersion(s, p)) > 0;
  const withNotes = here.filter(hasNotes).length;
  const filtering = searching || !!who || notes;
  // pinned: first, in a row of their own, and not a second time on the page. One person's pins, nobody else's.
  const mine = new Set(sel.pins(s));
  const pinned = filtering ? [] : sortProjects(here.filter((p) => mine.has(p.id)), sort);
  const up = new Set(pinned.map((p) => p.id));
  // inside a folder: only its projects. At the top: folders, then loose projects; a search or a filter lists everything flat.
  const scoped = folder || filtering ? here : all.filter(loose);
  const shown = sortProjects(scoped.filter((p) => !up.has(p.id) && matchesQuery(p, words) && (!who || sel.owner(s, p) === who) && (!notes || hasNotes(p))), sort);
  const showFolders = !folder && !filtering && folders.length > 0;
  const me = s.viewer.personId;
  const groups: Group[] = grouped && shown.length
    ? owners.filter((o) => shown.some((p) => sel.owner(s, p) === o.id)).sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : 0))
        .map((o) => ({ key: o.id, person: o.id, label: o.id === me ? 'Yours' : sel.person(s, o.id).name, items: shown.filter((p) => sel.owner(s, p) === o.id) }))
    : [{ key: 'all', label: (showFolders || pinned.length) && shown.length ? 'Projects' : undefined, items: shown }];
  const inFolder = (id: string) => all.filter((p) => p.folderId === id);
  return { total: all.length, here: here.length, shown, groups, pinned, searching, filtering, folders: showFolders ? folders : [], inFolder, owners, who, withNotes };
}

/* ====================================================================================================
   screen
   ==================================================================================================== */

export function Projects() {
  const s = useAppState();
  const { query } = useLocation();
  const studio = s.viewer.role === 'studio';

  const { q, sort, by, notes, grouped } = readParams(query);
  // a folder from another client (or one just deleted, or someone else's private one) opens the top level instead
  const folder = ((x) => (x && x.workspaceId === s.workspaceId ? x : undefined))(sel.folder(s, query.get('folder')));
  const [renaming, setRenaming] = useState<string | null>(null);
  /** a new folder being named: from the page's own button, or for a project that is going into it */
  const [naming, setNaming] = useState<{ projectId?: string } | null>(null);
  const [sharing, setSharing] = useState<string | null>(null);
  const phone = usePhone();
  const [fallbackView, setFallbackView] = useState<View>(savedView);
  // a table doesn't fit a phone: the cards are the list there, whatever the link says
  const view = phone ? 'grid' : oneOf(query.get('view'), VIEWS, fallbackView);

  const search = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(q);
  /** the section being named */
  const [secRenaming, setSecRenaming] = useState<string | null>(null);

  // the URL is the source of truth; keep the field in step when it changes from elsewhere (Clear filters, back)
  useEffect(() => { setText((cur) => (cur === q ? cur : q)); }, [q]);

  const data = useMemo(() => deriveList(s, { q, sort, folder, by, notes, grouped }), [s, q, sort, folder, by, notes, grouped]);
  const hasAny = data.total > 0;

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
  const clearAll = () => { setText(''); setQuery({ q: null, by: null, show: null }); };

  const openFolder = (id: string | null) => setQuery({ folder: id }, { push: true });
  /** New folder: its name and who sees it, asked once, where New folder was pressed */
  const newFolder = (projectId?: string) => setNaming({ projectId });
  const makeFolder = (name: string, access: Access) => {
    const id = actions.createFolder(name, access);
    try { localStorage.setItem(ACCESS_KEY, access); } catch { /* storage unavailable */ }
    const projectId = naming?.projectId;
    setNaming(null);
    if (projectId) { actions.moveToFolder(projectId, id); openFolder(id); return; }
    // show it where folders are: the top of Projects
    if (folder || data.filtering) { setText(''); setQuery({ folder: null, q: null, by: null, show: null }, { push: true }); }
  };
  const duplicate = (p: Project) => {
    const comps = Object.fromEntries(sel.timelines(s, p.id).map((t) => [t.id, compOf(s, p, t)]));
    const id = actions.duplicateProject(p.id, comps);
    if (id) toast(`Made “${p.title} copy”, with the page and the timelines`, { action: { label: 'Open', run: () => navigate(routes.project(id)) } });
  };
  /* --- sections: Storage's own lists, under a key of this place. They show in the plain list; a search, a filter
     or groups by person list everything flat --- */
  const secKey = sectionsKey(s, folder);
  const sections = useMemo(() => s.spaceSections?.[secKey] ?? [], [s.spaceSections, secKey]);
  const sectioned = !data.filtering && !grouped && sections.length > 0;
  const under = (id: string | undefined) => (sectioned && id && sections.some((x) => x.id === id) ? id : undefined);
  const newSection = () => {
    if (data.filtering || grouped) { setText(''); setQuery({ q: null, by: null, show: null, group: null }); }
    const id = actions.addSpaceSection(secKey, 'New section');
    setSecRenaming(id);
    requestAnimationFrame(() => document.querySelector(`.pj [data-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const removeSection = (sec: SpaceSection) => {
    const d = actions.removeProjectsSection(secKey, sec.id);
    if (d) toast(d.projects.length + d.folders.length ? `Removed ${sec.title}. What was in it is still here.` : `Removed ${sec.title}`, { action: { label: 'Undo', run: () => actions.restoreProjectsSection(secKey, d) } });
  };
  const newProject = (sectionId?: string) => {
    const id = startProject();
    if (folder) actions.moveToFolder(id, folder.id);
    if (sectionId) actions.setProjectSection(id, sectionId);
  };

  const folderUi: FolderUi = { studio, renaming, setRenaming, newFolder, openFolder, current: folder, share: (p) => setSharing(p.id), duplicate, sections: sectioned || (!data.filtering && !grouped) ? sections : [] };
  const shared = sharing ? sel.project(s, sharing) : undefined;
  const who = data.who ? sel.person(s, data.who) : null;
  /** one person's projects make no list of people */
  const people = studio && data.owners.length > 1 && folder?.access !== 'private';

  const sortLabel = SORTS.find((x) => x.value === sort)?.label ?? 'Most recent';
  const seek = folder ? `Search ${folder.name}` : 'Search projects';

  /* the top row is Storage's: where this is, then the field, the layout, and one button that adds what the place takes */
  const tools = (
    <>
      <span className="spacer" />
      {hasAny ? (
        <label className="lf-search">
          <Icon name="search" size={16} />
          <input
            ref={search} type="search" value={text} spellCheck={false} autoComplete="off" enterKeyHint="search"
            placeholder={seek} aria-label={seek} aria-keyshortcuts="/"
            onChange={(e) => setSearch(e.currentTarget.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (text) setSearch(''); else e.currentTarget.blur(); } }}
          />
          {text ? <button type="button" className="lf-search-x" onPointerDown={(e) => e.preventDefault()} onClick={() => { setSearch(''); search.current?.focus(); }} aria-label="Clear the search"><Icon name="close" size={13} /></button> : <kbd aria-hidden="true">/</kbd>}
        </label>
      ) : null}
      {hasAny && !phone ? (
        <div className="lf-views" role="group" aria-label="View">
          {(['grid', 'list'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} title={v === 'grid' ? 'Grid' : 'List'} onClick={() => setView(v)}>
              <Icon name={v} size={15} /><span>{v === 'grid' ? 'Grid' : 'List'}</span>
            </button>
          ))}
        </div>
      ) : null}
      {studio ? (
        <Menu
          align="end" width={220}
          items={[
            { label: 'Project', icon: 'film', onSelect: () => newProject() },
            ...(folder ? [] : [{ label: 'Folder', icon: 'folder', onSelect: () => setNaming({}) }]),
            { label: 'Section', icon: 'divider', onSelect: newSection },
          ]}
          trigger={(t) => <button type="button" className="btn ink sm place-new" {...t}><Icon name="plus" size={15} />New</button>}
        />
      ) : null}
    </>
  );

  /* how this page is organized: who sees the folder, what it knows, whose projects, which need an answer, in what order */
  const chips = hasAny ? (
    <div className="pj-org">
      {folder ? <FolderAccess folder={folder} /> : null}
      {folder && studio ? (
        <button type="button" className="pj-chip pj-ctx" onClick={() => openFolderContext(folder.id)} title="What every project in this folder knows">
          <Icon name="context" /><span>Memory</span>{mindCount(s, { kind: 'folder', id: folder.id }) ? <span className="n">{mindCount(s, { kind: 'folder', id: folder.id })}</span> : null}
        </button>
      ) : null}
      {people ? (
        <Menu
          width={240}
          items={[
            { header: folder ? 'Projects in this folder by' : 'Projects by' },
            { label: 'Anyone', checked: !who, onSelect: () => setQuery({ by: null }) },
            ...data.owners.map((o) => ({ label: o.id === s.viewer.personId ? 'You' : sel.person(s, o.id).name, hint: String(o.n), checked: who?.id === o.id, onSelect: () => setQuery({ by: o.id }) })),
            'sep' as const,
            { label: 'Group by team member', icon: 'users', checked: grouped, onSelect: () => setQuery({ group: grouped ? null : 'member' }) },
          ]}
          trigger={(t) => (
            <button type="button" className={`pj-chip${who || grouped ? ' on' : ''}`} {...t} aria-label={who ? `Team member: ${who.name}` : 'Team member'} title="Filter or group by team member">
              {who ? <Avatar person={who} size="xs" /> : <Icon name="users" />}
              <span>{who ? (who.id === s.viewer.personId ? 'You' : who.short) : grouped ? 'By team member' : 'Team member'}</span>
              <Icon name="chevronDown" className="pj-chip-c" />
            </button>
          )}
        />
      ) : null}
      {data.withNotes || notes ? (
        <button type="button" className={`pj-chip${notes ? ' on' : ''}`} aria-pressed={notes} onClick={() => setQuery({ show: notes ? null : 'notes' })} title="Only projects with open comments">
          <i className="pj-chip-dot" aria-hidden="true" /><span>Open comments</span><span className="n">{data.withNotes}</span>
        </button>
      ) : null}
      <Menu
        width={200}
        items={[
          { header: 'Sort by' },
          ...SORTS.map((o) => ({ label: o.label, checked: sort === o.value, onSelect: () => setQuery({ sort: o.value === 'updated' ? null : o.value }) })),
        ]}
        trigger={(t) => (
          <button type="button" className={`pj-chip pj-order${sort !== 'updated' ? ' on' : ''}`} {...t} aria-label={`Sort by: ${sortLabel}`} title={`Sort by: ${sortLabel}`}>
            <Icon name="filter" /><span>{sortLabel}</span><Icon name="chevronDown" className="pj-chip-c" />
          </button>
        )}
      />
    </div>
  ) : null;

  /* --- what the page shows: what stands loose, then each section --- */
  const cell = (p: Project, extra?: { members?: boolean }) => (
    <div key={p.id} className="pj-cell" draggable={studio || undefined} onDragStart={studio ? (e) => dragProject(e, p.id) : undefined}>
      <ProjectCard project={p} showMembers={extra?.members} where={extra?.members && data.filtering && !folder ? sel.folder(s, p.folderId)?.name : undefined} actions={studio ? <CardActions project={p} /> : undefined} menu={studio ? <CardMenu project={p} /> : undefined} />
    </div>
  );
  const tile = (x: Folder) => <FolderTile key={x.id} folder={x} projects={data.inFolder(x.id)} row={view === 'list'} />;
  const looseFolders = data.folders.filter((x) => !under(x.sectionId));
  const looseShown = data.shown.filter((p) => !under(p.sectionId));
  const looseGroups: Group[] = sectioned
    ? [{ key: 'all', label: (looseFolders.length || data.pinned.length || sections.length) && looseShown.length ? 'Projects' : undefined, items: looseShown }]
    : data.groups;
  const nothing = data.shown.length === 0 && !(data.folders.length || data.pinned.length || sectioned);

  const body = !hasAny ? (
    <div className="empty pj-empty">
      <b>Nothing here yet.</b>
      {studio ? <button type="button" className="btn pri" onClick={() => newProject()}><Icon name="plus" />New project</button> : null}
    </div>
  ) : (
    <div className="pj-body">
      {data.pinned.length && view !== 'list' ? (
        <section className="lf-sec pj-pins" aria-labelledby="pj-sec-pins">
          <h2 className="lf-h" id="pj-sec-pins" title={folder?.access === 'team' ? 'Your pins in this folder. Everyone on the team has their own.' : 'Only you see your pins'}>Pinned</h2>
          <div className="pj-pins-row">{data.pinned.map((p) => cell(p))}</div>
        </section>
      ) : null}
      <LooseZone on={sectioned}>
        {looseFolders.length ? (
          <section className="lf-sec pj-fsec" aria-labelledby="pj-sec-folders">
            <h2 className="lf-h" id="pj-sec-folders">Folders</h2>
            <div className={`pj-folders${view === 'list' ? ' is-rows' : ''}`}>{looseFolders.map(tile)}</div>
          </section>
        ) : null}
        {nothing && folder && !data.filtering ? (
          <div className="empty pj-empty">
            <b>Nothing in this folder yet.</b>
            <button type="button" className="btn sm" onClick={() => openFolder(null)}>Back to Projects</button>
          </div>
        ) : nothing ? (
          <div className="empty pj-empty">
            <b>{data.searching ? `No projects match “${q.trim()}”.` : who ? `${who.id === s.viewer.personId ? 'You have' : `${who.short} has`} no projects${notes ? ' with open notes' : ''} here.` : notes ? 'No project here has open comments.' : 'No projects here.'}</b>
            <button type="button" className="btn sm" onClick={clearAll}>{data.searching ? 'Clear search' : 'Show all projects'}</button>
          </div>
        ) : !looseShown.length ? null : view === 'list' ? (
          <ProjectTable groups={data.pinned.length ? [{ key: 'pinned', label: 'Pinned', items: data.pinned }, ...looseGroups.map((g) => ({ ...g, label: g.label ?? 'Projects' }))] : looseGroups} sort={sort} />
        ) : (
          <div className="pj-secs">
            {/* keyed sections, so the "all" grid stays mounted when a Pinned section appears above it */}
            {looseGroups.map((g) => (
              <section className="lf-sec" key={g.key} aria-labelledby={g.label ? `pj-sec-${g.key}` : undefined} aria-label={g.label ? undefined : 'Projects'}>
                {g.label ? <h2 className="lf-h" id={`pj-sec-${g.key}`}>{g.person ? <Avatar person={sel.person(s, g.person)} size="sm" /> : null}{g.label}{g.person ? <span className="n">{g.items.length}</span> : null}</h2> : null}
                <div className="grid-cards pj-grid">{g.items.map((p) => cell(p, { members: true }))}</div>
              </section>
            ))}
          </div>
        )}
      </LooseZone>
      {sectioned ? sections.map((sec) => {
        const fs = data.folders.filter((x) => x.sectionId === sec.id);
        const ps = data.shown.filter((p) => p.sectionId === sec.id);
        return (
          <SectionBlock key={sec.id} sec={sec} n={fs.length + ps.length} renaming={secRenaming === sec.id} onRenaming={(on) => setSecRenaming(on ? sec.id : null)} onRename={(title) => actions.renameSpaceSection(secKey, sec.id, title)} onRemove={() => removeSection(sec)} onNew={() => newProject(sec.id)}>
            {fs.length ? <div className={`pj-folders${view === 'list' ? ' is-rows' : ''}`}>{fs.map(tile)}</div> : null}
            {!ps.length ? null : view === 'list' ? <ProjectTable groups={[{ key: sec.id, items: ps }]} sort={sort} bare /> : <div className="grid-cards pj-grid">{ps.map((p) => cell(p, { members: true }))}</div>}
          </SectionBlock>
        );
      }) : null}
    </div>
  );

  return (
    <FolderCtx.Provider value={folderUi}>
    <div className={`page pj lf${folder ? ' pj-fpage' : ''}`}>
      {folder ? (
        <>
          <header className="lf-top">
            <FolderCrumbs folder={folder} />
            {tools}
          </header>
          <div className="lf-folder-in pj-in">
            <div className="lf-fhead">
              {renaming === folder.id ? <RenameField folder={folder} className="pj-h1-input" /> : <h1 title={folder.name}>{folder.name}</h1>}
              {chips}
            </div>
            <p className="vh" role="status">{data.shown.length === 1 ? '1 project' : `${data.shown.length} projects`}</p>
            {body}
          </div>
        </>
      ) : (
        <div className="lf-in pj-in">
          <header className="lf-head">
            <h1 className="place-title">Projects</h1>
            {tools}
          </header>
          {chips}
          <p className="vh" role="status">{data.shown.length === 1 ? '1 project' : `${data.shown.length} projects`}</p>
          {body}
        </div>
      )}
      <Dialog open={!!naming} onClose={() => setNaming(null)} title="New folder" width={360}>
        {naming ? <NewFolderForm onCreate={makeFolder} moving={naming.projectId ? sel.project(s, naming.projectId)?.title : undefined} /> : null}
      </Dialog>
      {shared ? <ShareDialog project={shared} open onClose={() => setSharing(null)} view="video" /> : null}
      {studio ? <FolderContextHost /> : null}
    </div>
    </FolderCtx.Provider>
  );
}

/* ====================================================================================================
   sections
   ==================================================================================================== */

const FOLDER_DRAG = 'application/x-aivideo-pfolder';

/** What a section takes: a project or a folder carried over it lands under it (null: out of any section). */
function useSectionDrop(sectionId: string | null, on = true) {
  const { studio } = useContext(FolderCtx);
  const [over, setOver] = useState(false);
  if (!studio || !on) return { over: false, props: {} };
  const accepts = (e: ReactDragEvent) => e.dataTransfer.types.includes(DRAG_TYPE) || e.dataTransfer.types.includes(FOLDER_DRAG);
  return {
    over,
    props: {
      onDragOver: (e: ReactDragEvent) => { if (!accepts(e) || e.defaultPrevented) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true); },
      onDragLeave: (e: ReactDragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
      onDrop: (e: ReactDragEvent) => {
        setOver(false);
        if (e.defaultPrevented) return;
        const projectId = e.dataTransfer.getData(DRAG_TYPE);
        const folderId = e.dataTransfer.getData(FOLDER_DRAG);
        if (!projectId && !folderId) return;
        e.preventDefault();
        if (projectId) putProject(projectId, sectionId ?? undefined);
        else putFolder(folderId, sectionId ?? undefined);
      },
    },
  };
}

function sectionTitle(s: State, id: string | undefined): string | undefined {
  if (!id) return undefined;
  for (const list of Object.values(s.spaceSections ?? {})) { const hit = list.find((x) => x.id === id); if (hit) return hit.title; }
  return undefined;
}

/** A project goes under a section (or out of one), with Undo. */
function putProject(projectId: string, sectionId: string | undefined) {
  const s = getState();
  const p = s.projects.find((x) => x.id === projectId);
  if (!p || (p.sectionId ?? undefined) === sectionId) return;
  const was = p.sectionId;
  actions.setProjectSection(projectId, sectionId);
  const title = sectionTitle(s, sectionId);
  toast(title ? `Put under ${title}` : 'Removed from its section', { action: { label: 'Undo', run: () => actions.setProjectSection(projectId, was) } });
}

function putFolder(folderId: string, sectionId: string | undefined) {
  const s = getState();
  const f = s.folders.find((x) => x.id === folderId);
  if (!f || (f.sectionId ?? undefined) === sectionId) return;
  const was = f.sectionId;
  actions.setFolderSection(folderId, sectionId);
  const title = sectionTitle(s, sectionId);
  toast(title ? `Put under ${title}` : 'Removed from its section', { action: { label: 'Undo', run: () => actions.setFolderSection(folderId, was) } });
}

/** What stands loose on the page. Once there are sections it is a place too: what is carried here leaves its section. */
function LooseZone({ on, children }: { on: boolean; children: ReactNode }) {
  const drop = useSectionDrop(null, on);
  return <div className={`pj-loose${on ? ' lf-land' : ''}${drop.over ? ' is-over' : ''}`} {...drop.props}>{children}</div>;
}

/** A section, as Storage draws one: its name (double-click renames), how much it holds, and what can be done to it. */
function SectionBlock({ sec, n, renaming, onRenaming, onRename, onRemove, onNew, children }: {
  sec: SpaceSection; n: number; renaming: boolean; onRenaming: (on: boolean) => void; onRename: (title: string) => void; onRemove: () => void; onNew: () => void; children: ReactNode;
}) {
  const { studio } = useContext(FolderCtx);
  const drop = useSectionDrop(sec.id);
  return (
    <section data-sec={sec.id} className={`lf-sec lf-group lf-land${drop.over ? ' is-over' : ''}`} aria-label={sec.title} {...drop.props}>
      <h2 className="lf-group-h">
        {renaming ? (
          <InlineTitle value={sec.title} label="Section name" className="lb-sh-tin" onDone={(v) => { onRenaming(false); const x = v?.trim(); if (x && x !== sec.title) onRename(x); }} />
        ) : <span onDoubleClick={studio ? () => onRenaming(true) : undefined} title={studio ? 'Double-click to rename' : undefined}>{sec.title}</span>}
        <span className="n">{n}</span>
        {studio ? (
          <>
            <button type="button" className="ib sm" onClick={onNew} aria-label={`New project in ${sec.title}`} title={`New project in ${sec.title}`}><Icon name="plus" /></button>
            <Menu
              width={200}
              items={[
                { label: 'Rename', icon: 'text', onSelect: () => onRenaming(true) },
                'sep',
                { label: 'Remove section', icon: 'trash', danger: true, onSelect: onRemove },
              ]}
              trigger={(x) => <button type="button" className="ib sm" aria-label={`More for ${sec.title}`} title="More" {...x}><Icon name="more" /></button>}
            />
          </>
        ) : null}
      </h2>
      {n ? children : <p className="lf-group-empty">{drop.over ? 'Drop to put it here' : 'Nothing here yet.'}</p>}
    </section>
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
  share: (p: Project) => void;
  duplicate: (p: Project) => void;
  /** the sections of the place that is open, for "Put under" */
  sections: SpaceSection[];
};
const FolderCtx = createContext<FolderUi>({ studio: false, renaming: null, setRenaming: () => {}, newFolder: () => {}, openFolder: () => {}, current: undefined, share: () => {}, duplicate: () => {}, sections: [] });

const ACCESS: Record<Access, { icon: string; name: string; says: string }> = {
  private: { icon: 'lock', name: 'Private', says: 'Only you' },
  team: { icon: 'users', name: 'Team', says: 'Everyone on your team' },
};

/** A new folder: its name, and one choice. Private: only you. Team: everyone on your team. */
function NewFolderForm({ onCreate, moving }: { onCreate: (name: string, access: Access) => void; /** the project that goes into it */ moving?: string }) {
  const [name, setName] = useState('');
  const [access, setAccess] = useState<Access>(savedAccess);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = window.setTimeout(() => field.current?.focus(), 30); return () => window.clearTimeout(t); }, []);
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) onCreate(name.trim(), access); };
  return (
    <form className="pj-nf-form" onSubmit={submit}>
      <input ref={field} className="input" value={name} maxLength={60} autoComplete="off" spellCheck={false} placeholder="Folder name" aria-label="Folder name" onChange={(e) => setName(e.target.value)} />
      <div className="pj-nf-opts" role="radiogroup" aria-label="Who sees this folder">
        {(['private', 'team'] as const).map((a) => (
          <button key={a} type="button" role="radio" aria-checked={access === a} onClick={() => { setAccess(a); field.current?.focus(); }}>
            <Icon name={ACCESS[a].icon} size={16} />
            <span><b>{ACCESS[a].name}</b><small>{ACCESS[a].says}</small></span>
          </button>
        ))}
      </div>
      <div className="pj-nf-f">
        {moving ? <span className="ellipsis">{moving} moves into it</span> : <span />}
        <button type="submit" className="btn ink sm" disabled={!name.trim()}>Create</button>
      </div>
    </form>
  );
}

/** who sees the folder that is open: said once, beside its name */
function FolderAccess({ folder: x }: { folder: Folder }) {
  const s = useAppState();
  const a: Access = x.access === 'private' ? 'private' : 'team';
  const team = s.people.filter((p) => p.role === 'studio' && p.id !== 'claude' && p.id !== 'ava').map((p) => p.id);
  return (
    <span className={`pj-access is-${a}`} title={a === 'private' ? 'Only you see this folder and what is in it' : 'Everyone on your team sees this folder and what is in it'}>
      <Icon name={ACCESS[a].icon} size={14} />
      <span>{a === 'private' ? 'Private, only you' : 'Team folder'}</span>
      {a === 'team' ? <AvatarStack ids={team} max={5} size="xs" /> : null}
    </span>
  );
}

/** what shows on a card when the pointer is over it, beside the pin: Share. The rest is one press away, under ⋯ */
function CardActions({ project: p }: { project: Project }) {
  const ui = useContext(FolderCtx);
  return (
    <button type="button" className="pill-dark pcard-act" onClick={(e) => { e.preventDefault(); ui.share(p); }} aria-label={`Share ${p.title}`} title="Share" style={{ border: 0, cursor: 'pointer' }}>
      <Icon name="share" />
    </button>
  );
}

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
  const to = folderId ? sel.folder(s, folderId) : undefined;
  const knows = to ? contextCount(s, to.id) > 0 : false;
  toast(to ? `Moved to ${to.name}${to.access === 'private' ? '. Only you see it there.' : knows ? '. It uses the folder’s context now.' : ''}` : 'Removed from folder', { action: { label: 'Undo', run: () => actions.moveToFolder(projectId, from) } });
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
        e.stopPropagation();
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

/** A folder, drawn as one: the newest three projects stand in it, its name is on the pocket in front. In the list
    layout it is a row with a small folder. Either way it opens in place, and takes a project dropped on it. */
function FolderTile({ folder: x, projects, row }: { folder: Folder; projects: Project[]; row?: boolean }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const drop = useDropTarget(x.id);
  const posters = [...projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((p) => shownVersion(s, p)?.poster ?? p.poster).filter(Boolean).slice(0, 3);
  const n = projects.length;
  const holds = n === 0 ? 'Empty' : n === 1 ? '1 project' : `${n} projects`;
  const priv = x.access === 'private';
  const renaming = ui.renaming === x.id;
  const menu = ui.studio && !renaming ? <FolderMenu folder={x} count={n} /> : null;
  if (row) {
    return (
      <div className="pj-ft" data-over={drop.over ? 'true' : undefined} {...drop.props}>
        <span className="pj-ft-ic" aria-hidden="true" />
        <span className="pj-ft-b">
          {renaming ? <RenameField folder={x} className="pj-ft-input" /> : <Link to={folderHref(x.id)} replace={false} className="pj-ft-name ellipsis">{x.name}</Link>}
          <span className="pj-ft-n">{priv ? <Icon name="lock" size={12} /> : null}{drop.over ? 'Drop to move it here' : holds}</span>
        </span>
        {menu}
      </div>
    );
  }
  const inside = (
    <>
      <span className="lf-folder-back" aria-hidden="true" />
      <span className="lf-sheets" aria-hidden="true">
        {posters.map((src, i) => <span key={src + i} className="lf-sheet" style={{ '--i': i } as CSSProperties}><img src={src} alt="" loading="lazy" decoding="async" draggable={false} /></span>)}
      </span>
      <span className="lf-folder-front">
        {renaming ? <RenameField folder={x} className="pj-fo-input" /> : <b className="ellipsis">{x.name}</b>}
        <span className="lf-folder-m ellipsis">{drop.over ? 'Drop to move it here' : holds}</span>
        {priv ? <span className="lf-folder-by" title="Only you see this folder and what is in it"><Icon name="lock" size={13} /></span> : null}
      </span>
    </>
  );
  const cls = `lf-folder pj-fo n${posters.length}${drop.over ? ' is-over' : ''}`;
  return (
    <div className="pj-fw" {...drop.props} draggable={ui.studio && !renaming ? true : undefined} onDragStart={ui.studio ? (e) => { e.dataTransfer.setData(FOLDER_DRAG, x.id); e.dataTransfer.effectAllowed = 'move'; } : undefined}>
      {renaming
        ? <div className={cls}>{inside}</div>
        : <Link to={folderHref(x.id)} replace={false} className={cls} aria-label={`${x.name}, ${priv ? 'private, ' : ''}${holds}`} draggable={false}>{inside}</Link>}
      {menu}
    </div>
  );
}

function FolderMenu({ folder: x, count, onDeleted }: { folder: Folder; count: number; onDeleted?: () => void }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const known = mindCount(s, { kind: 'folder', id: x.id });
  return (
    <Menu
      align="end"
      width={200}
      items={[
        { label: 'Memory', icon: 'context', onSelect: () => openFolderContext(x.id) },
        'sep',
        { label: 'Rename', icon: 'edit', onSelect: () => ui.setRenaming(x.id) },
        x.access === 'private'
          ? { label: 'Share with the team', icon: 'users', onSelect: () => { actions.setFolderAccess(x.id, 'team'); toast(`Everyone on your team now sees “${x.name}”${count ? ' and what is in it' : ''}`, { action: { label: 'Undo', run: () => actions.setFolderAccess(x.id, 'private') } }); } }
          : { label: 'Make private', icon: 'lock', onSelect: () => { actions.setFolderAccess(x.id, 'private'); toast(`Only you see “${x.name}” now${count ? ', and what is in it' : ''}`, { action: { label: 'Undo', run: () => actions.setFolderAccess(x.id, 'team') } }); } },
        ...(ui.current ? [] : underItems(ui.sections, x.sectionId, (id) => putFolder(x.id, id))),
        'sep',
        { label: 'Delete folder', icon: 'trash', danger: true, onSelect: () => {
          const d = actions.deleteFolder(x.id);
          if (!d) return;
          onDeleted?.();
          toast(count ? `Deleted “${x.name}”. Its ${count === 1 ? 'project is' : `${count} projects are`} back in Projects${known ? ', without the folder’s context' : ''}.` : `Deleted “${x.name}”`, { action: { label: 'Undo', run: () => actions.restoreFolder(d) } });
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

/** Projects / the folder's name (which opens what can be done to the folder): Storage's path, in Storage's place.
    Projects also takes a dropped project back out of the folder. */
function FolderCrumbs({ folder: x }: { folder: Folder }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const drop = useDropTarget(null);
  const count = s.projects.filter((p) => p.folderId === x.id).length;
  const known = mindCount(s, { kind: 'folder', id: x.id });
  const priv = x.access === 'private';
  const up = ((u) => { u.searchParams.delete('folder'); return u.pathname + u.search; })(new URL(window.location.href));
  return (
    <nav className="lf-crumb" aria-label="Where this is">
      <Link to={up} title="Back to Projects" className={drop.over ? 'is-over' : undefined} {...drop.props}><Icon name="chevronLeft" size={15} />Projects</Link>
      <i aria-hidden="true">/</i>
      {ui.studio ? (
        <Menu
          width={232}
          items={[
            { label: 'Rename', icon: 'text', onSelect: () => ui.setRenaming(x.id) },
            { label: 'Memory', icon: 'context', hint: known ? String(known) : undefined, onSelect: () => openFolderContext(x.id) },
            priv
              ? { label: 'Share with the team', icon: 'users', onSelect: () => { actions.setFolderAccess(x.id, 'team'); toast(`Everyone on your team now sees “${x.name}”${count ? ' and what is in it' : ''}`, { action: { label: 'Undo', run: () => actions.setFolderAccess(x.id, 'private') } }); } }
              : { label: 'Make private', icon: 'lock', onSelect: () => { actions.setFolderAccess(x.id, 'private'); toast(`Only you see “${x.name}” now${count ? ', and what is in it' : ''}`, { action: { label: 'Undo', run: () => actions.setFolderAccess(x.id, 'team') } }); } },
            'sep',
            { label: 'Delete folder…', icon: 'trash', danger: true, onSelect: () => {
              const d = actions.deleteFolder(x.id);
              if (!d) return;
              ui.openFolder(null);
              toast(count ? `Deleted “${x.name}”. Its ${count === 1 ? 'project is' : `${count} projects are`} back in Projects${known ? ', without the folder’s memory' : ''}.` : `Deleted “${x.name}”`, { action: { label: 'Undo', run: () => actions.restoreFolder(d) } });
            } },
          ]}
          trigger={(t) => <button type="button" {...t}><span className="ellipsis">{x.name}</span><Icon name="chevronDown" size={13} /></button>}
        />
      ) : <button type="button" disabled><span className="ellipsis">{x.name}</span></button>}
    </nav>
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
    ...underItems(ui.sections, p.sectionId, (id) => putProject(p.id, id)),
  ];
}

/** "Put under": the sections of this place, as Storage's folders offer them */
function underItems(sections: SpaceSection[], at: string | undefined, put: (id: string | undefined) => void) {
  if (!sections.length) return [];
  const here = at && sections.some((x) => x.id === at) ? at : undefined;
  return [
    'sep' as const, { header: 'Put under' },
    ...sections.map((x) => ({ label: x.title, checked: here === x.id, onSelect: () => put(x.id) })),
    ...(here ? [{ label: 'No section', onSelect: () => put(undefined) }] : []),
  ];
}

/** What can be done to a project from outside it. Pin and Share show on the card; these are one press away.
    (The old cards had Play, Delete, Duplicate, Share and Download on hover: a card plays when the pointer is over
    it, Share stayed in sight, and the rest are here, because they are used once in a while.) */
function projectItems(s: State, p: Project, ui: FolderUi, href: string) {
  const latest = sel.latest(s, p.id);
  const tl = latest ? sel.timeline(s, latest.timelineId) : undefined;
  return [
    { label: 'Share', icon: 'share', onSelect: () => ui.share(p) },
    { label: 'Copy link', icon: 'link', onSelect: () => void copyText(siteRoot() + href, 'Link copied') },
    { label: 'Duplicate', icon: 'copy', onSelect: () => ui.duplicate(p) },
    ...(latest?.src ? [{ label: 'Download the latest render', icon: 'download', hint: `v${latest.n}`, onSelect: () => download(latest.src!, `${p.title} ${tl?.name ?? ''} v${latest.n}.mp4`.replace(/\s+/g, ' ')) }] : []),
    'sep' as const,
    ...folderItems(s, p, ui),
    'sep' as const,
    { label: 'Delete project', icon: 'trash', danger: true, onSelect: () => removeProject(p) },
  ];
}

function download(src: string, name: string) {
  const a = document.createElement('a');
  a.href = src; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  toast('Downloading the latest render');
}

function CardMenu({ project: p }: { project: Project }) {
  const s = useAppState();
  const ui = useContext(FolderCtx);
  const href = hrefFor(s, p);
  return (
    <Menu
      align="end"
      width={250}
      items={projectItems(s, p, ui, href)}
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

function ProjectTable({ groups, sort, bare }: { groups: Group[]; sort: Sort; /** under a section: the columns were named once, above */ bare?: boolean }) {
  return (
    <div className="pj-list">
      <table className={`pj-table${bare ? ' is-bare' : ''}`}>
        <caption className="vh">Projects</caption>
        <thead>
          <tr>
            <th scope="col" className="label pj-c-proj" aria-sort={sort === 'name' ? 'ascending' : undefined}>Project</th>
            <th scope="col" className="label pj-c-ver">Version</th>
            <th scope="col" className="label pj-c-notes">Comments</th>
            <th scope="col" className="label pj-c-people">People</th>
            <th scope="col" className="label pj-c-upd" aria-sort={sort === 'updated' ? 'descending' : undefined}>Edited</th>
            <th scope="col" className="pj-c-act"><span className="vh">Actions</span></th>
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g.key}>
            {g.label ? (
              <tr className="pj-group">
                <th scope="rowgroup" colSpan={6} className="label">{g.key === 'pinned' ? <Icon name="pin" size={12} /> : null}{g.label}</th>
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
          <span className="count yellow" aria-label={`${open} open ${open === 1 ? 'comment' : 'comments'}`}>{open}</span>
        ) : (
          <span className="faint" aria-label="No open comments">—</span>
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
            items={studio ? projectItems(s, p, ui, href) : [{ label: 'Copy link', icon: 'link', onSelect: () => void copyText(siteRoot() + href, 'Link copied') }]}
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
