/* Storage's front page (prefix lf-).

   Storage is where everything is kept: folders, files, footage, renders. Someone comes to find a thing, to put
   things away, or to take something that is used again and again. So the page is a place of folders and files,
   and it answers in the order people ask:
   - Whose? Two words at the top, Personal and Team. Team is what the whole studio shares; Personal is what only
     this person sees.
   - Where? Folders, drawn as folders, each showing what is inside through its cover. The first one is always
     Library: the folder Storage comes with, for what is used again in any project (Characters, Styles, Voices,
     Products, Skills, Other). It opens like any folder, onto six folders. The folders people make follow it,
     under the sections they named.
   - What is new? The newest files from the projects, and the way to all of them.
   One field looks through everything. One button, New, adds what a place can take (a folder, files, a render, a
   section); files dropped anywhere on the page are kept too.
   A kind's own page (/storage/library/character) is the same page with one kind in it. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from 'react';
import type { Library, LibraryItem, LibraryKind } from '@/data/types';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Dialog, Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { find, useAssets } from './assets';
import { matches, things } from './bits';
import { Face } from './Browser';
import { oneWord } from './Create';
import { carryFolder, isInside, moveThings, nestFolder, PickBar, sectionFolder, useCarry, useOver, usePicked, usePicking, zone } from './dnd';
import { fileUnplaced, unplaced } from './model';
import { FromProjectDialog } from './FromProject';
import { useCampaignLine } from './ads';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { AddMenu, bringFiles, ItemPanel, keepFiles, MakeSheet, NewMenu, NewTile, PeekSheet, SPACE, startMaking, ThingGrid, type Making } from './parts';
import { deepItems, everyFolderIn, faceOf, foldersIn, holds, peekOf, rememberScope, SHELVES, spaceKey, thingsIn, useScope, type Peek, type Scope } from './space';
import { InlineTitle } from './bits';
import './library.css';
import { SHELF_KINDS, shelfName } from './browse';
import './browser.css';
import '@/ui/folder.css';
import { SharePeopleDialog } from '@/screens/share/People';
import './front.css';

/** the kinds a search answer is grouped by, in this order */
const ORDER: LibraryKind[] = ['character', 'style', 'voice', 'product', 'brand', 'skill', 'file'];


export function LibraryFront({ kind, shelf }: { kind?: LibraryKind; shelf?: boolean }) {
  const s = useAppState();
  const { query } = useLocation();
  const [chosen, setScope] = useScope();
  const studio = s.viewer.role === 'studio';
  // a client has one Library, the one the studio keeps for them
  const scope: Scope = studio ? chosen : 'team';
  const me = s.viewer.personId;
  const ws = sel.workspace(s);

  /* things saved from projects, AVA or Claude without a place get one (the team's first folder, the group of their kind) */
  const orphans = useMemo(() => unplaced(s).length, [s.library, s.libraries, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (orphans) fileUnplaced(getState()); }, [orphans]);

  const folders = useMemo(() => foldersIn(s, scope), [s.libraries, s.workspaceId, me, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = useMemo(() => thingsIn(s, scope), [s.library, s.libraries, s.workspaceId, me, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const assets = useAssets();

  const by = scope === 'team' ? query.get('by') : null;
  const itemId = query.get('item') ?? undefined;
  const [q, setQ] = useState('');
  const term = q.trim();
  const finding = !!term || !!by;
  const shown = useMemo(() => all.filter((i) => (!kind || i.kind === kind) && (!by || i.by === by) && (!term || matches(i, term))), [all, kind, by, term]);

  const [making, setMaking] = useState<Making | null>(null);
  /** New folder says where: the top of the space, or one of its sections */
  const [naming, setNaming] = useState<{ section?: string } | null>(null);
  const [adding, setAdding] = useState(false);
  /** the folder whose Share window is open */
  const [sharing, setSharing] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const key = spaceKey(s, scope);
  const sections = s.spaceSections?.[key] ?? [];
  const field = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const overKey = useOver()?.key;
  const anyPicked = usePicked().size > 0;
  usePicking(page, studio);

  /* "/" or a letter typed on the page is a word for the field */
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.menu, [role="dialog"], .cmdk, .lb-make')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (el && el !== document.body && !page.current?.contains(el)) return;
      if (e.key === '/' || (e.key.length === 1 && /\S/.test(e.key))) {
        if (e.key === '/') e.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  /* ---------- opening, making, bringing in ---------- */

  const open = (id: string) => setQuery({ item: id }, { push: !itemId });
  const close = () => setQuery({ item: null });

  /** where a new thing goes when nobody said: the team's folder that already has its kind, or one's own sketchbook */
  const home = (k: LibraryKind): string => {
    if (scope === 'mine') return actions.myLibrary();
    const have = folders.find((l) => l.sections.some((x) => x.kind === k)) ?? folders.find((l) => l.sections.some((x) => x.kind === 'custom')) ?? folders[0];
    return have?.id ?? actions.createLibrary(`${ws.name} library`);
  };
  const make = (k: LibraryKind) => { if (itemId) close(); setMaking(startMaking(k, home(k))); };
  const made = (id: string, libId: string) => {
    const it = sel.libraryItem(getState(), id);
    const lib = sel.libraryById(getState(), libId);
    if (!it || !lib) return;
    toast(`${it.name} is in ${lib.name}`, { action: { label: 'Open folder', run: () => navigate(routes.libraryItem(id, libId)) } });
    // the new thing is shown at once, first among its kind, in the space it went to
    const there: Scope = lib.ownerId ? 'mine' : 'team';
    rememberScope(there);
    if (kind === it.kind) { if (there !== scope) setScope(there); return; }
    if (SHELVES.includes(it.kind)) navigate(`${routes.library(it.kind)}?in=${there}`);
    else navigate(routes.libraryItem(id, libId));
  };
  const upload = (files: File[], to?: string) => { if (to) void bringFiles(files, to); else keepFiles(files, scope); };
  const newFolder = (name: string) => {
    const id = actions.createLibrary(name, undefined, { sectionId: naming?.section });
    if (scope === 'mine') { actions.setLibraryOwner(id, me); if (naming?.section) actions.moveLibrary(id, naming.section); }
    setNaming(null);
    navigate(routes.library(id));
  };
  const newSection = () => {
    const id = actions.addSpaceSection(key, 'New section');
    setRenaming(id);
    requestAnimationFrame(() => document.querySelector(`.lf [data-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  const removeSection = (id: string, title: string) => {
    const d = actions.removeSpaceSection(key, id);
    if (d) toast(d.folders.length ? `Removed ${title}. Its folders are still here.` : `Removed ${title}`, { action: { label: 'Undo', run: () => actions.restoreSpaceSection(key, d) } });
  };
  /** a folder's cover, with where it can be put */
  const card = (l: Library) => (
    <FolderCard
      key={l.id} lib={l} items={deepItems(s, l.id)} team={scope === 'team'} onFiles={studio ? (f) => upload(f, l.id) : undefined}
      menu={studio ? [
        { label: 'Open', icon: 'folder', onSelect: () => navigate(routes.library(l.id)) },
        { label: 'Share', icon: 'share', onSelect: () => setSharing(l.id) },
        ...(sections.length ? ['sep' as const, { header: 'Put under' }] : []),
        ...sections.map((x) => ({ label: x.title, checked: l.sectionId === x.id, onSelect: () => actions.moveLibrary(l.id, x.id) })),
        ...(l.sectionId && sections.some((x) => x.id === l.sectionId) ? [{ label: 'No section', onSelect: () => actions.moveLibrary(l.id, undefined) }] : []),
      ] : undefined}
    />
  );

  /* ---------- what the page shows ---------- */

  const count = (k: LibraryKind) => all.filter((i) => i.kind === k);
  const files = useMemo(() => {
    const own = assets.filter((a) => a.made !== 'Saved' && (scope === 'team' || a.by === me));
    return term ? find(own, { q: term, type: 'all', project: '', when: 'any' }) : own;
  }, [assets, scope, me, term]);
  const hitFolders = term && !kind ? everyFolderIn(s, scope).filter((l) => l.name.toLowerCase().includes(term.toLowerCase())) : [];
  const K = kind ? KIND_LABEL[kind] : null;
  const person = by ? sel.person(s, by) : null;

  const kindName = kind ? shelfName(kind) : '';
  const seek = kind ? (kind === 'brand' ? 'Search other resources' : `Search ${kindName.toLowerCase()}`) : shelf ? 'Search Library' : 'Search Storage';
  const head = (
    <header className="lf-head">
      {/* the path: Storage, then the folder it comes with, then one kind in it */}
      {kind || shelf ? (
        <nav className="lf-path" aria-label="Where this is">
          <Link to={`${routes.library()}?in=${scope}`} className="lf-path-top">Storage</Link>
          {kind ? <><Link to={`/library/shelf?in=${scope}`}>Library</Link><i aria-hidden="true">/</i><h1>{kindName}</h1></> : <h1>Library</h1>}
        </nav>
      ) : <h1 className="place-title">Storage</h1>}
      {studio ? <div className="lf-spaces" role="group" aria-label="Whose">
        {(['mine', 'team'] as Scope[]).map((v) => <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)} title={SPACE[v].who}>{SPACE[v].name}</button>)}
      </div> : null}
      <span className="spacer" />
      <label className="lf-search">
        <Icon name="search" size={16} />
        <input
          ref={field} type="search" value={q} spellCheck={false} autoComplete="off" enterKeyHint="search"
          placeholder={seek} aria-label={seek}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (q) setQ(''); else e.currentTarget.blur(); } }}
        />
        {q ? <button type="button" className="lf-search-x" onClick={() => { setQ(''); field.current?.focus(); }} aria-label="Clear the search"><Icon name="close" size={13} /></button> : <kbd aria-hidden="true">/</kbd>}
      </label>
      {/* one button adds what this place takes. On a kind's own page it says what it makes, and makes it */}
      {!studio ? null
        : kind === 'file' ? <><button type="button" className="btn ink sm place-new" onClick={() => pick.current?.click()}><Icon name="upload" size={15} />Upload</button><input ref={pick} type="file" multiple hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) upload(f); }} /></>
        : kind ? <button type="button" className="btn ink sm place-new" onClick={() => make(kind)}><Icon name="plus" size={15} />New {oneWord(kind)}</button>
        : shelf ? <NewMenu onKind={make} />
        : <AddMenu onFolder={() => setNaming({})} onFiles={(f) => upload(f)} onRender={() => setAdding(true)} onSection={newSection} />}
    </header>
  );

  let body;
  if (kind) {
    body = (
      <section className="lf-sec">
        {finding ? <Found n={shown.length} term={term} person={person?.id === me ? 'you' : person?.short} onClear={() => { setQ(''); setQuery({ by: null }); }} /> : null}
        {shown.length || (studio && !finding && kind !== 'file') ? (
          <ThingGrid
            items={shown} selectedId={itemId} showBy={scope === 'team'} onOpen={open}
            lead={studio && !finding && kind !== 'file' ? <NewTile label={`New ${oneWord(kind)}`} onClick={() => make(kind)} /> : undefined}
          />
        ) : <p className="lf-none">{finding ? 'Nothing matches.' : kind === 'file' ? 'Nothing here yet.' : `No ${K!.many.toLowerCase()} here yet.`}</p>}
      </section>
    );
  } else if (finding) {
    const groups = ORDER.map((k) => ({ k, items: shown.filter((i) => i.kind === k) })).filter((g) => g.items.length);
    body = (
      <>
        <Found n={shown.length} term={term} person={person?.id === me ? 'you' : person?.short} onClear={() => { setQ(''); setQuery({ by: null }); }} />
        {hitFolders.length ? (
          <section className="lf-sec">
            <h2 className="lf-h">Folders</h2>
            <div className="lf-folders">{hitFolders.map((l) => <FolderCard key={l.id} lib={l} items={deepItems(s, l.id)} team={scope === 'team'} />)}</div>
          </section>
        ) : null}
        {groups.map((g) => (
          <section key={g.k} className="lf-sec">
            <h2 className="lf-h">{KIND_LABEL[g.k].many}<span className="n">{g.items.length}</span></h2>
            <ThingGrid items={g.items} selectedId={itemId} showBy={scope === 'team'} onOpen={open} />
          </section>
        ))}
        {term && files.length ? (
          <section className="lf-sec">
            <h2 className="lf-h">From projects<span className="n">{files.length.toLocaleString()}</span><Link className="lf-all" to={`/library/files?q=${encodeURIComponent(term)}`}>See all<Icon name="arrowRight" size={14} /></Link></h2>
            <FileStrip files={files.slice(0, 16)} />
          </section>
        ) : null}
        {!groups.length && !hitFolders.length && !(term && files.length) ? <p className="lf-none">Nothing matches.</p> : null}
      </>
    );
  } else if (shelf) {
    /* Library: the one folder Storage comes with. What can be used again in any project, as six folders. A picture
       stands in one folder only, so the six do not show the same faces. */
    const used = new Set<string>();
    body = (
      <section className="lf-sec" aria-label="Library">
        <div className="lf-folders">
          {SHELF_KINDS.map((k) => {
            const items = count(k);
            const peek: Peek[] = [];
            for (const i of items) { const src = faceOf(i); if (src && !used.has(src) && peek.length < 3) { used.add(src); peek.push({ id: i.id, kind: i.kind, src, name: i.name }); } }
            if (!peek.length) items.slice(0, 3).forEach((i) => peek.push({ id: i.id, kind: i.kind, src: undefined, name: i.name }));
            return <KindFolder key={k} kind={k} n={items.length} peek={peek} scope={scope} onNew={studio ? () => make(k) : undefined} />;
          })}
        </div>
      </section>
    );
  } else {
    const inShelf = SHELF_KINDS.flatMap((k) => count(k));
    const shelfPeek = (['character', 'style', 'product'] as LibraryKind[]).map((k) => inShelf.find((i) => i.kind === k && faceOf(i))).filter((i): i is LibraryItem => !!i).map((i): Peek => ({ id: i.id, kind: i.kind, src: faceOf(i), name: i.name }));
    const shelfCard = (
      <Link key="shelf" to={`/library/shelf?in=${scope}`} className={`lf-folder is-shelf n${shelfPeek.length}`} aria-label={`Library, ${things(inShelf.length)}`}>
        <span className="lf-folder-back" aria-hidden="true" />
        <span className="lf-sheets" aria-hidden="true">{shelfPeek.map((p, i) => <PeekSheet key={p.id} p={p} style={{ '--i': i } as CSSProperties} />)}</span>
        <span className="lf-folder-front">
          <b className="ellipsis">Library</b>
          <span className="lf-folder-m ellipsis">{inShelf.length ? holds(inShelf, 2) : 'Empty'}</span>
        </span>
      </Link>
    );
    body = (
      <>
        {(() => {
          const loose = folders.filter((l) => !l.sectionId || !sections.some((x) => x.id === l.sectionId));
          return (
            <>
              <section
                className={`lf-sec lf-land${overKey === `floose:${key}` ? ' is-over' : ''}`} aria-label="Folders"
                {...(studio ? zone(`floose:${key}`, {
                  label: 'Folders',
                  folder: (id) => sectionFolder(id, undefined),
                  refuse: (c) => c.what !== 'folder' || !sel.libraryById(getState(), c.id)?.sectionId,
                  hint: () => 'Remove from its section',
                }) : null)}
              >
                <div className="lf-folders">{shelfCard}{loose.map(card)}</div>
              </section>
              {sections.map((sec) => {
                const list = folders.filter((l) => l.sectionId === sec.id);
                return (
                  <section
                    key={sec.id} data-sec={sec.id} className={`lf-sec lf-group lf-land${overKey === `ssec:${sec.id}` ? ' is-over' : ''}`}
                    {...(studio ? zone(`ssec:${sec.id}`, {
                      label: sec.title,
                      folder: (id) => sectionFolder(id, sec.id, sec.title),
                      refuse: (c) => c.what !== 'folder' || sel.libraryById(getState(), c.id)?.sectionId === sec.id,
                    }) : null)}
                  >
                    <h2 className="lf-group-h">
                      {renaming === sec.id ? (
                        <InlineTitle value={sec.title} label="Section name" className="lb-sh-tin" onDone={(v) => { setRenaming(null); const x = v?.trim(); if (x && x !== sec.title) actions.renameSpaceSection(key, sec.id, x); }} />
                      ) : <span onDoubleClick={studio ? () => setRenaming(sec.id) : undefined} title={studio ? 'Double-click to rename' : undefined}>{sec.title}</span>}
                      <span className="n">{list.length}</span>
                      {studio ? (
                        <>
                          <button type="button" className="ib sm" onClick={() => setNaming({ section: sec.id })} aria-label={`New folder in ${sec.title}`} title={`New folder in ${sec.title}`}><Icon name="plus" /></button>
                          <Menu
                            width={200}
                            items={[
                              { label: 'Rename', icon: 'text', onSelect: () => setRenaming(sec.id) },
                              'sep',
                              { label: 'Remove section', icon: 'trash', danger: true, onSelect: () => removeSection(sec.id, sec.title) },
                            ]}
                            trigger={(x) => <button type="button" className="ib sm" aria-label={`More for ${sec.title}`} title="More" {...x}><Icon name="more" /></button>}
                          />
                        </>
                      ) : null}
                    </h2>
                    {list.length ? <div className="lf-folders">{list.map(card)}</div> : <p className="lf-group-empty">Nothing here yet.</p>}
                  </section>
                );
              })}
            </>
          );
        })()}
        {files.length ? (
          <section className="lf-sec">
            <h2 className="lf-h">{scope === 'team' ? 'Recent files' : 'Your recent files'}<Link className="lf-all" to="/library/files">All {assets.length.toLocaleString()}<Icon name="arrowRight" size={14} /></Link></h2>
            <FileStrip files={files.slice(0, 16)} />
          </section>
        ) : null}
      </>
    );
  }

  return (
    <div className={`lf-wrap${itemId ? ' has-insp' : ''}`}>
      <div
        className={`page lf${anyPicked ? ' has-picked' : ''}`} ref={page} tabIndex={-1}
        // files dropped anywhere on the Library are kept: in Unsorted for the team, in one's own sketchbook otherwise
        {...(studio && !kind ? zone(`front:${key}`, { label: scope === 'mine' ? 'your Personal storage' : 'Storage, in Unsorted', files: (f) => upload(f) }) : null)}
      >
        <div className="lf-in">
          {head}
          {body}
        </div>
      </div>
      {overKey === `front:${key}` ? <div className="lf-dropframe" aria-hidden="true" /> : null}
      {studio ? <PickBar /> : null}
      {itemId ? <ItemPanel itemId={itemId} onClose={close} onOpen={open} /> : null}
      {making ? <MakeSheet making={making} onChange={setMaking} onDone={made} /> : null}
      <NameFolder open={!!naming} scope={scope} inside={naming?.section ? sections.find((x) => x.id === naming.section)?.title : undefined} onClose={() => setNaming(null)} onCreate={newFolder} />
      <FromProjectDialog open={adding} onClose={() => setAdding(false)} scope={scope} />
      {sharing ? <SharePeopleDialog target={{ kind: 'library', id: sharing }} open onClose={() => setSharing(null)} onTeam={(r) => setScope(r === null ? 'mine' : 'team')} /> : null}
    </div>
  );
}

/* ---------- what a search or a person leaves ---------- */

function Found({ n, term, person, onClear }: { n: number; term: string; person?: string; onClear: () => void }) {
  const what = [term ? `${n === 1 ? 'matches' : 'match'} “${term}”` : '', person ? `made by ${person}` : ''].filter(Boolean).join(', ');
  return (
    <p className="lf-found" role="status">
      <span>{things(n)} {what}</span>
      <button type="button" onClick={onClear}>Clear</button>
    </p>
  );
}

/* ---------- a kind inside Library: a folder like every other, with its own things standing in it ---------- */

function KindFolder({ kind, n, peek, scope, onNew }: { kind: LibraryKind; n: number; peek: Peek[]; scope: Scope; onNew?: () => void }) {
  const name = shelfName(kind);
  return (
    <div className="lf-fw">
      <Link to={`${routes.library(kind)}?in=${scope}`} className={`lf-folder n${peek.length}`} aria-label={`${name}, ${things(n)}`}>
        <span className="lf-folder-back" aria-hidden="true" />
        <span className="lf-sheets" aria-hidden="true">{peek.map((p, i) => <PeekSheet key={p.id} p={p} style={{ '--i': i } as CSSProperties} />)}</span>
        <span className="lf-folder-front">
          <b className="ellipsis">{name}</b>
          <span className="lf-folder-m ellipsis">{n ? things(n) : 'Empty'}</span>
        </span>
      </Link>
      {onNew ? <button type="button" className="lf-more" onClick={onNew} aria-label={`New ${oneWord(kind)}`} title={`New ${oneWord(kind)}`}><Icon name="plus" size={15} /></button> : null}
    </div>
  );
}

/* ---------- a folder: what is inside shows through its cover ---------- */

export function FolderCard({ lib, items, team, onFiles, menu }: { lib: Library; items: LibraryItem[]; team: boolean; onFiles?: (files: File[]) => void; menu?: Parameters<typeof Menu>[0]['items'] }) {
  const peek = useMemo(() => peekOf(lib, items, 3), [lib, items]);
  const key = `fold:${lib.id}`;
  const over = useOver()?.key === key;
  const carry = useCarry();
  const follows = (lib.syncProjectIds ?? []).length > 0;
  // a folder that runs as a campaign says where the campaign stands
  const ad = useCampaignLine(lib.id);
  // a folder takes files, things and other folders dropped on it, and is itself picked up and put somewhere else
  const hands = onFiles ? {
    ...zone(key, {
      label: lib.name,
      files: onFiles,
      things: (ids) => moveThings(ids, lib.id),
      folder: (id) => nestFolder(id, lib.id),
      refuse: (c) => (c.what === 'folder'
        ? isInside(lib.id, c.id) || sel.libraryById(getState(), c.id)?.parentId === lib.id
        : c.ids.every((id) => sel.libraryItem(getState(), id)?.libraryId === lib.id)),
    }),
    draggable: true,
    onDragStart: (e: DragEvent) => carryFolder(e, lib.id),
  } : null;
  const cover = (
    <Link
      to={routes.library(lib.id)}
      className={`lf-folder n${peek.length}${over ? ' is-over' : ''}${carry?.what === 'folder' && carry.id === lib.id ? ' is-carried' : ''}`}
      data-id={lib.id}
      aria-label={`${lib.name}, ${things(items.length)}`}
      {...hands}
    >
      <span className="lf-folder-back" aria-hidden="true" />
      <span className="lf-sheets" aria-hidden="true">
        {peek.map((p, i) => <PeekSheet key={p.id} p={p} style={{ '--i': i } as CSSProperties} />)}
      </span>
      <span className="lf-folder-front">
        <b className="ellipsis">{lib.name}</b>
        <span className="lf-folder-m ellipsis">{over ? 'Drop to put it here' : ad ? ad.text : items.length ? holds(items, 2) : 'Empty'}</span>
        {ad ? <span className="lf-folder-by" title={ad.waiting ? 'Runs as ads on Meta. Something is waiting for you.' : 'Runs as ads on Meta'}><IntegrationMark id="meta" size={14} />{ad.waiting ? <i className="lf-ads-dot" /> : null}</span>
          : follows ? <span className="lf-folder-by" title="Synced with a project"><Icon name="link" size={13} /></span>
          : team ? null : <span className="lf-folder-by"><Icon name="lock" size={13} /></span>}
      </span>
    </Link>
  );
  if (!menu?.length) return cover;
  return (
    <div className="lf-fw">
      {cover}
      <Menu align="end" width={220} items={menu} trigger={(t) => <button type="button" className="lf-more" aria-label={`More for ${lib.name}`} title="More" {...t}><Icon name="more" size={15} /></button>} />
    </div>
  );
}

/* ---------- the newest files from the projects, one row ---------- */

function FileStrip({ files }: { files: ReturnType<typeof useAssets> }) {
  return (
    <div className="lbb-grid lf-strip">
      {files.map((a) => (
        <div key={a.id} className={`lbb-t t-${a.type}`} style={{ '--ar': a.ar } as CSSProperties}>
          <Link className="lbb-t-a" to={`/library/files?a=${encodeURIComponent(a.id)}`} aria-label={`${a.name}.${a.ext}, ${a.project}`}>
            <Face a={a} />
            {a.type === 'video' || a.type === 'image' ? <span className="lbb-t-cap"><span className="ellipsis">{a.name}</span></span> : null}
          </Link>
        </div>
      ))}
    </div>
  );
}

/* ---------- a new folder: one field ---------- */

export function NameFolder({ open, scope, inside, onClose, onCreate }: { open: boolean; scope: Scope; /** the folder or section it will sit in */ inside?: string; onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setName(''); const t = window.setTimeout(() => ref.current?.focus(), 30); return () => window.clearTimeout(t); } }, [open]);
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) onCreate(name.trim()); };
  return (
    <Dialog open={open} onClose={onClose} title="New folder" width={420} footer={<button type="submit" form="place-newfolder" className="btn ink" disabled={!name.trim()}>Create</button>}>
      <form id="place-newfolder" className="lf-nf" onSubmit={submit}>
        <input ref={ref} className="input" value={name} maxLength={60} autoComplete="off" placeholder="Name" aria-label="Folder name" onChange={(e) => setName(e.target.value)} />
        <p><Icon name={SPACE[scope].icon} size={14} />{scope === 'team' ? 'Team' : 'Personal'}{inside ? ` · ${inside}` : ''}</p>
      </form>
    </Dialog>
  );
}
