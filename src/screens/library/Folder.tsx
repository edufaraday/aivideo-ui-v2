/* A folder of the Library (prefix lf-).

   A folder holds anything, in sections: resources (characters, styles, voices…), plain files, renders from the
   projects, and other folders. A section is only a name: it holds whatever is put under it. Four things fill a
   folder, behind one button: a folder, files from the computer, work from a project ("From Project"), a section.
   A render kept here is the project's own render: it opens in the same viewer, with the same notes.

   It opens three ways, and the same three words sit in the same corner in each:
   - Grid: the sections one under another, every thing a square with its name. The way to look through it.
   - List: one line a thing, with what it is, where it sits, who made it and when. The way to find one.
   - Board: the same sections as frames on a canvas, to arrange, compare, draw on and talk over (Library.tsx).
   What is chosen is remembered for that folder. A thing opens in the panel on the right in all three. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Library as Lib, LibraryItem, LibraryKind } from '@/data/types';
import { actions, fmtAgo, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { InlineTitle, matches, PHONE, things, useMedia } from './bits';
import { SearchBox } from './Chrome';
import { DeleteLibraryDialog, RenameLibraryDialog } from './Dialogs';
import { carryFolder, carryThings, isInside, moveThings, nestFolder, pickClick, PickBar, sectionFolder, useCarry, useFresh, useOver, usePicked, usePicking, zone } from './dnd';
import { belowAll, storedRects } from './layout';
import { Library } from './Library';
import { fileUnplaced, forgetLibrary, itemsOf } from './model';
import { Follows, FromProjectDialog } from './FromProject';
import { CampaignPill } from './ads';
import { FolderCard, NameFolder } from './Front';
import { AddMenu, Bars, bringFiles, ItemPanel, MakeSheet, openAsRender, SPACE, startMaking, ThingGrid, type Making } from './parts';
import { deepItems, faceOf, foldersInside, groupsOf, pathOf, rememberScope, scopeOf, setFolderView, useFolderView, type FolderView } from './space';
import { AccessChip, SharePeopleDialog } from '@/screens/share/People';
import { fileMeta } from './Tiles';
import './library.css';
import '@/ui/folder.css';
import './front.css';

const VIEWS: { v: FolderView; icon: string; label: string }[] = [
  { v: 'grid', icon: 'grid', label: 'Grid' },
  { v: 'list', icon: 'list', label: 'List' },
  { v: 'board', icon: 'frame', label: 'Board' },
];

/** Grid, List, Board: the same switch in the same corner, whichever is showing */
export function FolderViews({ lib, view, glass }: { lib: string; view: FolderView; glass?: boolean }) {
  return (
    <div className={`lf-views${glass ? ' glass' : ''}`} role="group" aria-label="View">
      {VIEWS.map((x) => (
        <button key={x.v} type="button" aria-pressed={view === x.v} title={x.label} onClick={() => setFolderView(lib, x.v)}>
          <Icon name={x.icon} size={15} /><span>{x.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Storage / the folders above / the folder's name (which opens what can be done to the folder) */
export function FolderCrumb({ lib, glass, onRename, onDelete }: { lib: Lib; glass?: boolean; onRename: () => void; onDelete: () => void }) {
  const s = useAppState();
  const [syncing, setSyncing] = useState(false);
  const studio = s.viewer.role === 'studio';
  const scope = scopeOf(lib);
  const mine = scope === 'mine';
  const [sharing, setSharing] = useState(false);
  const syncedTitle = (lib.syncProjectIds ?? []).map((id) => sel.project(s, id)?.title).find(Boolean);
  const overKey = useOver()?.key;
  /* the path is a row of places: a thing or a folder dropped on one of its names goes there */
  const top = studio ? zone(`crumb:top:${scope}`, {
    label: `the top of ${SPACE[scope].name}`,
    folder: (id) => nestFolder(id, undefined, { ownerId: mine ? s.viewer.personId : null }),
    refuse: (c) => c.what !== 'folder' || !sel.libraryById(getState(), c.id)?.parentId,
  }) : null;
  const upZone = (up: Lib) => (studio ? zone(`crumb:${up.id}`, {
    label: up.name,
    files: (files) => void bringFiles(files, up.id),
    things: (ids) => moveThings(ids, up.id),
    folder: (id) => nestFolder(id, up.id),
    refuse: (c) => (c.what === 'folder' ? isInside(up.id, c.id) || sel.libraryById(getState(), c.id)?.parentId === up.id : false),
  }) : null);
  return (
    <nav className={`lf-crumb${glass ? ' glass' : ''}`} aria-label="Where this is">
      <Link to={studio ? `${routes.library()}?in=${scope}` : routes.library()} title="Back to Storage" className={overKey === `crumb:top:${scope}` ? 'is-over' : undefined} {...top}><Icon name="chevronLeft" size={15} />Storage</Link>
      <i aria-hidden="true">/</i>
      {pathOf(s, lib).map((up) => <span key={up.id} className="lf-crumb-up"><Link to={routes.library(up.id)} title={up.name} className={overKey === `crumb:${up.id}` ? 'is-over' : undefined} {...upZone(up)}><span className="ellipsis">{up.name}</span></Link><i aria-hidden="true">/</i></span>)}
      {studio ? (
        <Menu
          width={232}
          items={[
            { label: 'Rename', icon: 'text', onSelect: onRename },
            { label: 'From Project', icon: 'render', hint: syncedTitle, onSelect: () => setSyncing(true) },
            { label: 'Share', icon: 'share', onSelect: () => setSharing(true) },
            'sep',
            { label: 'Delete folder…', icon: 'trash', danger: true, onSelect: onDelete },
          ]}
          trigger={(t) => <button type="button" {...t}><span className="ellipsis">{lib.name}</span><Icon name="chevronDown" size={13} /></button>}
        />
      ) : <button type="button" disabled><span className="ellipsis">{lib.name}</span></button>}
      {studio ? <FromProjectDialog open={syncing} onClose={() => setSyncing(false)} libraryId={lib.id} scope={scope} /> : null}
      {studio ? <ShareFolder lib={lib} open={sharing} onClose={() => setSharing(false)} /> : null}
    </nav>
  );
}

/** Share, for a folder of Storage. A folder the team no longer sees becomes its owner's own: the page follows it there. */
export function ShareFolder({ lib, open, onClose }: { lib: Lib; open: boolean; onClose: () => void }) {
  return <SharePeopleDialog target={{ kind: 'library', id: lib.id }} open={open} onClose={onClose} onTeam={(r) => rememberScope(r === null ? 'mine' : 'team')} />;
}

export function LibraryFolder({ libraryId, itemId }: { libraryId: string; itemId?: string }) {
  const s = useAppState();
  const phone = useMedia(PHONE);
  const me = s.viewer.personId;
  const found = sel.libraryById(s, libraryId);
  const lib = found && found.workspaceId === s.workspaceId && (!found.ownerId || found.ownerId === me) ? found : undefined;
  const stored = useFolderView(libraryId);
  const view: FolderView = phone && stored === 'board' ? 'grid' : stored;
  const [dlg, setDlg] = useState<'rename' | 'delete' | null>(null);
  useEffect(() => { if (lib) rememberScope(scopeOf(lib)); }, [lib?.id, lib?.ownerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // a folder that is gone, another client's, or someone else's own: the Library's own page says so
  if (!lib) return <Library libraryId={libraryId} itemId={itemId} />;

  const count = deepItems(s, lib.id).length;
  const remove = () => {
    setDlg(null);
    const scope = scopeOf(lib);
    const up = lib.parentId;
    actions.deleteLibrary(lib.id);
    forgetLibrary(lib.id);
    navigate(up ? routes.library(up) : `${routes.library()}?in=${scope}`, { replace: true });
    toast(`Deleted ${lib.name}`);
  };
  const dialogs = (
    <>
      <RenameLibraryDialog lib={lib} open={dlg === 'rename'} onClose={() => setDlg(null)} onRename={(n) => { actions.renameLibrary(lib.id, n); setDlg(null); toast(`Renamed to ${n}`); }} />
      <DeleteLibraryDialog lib={lib} count={count} open={dlg === 'delete'} onClose={() => setDlg(null)} onDelete={remove} />
    </>
  );
  const crumb = (glass: boolean) => <FolderCrumb lib={lib} glass={glass} onRename={() => setDlg('rename')} onDelete={() => setDlg('delete')} />;

  if (view === 'board') {
    return (
      <>
        <Library libraryId={libraryId} itemId={itemId} lead={crumb(true)} views={<FolderViews lib={lib.id} view="board" glass />} />
        {dialogs}
      </>
    );
  }
  return <FolderPage lib={lib} itemId={itemId} view={view} phone={phone} crumb={crumb(false)} dialogs={dialogs} />;
}

function FolderPage({ lib, itemId, view, phone, crumb, dialogs }: { lib: Lib; itemId?: string; view: FolderView; phone: boolean; crumb: ReactNode; dialogs: ReactNode }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const team = scopeOf(lib) === 'team';
  const items = useMemo(() => itemsOf(s, lib.id), [s.library, lib.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => groupsOf(lib, items), [lib, items]);
  const [q, setQ] = useState('');
  const term = q.trim();
  const hits = useMemo(() => (term ? new Set(items.filter((i) => matches(i, term)).map((i) => i.id)) : null), [items, term]);
  const [making, setMaking] = useState<Making | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const over = useOver()?.key;
  const carry = useCarry();
  const picked = usePicked();
  const fresh = useFresh();
  const pageEl = useRef<HTMLDivElement>(null);
  usePicking(pageEl, studio && !phone);
  /** From Project and New folder each say where: the folder, or one section of it */
  const [adding, setAdding] = useState<{ section?: string } | null>(null);
  const [naming, setNaming] = useState<{ section?: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const filesIn = useRef<HTMLInputElement>(null);
  const filesTo = useRef<string | undefined>(undefined);
  const pushed = useRef(false);
  const inside = useMemo(() => foldersInside(s, lib.id), [s.libraries, lib.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const loose = inside.filter((f) => !f.sectionId || !lib.sections.some((x) => x.id === f.sectionId));

  const open = (id: string) => {
    // a render opens as a render: the viewer, with the notes that belong to it
    if (openAsRender(id)) return;
    if (!itemId) pushed.current = true;
    navigate(routes.libraryItem(id, lib.id), { replace: !!itemId, keepScroll: true });
  };
  const close = () => {
    if (pushed.current) { pushed.current = false; window.history.back(); }
    else navigate(routes.library(lib.id), { replace: true, keepScroll: true });
  };
  useEffect(() => { if (!itemId) pushed.current = false; }, [itemId]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('.menu[role="menu"], .dialog, .lb-make')) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const make = (k: LibraryKind, secId?: string) => { if (itemId) close(); setMaking(startMaking(k, lib.id, secId)); };
  const made = (id: string, libId: string) => {
    const it = sel.libraryItem(getState(), id);
    const to = sel.libraryById(getState(), libId);
    if (!it || !to) return;
    if (libId !== lib.id) { toast(`${it.name} is in ${to.name}`, { action: { label: 'Open folder', run: () => navigate(routes.libraryItem(id, libId)) } }); return; }
    toast(`Added ${it.name}`, { action: { label: 'Undo', run: () => actions.deleteLibraryItem(id) } });
    requestAnimationFrame(() => document.querySelector(`.lf [data-tile][data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const addGroup = () => {
    const at = belowAll(storedRects(lib));
    const id = actions.addSection(lib.id, { kind: 'custom', title: 'New section', x: at.x, y: at.y, w: 1000, h: 460 });
    setRenaming(id);
    requestAnimationFrame(() => document.querySelector(`.lf [data-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const newFolder = (name: string) => {
    const id = actions.createLibrary(name, undefined, { parentId: lib.id, sectionId: naming?.section });
    setNaming(null);
    toast(`${name} is in ${lib.name}`, { action: { label: 'Open', run: () => navigate(routes.library(id)) } });
  };
  const pickFiles = (secId?: string) => { filesTo.current = secId; filesIn.current?.click(); };
  /** a folder inside this one: what shows through its cover, and where it can be put */
  const card = (f: Lib) => (
    <FolderCard
      key={f.id} lib={f} items={deepItems(s, f.id)} team={team} onFiles={studio ? (files) => void bringFiles(files, f.id) : undefined}
      menu={studio ? [
        { label: 'Open', icon: 'folder', onSelect: () => navigate(routes.library(f.id)) },
        ...(lib.sections.length ? [
          'sep' as const, { header: 'Put under' },
          ...lib.sections.map((x) => ({ label: x.title, checked: f.sectionId === x.id, onSelect: () => actions.moveLibrary(f.id, x.id) })),
          ...(f.sectionId ? [{ label: 'No section', onSelect: () => actions.moveLibrary(f.id, undefined) }] : []),
        ] : []),
      ] : undefined}
    />
  );
  const removeGroup = (secId: string, title: string) => {
    const res = actions.removeSection(lib.id, secId);
    toast(res.items.length ? `Deleted ${title} and ${things(res.items.length)} in it` : `Deleted ${title}`, {
      action: { label: 'Undo', run: () => { if (res.section) actions.restoreSection(lib.id, res.section, res.items, res.index); } },
    });
  };
  /* where things land. The page takes files anywhere; a section takes files, things and folders; "Folders" takes a
     folder back out of its section. Folders themselves and the path at the top are places too (FolderCard, FolderCrumb). */
  const pageKey = `page:${lib.id}`;
  const pageZone = studio ? zone(pageKey, { label: lib.name, files: (files) => void bringFiles(files, lib.id) }) : null;
  const secZone = (g: { id: string; title: string }) => (studio ? zone(`sec:${g.id}`, {
    label: g.title,
    files: (files) => void bringFiles(files, lib.id, g.id),
    things: (ids) => moveThings(ids, lib.id, g.id),
    folder: (id) => (sel.libraryById(getState(), id)?.parentId === lib.id ? sectionFolder(id, g.id, g.title) : nestFolder(id, lib.id, { sectionId: g.id })),
    refuse: (c) => (c.what === 'folder'
      ? isInside(lib.id, c.id) || (sel.libraryById(getState(), c.id)?.parentId === lib.id && sel.libraryById(getState(), c.id)?.sectionId === g.id)
      : c.ids.every((id) => { const it = sel.libraryItem(getState(), id); return it?.libraryId === lib.id && it.sectionId === g.id; })),
  }) : null);
  const looseZone = studio ? zone(`loose:${lib.id}`, {
    label: 'Folders',
    folder: (id) => sectionFolder(id, undefined),
    refuse: (c) => c.what !== 'folder' || sel.libraryById(getState(), c.id)?.parentId !== lib.id || !sel.libraryById(getState(), c.id)?.sectionId,
    hint: () => 'Remove from its section',
  }) : null;

  const shownItems = hits ? items.filter((i) => hits.has(i.id)) : items;
  const empty = !groups.length && !inside.length;

  return (
    <div className={`lf-wrap${itemId ? ' has-insp' : ''}`}>
      <div className={`page lf lf-fpage${picked.size ? ' has-picked' : ''}`} tabIndex={-1} ref={pageEl} {...pageZone}>
        <header className="lf-top">
          {crumb}
          <span className="spacer" />
          <SearchBox q={q} onQ={setQ} inputRef={search} scope={lib.name} />
          {phone ? null : <FolderViews lib={lib.id} view={view} />}
          {/* one button adds what a folder takes: a folder, files, a render, a section, or something made here */}
          {studio ? <AddMenu onFolder={() => setNaming({})} onFiles={(f) => void bringFiles(f, lib.id)} onRender={() => setAdding({})} onSection={addGroup} onKind={(k) => make(k)} /> : null}
        </header>
        <div className="lf-folder-in">
          <div className="lf-fhead">
            <h1 title={lib.name}>{lib.name}</h1>
            {/* under the name, only what someone set: who it is shared with, the project it follows, the campaign it runs */}
            <div className="lf-fmeta">
              {studio ? <AccessChip target={{ kind: 'library', id: lib.id }} onOpen={() => setSharing(true)} /> : null}
              {studio ? <Follows lib={lib} /> : null}
              {studio ? <CampaignPill lib={lib} /> : null}
              {hits ? <span>{hits.size} match “{term}”</span> : null}
            </div>
          </div>

          {view === 'list' ? (
            <div className="lf-list" role="list">
              <div className="lf-row is-head" aria-hidden="true"><span /><span>Name</span><span>Kind</span><span>Section</span><span>Made by</span><span>Updated</span></div>
              {!hits ? inside.map((f) => (
                <Link
                  key={f.id} role="listitem" className={`lf-row${over === `fold:${f.id}` ? ' is-over' : ''}`} to={routes.library(f.id)}
                  {...(studio ? {
                    ...zone(`fold:${f.id}`, {
                      label: f.name,
                      files: (files) => void bringFiles(files, f.id),
                      things: (ids) => moveThings(ids, f.id),
                      folder: (id) => nestFolder(id, f.id),
                      refuse: (c) => c.what === 'folder' && (isInside(f.id, c.id) || sel.libraryById(getState(), c.id)?.parentId === f.id),
                    }),
                    draggable: true,
                    onDragStart: (e) => carryFolder(e, f.id),
                  } : null)}
                >
                  <span className="lf-row-th"><Icon name="folder" size={18} /></span>
                  <b className="ellipsis">{f.name}</b>
                  <span className="ellipsis">Folder</span>
                  <span className="ellipsis">{lib.sections.find((x) => x.id === f.sectionId)?.title ?? ''}</span>
                  <span className="lf-row-by"><Avatar person={sel.person(s, f.by)} size="xs" /><span className="ellipsis">{f.by === s.viewer.personId ? 'You' : sel.person(s, f.by).short}</span></span>
                  <span className="lf-row-when">{fmtAgo(f.updatedAt)}</span>
                </Link>
              )) : null}
              {shownItems.map((it) => (
                <Row
                  key={it.id} it={it} group={lib.sections.find((x) => x.id === it.sectionId)?.title ?? ''} current={itemId === it.id} onOpen={open} hands={studio}
                  state={`${picked.has(it.id) ? ' is-picked' : ''}${carry?.what === 'things' && carry.ids.includes(it.id) ? ' is-carried' : ''}${fresh.has(it.id) ? ' is-new' : ''}`}
                />
              ))}
              {!shownItems.length && (hits || !inside.length) ? <p className="lf-none">{hits ? 'Nothing in this folder matches.' : 'Nothing here yet.'}</p> : null}
            </div>
          ) : (
            <>
              {loose.length && !hits ? (
                <section className={`lf-group lf-land${over === `loose:${lib.id}` ? ' is-over' : ''}`} aria-label="Folders" {...looseZone}>
                  <h2 className="lf-group-h"><span>Folders</span><span className="n">{loose.length}</span></h2>
                  <div className="lf-folders">{loose.map(card)}</div>
                </section>
              ) : null}
              {groups.map((g) => {
                const list = hits ? g.items.filter((i) => hits.has(i.id)) : g.items;
                if (hits && !list.length) return null;
                const subs = hits ? [] : inside.filter((f) => f.sectionId === g.id);
                return (
                  <section key={g.id} data-sec={g.id} className={`lf-group lf-land${over === `sec:${g.id}` ? ' is-over' : ''}`} aria-label={g.title} {...secZone(g)}>
                    <h2 className="lf-group-h">
                      {renaming === g.id ? (
                        <InlineTitle value={g.title} label="Section name" className="lb-sh-tin" onDone={(v) => { setRenaming(null); const t = v?.trim(); if (t && t !== g.title) actions.updateSection(lib.id, g.id, { title: t }); }} />
                      ) : <span onDoubleClick={studio ? () => setRenaming(g.id) : undefined} title={studio ? 'Double-click to rename' : undefined}>{g.title}</span>}
                      <span className="n">{list.length + subs.length}</span>
                      {studio ? (
                        <>
                          {/* every section takes the same things: it is a name, not a kind */}
                          <Menu
                            width={220}
                            items={[
                              { label: 'Upload', icon: 'upload', onSelect: () => pickFiles(g.id) },
                              { label: 'From Project', icon: 'render', onSelect: () => setAdding({ section: g.id }) },
                              { label: 'New folder', icon: 'folder', onSelect: () => setNaming({ section: g.id }) },
                              'sep', { header: 'New resource' },
                              ...(['character', 'style', 'voice', 'product', 'brand', 'skill'] as LibraryKind[]).map((k) => ({ label: k === 'brand' ? 'Brand item' : KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => make(k, g.id) })),
                            ]}
                            trigger={(t) => <button type="button" className="ib sm" aria-label={`Add to ${g.title}`} title={`Add to ${g.title}`} {...t}><Icon name="plus" /></button>}
                          />
                          <Menu
                            width={200}
                            items={[
                              { label: 'Rename', icon: 'text', onSelect: () => setRenaming(g.id) },
                              'sep',
                              { label: 'Delete section', icon: 'trash', danger: true, onSelect: () => removeGroup(g.id, g.title) },
                            ]}
                            trigger={(t) => <button type="button" className="ib sm" aria-label={`More for ${g.title}`} title="More" {...t}><Icon name="more" /></button>}
                          />
                        </>
                      ) : null}
                    </h2>
                    {subs.length ? <div className="lf-folders">{subs.map(card)}</div> : null}
                    {list.length ? <ThingGrid items={list} selectedId={itemId} showBy={team} onOpen={open} />
                      : subs.length ? null : <p className="lf-group-empty">Nothing here yet.</p>}
                  </section>
                );
              })}
              {empty ? <p className="lf-group-empty">This folder is empty.</p> : null}
              {hits && !hits.size ? <p className="lf-none">Nothing in this folder matches.</p> : null}
            </>
          )}
        </div>
      </div>
      {over === pageKey ? <div className="lf-dropframe" aria-hidden="true" /> : null}
      {studio ? <PickBar /> : null}
      {itemId ? <ItemPanel itemId={itemId} onClose={close} onOpen={open} /> : null}
      {making ? <MakeSheet making={making} onChange={setMaking} onDone={made} /> : null}
      {dialogs}
      <FromProjectDialog open={!!adding} onClose={() => setAdding(null)} libraryId={lib.id} sectionId={adding?.section} scope={scopeOf(lib)} />
      <NameFolder open={!!naming} scope={scopeOf(lib)} inside={lib.name} onClose={() => setNaming(null)} onCreate={newFolder} />
      {studio ? <ShareFolder lib={lib} open={sharing} onClose={() => setSharing(false)} /> : null}
      <input ref={filesIn} type="file" multiple hidden accept="image/*,video/*,audio/*" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void bringFiles(f, lib.id, filesTo.current); }} />
    </div>
  );
}

function Row({ it, group, current, onOpen, hands, state = '' }: { it: LibraryItem; group: string; current: boolean; onOpen: (id: string) => void; /** it can be picked and picked up */ hands?: boolean; state?: string }) {
  const s = useAppState();
  const who = sel.person(s, it.by);
  const src = faceOf(it);
  return (
    <button
      type="button" role="listitem" className={`lf-row${state}`} data-id={it.id} data-thing={it.id} aria-current={current ? 'true' : undefined}
      draggable={hands || undefined} onDragStart={hands ? (e) => carryThings(e, it.id) : undefined}
      onClick={(e) => { if (!hands || !pickClick(e, it.id)) onOpen(it.id); }}
    >
      <span className="lf-row-th">{src ? <img src={src} alt="" loading="lazy" /> : it.audio ? <Bars seed={it.id} n={9} /> : <Icon name={KIND_LABEL[it.kind].icon} size={18} />}</span>
      <b className="ellipsis">{it.name}</b>
      <span className="ellipsis">{it.renderId ? 'Render' : it.kind === 'file' ? fileMeta(it) : KIND_LABEL[it.kind].one}</span>
      <span className="ellipsis">{group}</span>
      <span className="lf-row-by"><Avatar person={who} size="xs" /><span className="ellipsis">{who.id === s.viewer.personId ? 'You' : who.short}</span></span>
      <span className="lf-row-when">{fmtAgo(it.updatedAt)}</span>
    </button>
  );
}

/** An old link to a thing (/library/item/:id): it opens in the folder it sits in. */
export function LibraryItemLink({ id }: { id: string }) {
  const s = useAppState();
  const it = sel.libraryItem(s, id);
  const placed = it?.libraryId && sel.libraryById(s, it.libraryId) ? it.libraryId : undefined;
  useEffect(() => {
    if (placed) navigate(routes.libraryItem(id, placed), { replace: true });
    else if (it) fileUnplaced(getState());
    else navigate(routes.library(), { replace: true });
  }, [id, placed, !!it]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="lf-wrap" aria-busy="true" />;
}
