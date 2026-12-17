/* A folder of the Library (prefix lf-).

   A folder holds anything, in sections. It opens three ways, and the same three words sit in the same corner in each:
   - Grid: the sections one under another, every thing a square with its name. The way to look through it.
   - List: one line a thing, with what it is, where it sits, who made it and when. The way to find one.
   - Board: the same sections as frames on a canvas, to arrange, compare, draw on and talk over (Library.tsx).
   What is chosen is remembered for that folder. A thing opens in the panel on the right in all three. */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import type { Library as Lib, LibraryItem, LibraryKind } from '@/data/types';
import { actions, fmtAgo, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, AvatarStack, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { InlineTitle, matches, PHONE, things, useMedia } from './bits';
import { SearchBox } from './Chrome';
import { oneWord } from './Create';
import { DeleteLibraryDialog, RenameLibraryDialog } from './Dialogs';
import { belowAll, storedRects } from './layout';
import { Library } from './Library';
import { fileUnplaced, forgetLibrary, itemsOf } from './model';
import { Bars, bringFiles, ItemPanel, MakeSheet, NewMenu, SPACE, startMaking, ThingGrid, type Making } from './parts';
import { faceOf, groupsOf, makersOf, rememberScope, scopeOf, setFolderView, useFolderView, type FolderView } from './space';
import { fileMeta } from './Tiles';
import './library.css';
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

/** Library / Team / the folder's name (which opens what can be done to the folder) */
export function FolderCrumb({ lib, glass, onRename, onDelete }: { lib: Lib; glass?: boolean; onRename: () => void; onDelete: () => void }) {
  const s = useAppState();
  const studio = s.viewer.role === 'studio';
  const scope = scopeOf(lib);
  const mine = scope === 'mine';
  const share = () => {
    actions.setLibraryOwner(lib.id, mine ? undefined : s.viewer.personId);
    rememberScope(mine ? 'team' : 'mine');
    toast(mine ? `${lib.name} is now the team’s` : `${lib.name} is now only yours`, { action: { label: 'Undo', run: () => { actions.setLibraryOwner(lib.id, mine ? s.viewer.personId : undefined); rememberScope(scope); } } });
  };
  return (
    <nav className={`lf-crumb${glass ? ' glass' : ''}`} aria-label="Where this is">
      <Link to={studio ? `${routes.library()}?in=${scope}` : routes.library()} title="Back to the Library"><Icon name="chevronLeft" size={15} />{studio ? SPACE[scope].name : 'Library'}</Link>
      <i aria-hidden="true">/</i>
      {studio ? (
        <Menu
          width={232}
          items={[
            { label: 'Rename', icon: 'text', onSelect: onRename },
            { label: mine ? 'Share with the team' : 'Make it only mine', icon: mine ? 'users' : 'lock', onSelect: share },
            'sep',
            { label: 'Delete folder…', icon: 'trash', danger: true, onSelect: onDelete },
          ]}
          trigger={(t) => <button type="button" {...t}><span className="ellipsis">{lib.name}</span><Icon name="chevronDown" size={13} /></button>}
        />
      ) : <button type="button" disabled><span className="ellipsis">{lib.name}</span></button>}
    </nav>
  );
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

  const count = s.library.filter((i) => i.libraryId === lib.id).length;
  const remove = () => {
    setDlg(null);
    const scope = scopeOf(lib);
    actions.deleteLibrary(lib.id);
    forgetLibrary(lib.id);
    navigate(`${routes.library()}?in=${scope}`, { replace: true });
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
  const [over, setOver] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const pushed = useRef(false);

  const open = (id: string) => { if (!itemId) pushed.current = true; navigate(routes.libraryItem(id, lib.id), { replace: !!itemId, keepScroll: true }); };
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
  };
  const removeGroup = (secId: string, title: string) => {
    const res = actions.removeSection(lib.id, secId);
    toast(res.items.length ? `Deleted ${title} and ${things(res.items.length)} in it` : `Deleted ${title}`, {
      action: { label: 'Undo', run: () => { if (res.section) actions.restoreSection(lib.id, res.section, res.items, res.index); } },
    });
  };
  const hasFiles = (e: DragEvent) => studio && [...e.dataTransfer.types].includes('Files');
  const drop = (secId?: string) => ({
    onDragOver: (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setOver(secId ?? '*'); } },
    onDragLeave: (e: DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOver(null); },
    onDrop: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(null); void bringFiles([...e.dataTransfer.files], lib.id, secId); },
  });

  const makers = makersOf(items);
  const shownItems = hits ? items.filter((i) => hits.has(i.id)) : items;

  return (
    <div className={`lf-wrap${itemId ? ' has-insp' : ''}`}>
      <div className="page lf lf-fpage" tabIndex={-1} {...drop()}>
        <header className="lf-top">
          {crumb}
          <span className="spacer" />
          {studio ? <NewMenu quiet onKind={(k) => make(k)} onFiles={(f) => void bringFiles(f, lib.id)} /> : null}
          <SearchBox q={q} onQ={setQ} inputRef={search} scope={lib.name} />
          {phone ? null : <FolderViews lib={lib.id} view={view} />}
        </header>
        <div className="lf-folder-in">
          <div className="lf-fhead">
            <h1>{lib.name}</h1>
            {lib.description ? <p>{lib.description}</p> : null}
            <div className="lf-fmeta">
              <Icon name={SPACE[team ? 'team' : 'mine'].icon} size={14} />
              <span>{!studio ? 'The studio’s' : team ? 'The team’s' : 'Only you'}</span>
              <span className="sp" aria-hidden="true" />
              <span>{things(items.length)}</span>
              {team && makers.length ? <><span className="sp" aria-hidden="true" /><AvatarStack ids={makers} max={5} size="xs" /></> : null}
              {hits ? <><span className="sp" aria-hidden="true" /><span>{hits.size} match “{term}”</span></> : null}
            </div>
          </div>

          {view === 'list' ? (
            <div className="lf-list" role="list">
              <div className="lf-row is-head" aria-hidden="true"><span /><span>Name</span><span>Kind</span><span>Section</span><span>Made by</span><span>Updated</span></div>
              {shownItems.map((it) => <Row key={it.id} it={it} group={lib.sections.find((x) => x.id === it.sectionId)?.title ?? ''} current={itemId === it.id} onOpen={open} />)}
              {!shownItems.length ? <p className="lf-none">{hits ? 'Nothing in this folder matches.' : 'Nothing here yet.'}</p> : null}
            </div>
          ) : (
            <>
              {groups.map((g) => {
                const list = hits ? g.items.filter((i) => hits.has(i.id)) : g.items;
                if (hits && !list.length) return null;
                const oneKind = g.kind !== 'custom' && g.kind !== 'file' ? g.kind : undefined;
                return (
                  <section key={g.id} className={`lf-group${over === g.id ? ' is-over' : ''}`} aria-label={g.title} {...drop(g.id)}>
                    <h2 className="lf-group-h">
                      {renaming === g.id ? (
                        <InlineTitle value={g.title} label="Section name" className="lb-sh-tin" onDone={(v) => { setRenaming(null); const t = v?.trim(); if (t && t !== g.title) actions.updateSection(lib.id, g.id, { title: t }); }} />
                      ) : <span onDoubleClick={studio ? () => setRenaming(g.id) : undefined}>{g.title}</span>}
                      <span className="n">{list.length}</span>
                      {studio ? (
                        <>
                          {oneKind ? (
                            <button type="button" className="ib sm" onClick={() => make(oneKind, g.id)} aria-label={`New ${oneWord(oneKind)}`} title={`New ${oneWord(oneKind)}`}><Icon name="plus" /></button>
                          ) : (
                            <Menu
                              width={200}
                              items={(['character', 'style', 'voice', 'product', 'brand', 'skill'] as LibraryKind[]).map((k) => ({ label: KIND_LABEL[k].one, icon: KIND_LABEL[k].icon, onSelect: () => make(k, g.id) }))}
                              trigger={(t) => <button type="button" className="ib sm" aria-label={`New in ${g.title}`} title="New" {...t}><Icon name="plus" /></button>}
                            />
                          )}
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
                    {list.length ? <ThingGrid items={list} selectedId={itemId} showBy={team} onOpen={open} /> : <p className="lf-group-empty">{studio ? 'Nothing here yet. Drop files here, or press + to make something.' : 'Nothing here yet.'}</p>}
                  </section>
                );
              })}
              {!groups.length ? <p className="lf-group-empty">{studio ? 'This folder is empty. Drop files anywhere on the page, or press New to make a character, a style, a voice or a product.' : 'This folder is empty.'}</p> : null}
              {hits && !hits.size ? <p className="lf-none">Nothing in this folder matches.</p> : null}
              {studio && !hits ? <button type="button" className="btn sm ghost lf-addgroup" onClick={addGroup}><Icon name="plus" size={15} />New section</button> : null}
            </>
          )}
        </div>
      </div>
      {itemId ? <ItemPanel itemId={itemId} onClose={close} /> : null}
      {making ? <MakeSheet making={making} onChange={setMaking} onDone={made} /> : null}
      {dialogs}
    </div>
  );
}

function Row({ it, group, current, onOpen }: { it: LibraryItem; group: string; current: boolean; onOpen: (id: string) => void }) {
  const s = useAppState();
  const who = sel.person(s, it.by);
  const src = faceOf(it);
  return (
    <button type="button" role="listitem" className="lf-row" data-id={it.id} aria-current={current ? 'true' : undefined} onClick={() => onOpen(it.id)}>
      <span className="lf-row-th">{src ? <img src={src} alt="" loading="lazy" /> : it.audio ? <Bars seed={it.id} n={9} /> : <Icon name={KIND_LABEL[it.kind].icon} size={18} />}</span>
      <b className="ellipsis">{it.name}</b>
      <span className="ellipsis">{it.kind === 'file' ? fileMeta(it) : KIND_LABEL[it.kind].one}</span>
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
