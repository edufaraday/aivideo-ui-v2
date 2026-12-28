/* The Library's front page (prefix lf-).

   Someone comes here to find a character, to make a new one, to see what a teammate made, or to put things away
   for later. So the page answers three questions in the order they are asked:
   - Whose? Two words at the top, Personal and Team, and nothing else. Team is what the whole studio shares;
     Personal is what only this person sees.
   - What kind? Characters, Styles, Voices and Products: each gathers its things from every folder of the space,
     shows a few of them on its face, and makes a new one from its own corner.
   - Where? Folders, which hold anything (resources, plain files, renders from the projects, other folders). A
     folder shows what is inside it through its cover. Sections are names the folders sit under: any name, made,
     renamed and removed here. The top of a space is filled like a folder is, with the same four things in the
     same row: New section, New folder, Upload, Add render.
   Under them, the newest files from the projects, and the way to all of them. One field looks through everything.
   A kind's own page (/library/character) is the same page with one kind in it. */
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
import { AddRenderDialog } from './AddRender';
import { useCampaignLine } from './ads';
import { IntegrationMark } from '@/ui/IntegrationMark';
import { Bars, bringFiles, FolderActions, ItemPanel, keepFiles, MakeSheet, NewMenu, NewTile, PeekSheet, SPACE, startMaking, ThingGrid, type Making } from './parts';
import { deepItems, everyFolderIn, faceOf, foldersIn, holds, peekOf, rememberScope, SHELVES, spaceKey, thingsIn, useScope, type Scope } from './space';
import { InlineTitle } from './bits';
import './library.css';
import './browser.css';
import '@/ui/folder.css';
import './front.css';

/** the kinds a search answer is grouped by, in this order */
const ORDER: LibraryKind[] = ['character', 'style', 'voice', 'product', 'brand', 'skill', 'file'];

/** what the predefined Library folder holds, in its order */
const SHELF_KINDS: LibraryKind[] = [...SHELVES, 'skill', 'file'];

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
  const [renaming, setRenaming] = useState<string | null>(null);
  const key = spaceKey(s, scope);
  const sections = s.spaceSections?.[key] ?? [];
  const field = useRef<HTMLInputElement>(null);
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
      menu={studio && sections.length ? [
        { label: 'Open', icon: 'folder', onSelect: () => navigate(routes.library(l.id)) },
        'sep', { header: 'Put under' },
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

  const head = (
    <header className="lf-head">
      {kind ? <Link to={`/library/shelf?in=${scope}`} className="ib lf-back" aria-label="Back to Library" title="Library"><Icon name="chevronLeft" /></Link> : shelf ? <Link to={`${routes.library()}?in=${scope}`} className="ib lf-back" aria-label="Back to Storage" title="Storage"><Icon name="chevronLeft" /></Link> : null}
      <h1 className="lf-title">{K ? (kind === 'file' ? 'Other' : K.many) : shelf ? 'Library' : 'Storage'}</h1>
      {studio ? <div className="lf-spaces" role="group" aria-label="Whose library">
        {(['mine', 'team'] as Scope[]).map((v) => <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)} title={SPACE[v].who}>{SPACE[v].name}</button>)}
      </div> : null}
      <span className="spacer" />
      <label className="lf-search">
        <Icon name="search" size={16} />
        <input
          ref={field} type="search" value={q} spellCheck={false} autoComplete="off" enterKeyHint="search"
          placeholder={K ? `Search ${K.many.toLowerCase()}` : 'Search the library'} aria-label={K ? `Search ${K.many.toLowerCase()}` : 'Search the library'}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (q) setQ(''); else e.currentTarget.blur(); } }}
        />
        {q ? <button type="button" className="lf-search-x" onClick={() => { setQ(''); field.current?.focus(); }} aria-label="Clear the search"><Icon name="close" size={13} /></button> : <kbd aria-hidden="true">/</kbd>}
      </label>
      {/* on a kind's own page the button says what it makes, and makes it: no menu in between */}
      {studio && kind ? <button type="button" className="btn ink sm lf-new" onClick={() => make(kind)}><Icon name="plus" size={15} />New {oneWord(kind)}</button> : null}
    </header>
  );

  let body;
  if (kind) {
    body = (
      <section className="lf-sec">
        {finding ? <Found n={shown.length} term={term} person={person?.id === me ? 'you' : person?.short} onClear={() => { setQ(''); setQuery({ by: null }); }} /> : null}
        {shown.length || (studio && !finding) ? (
          <ThingGrid
            items={shown} selectedId={itemId} showBy={scope === 'team'} onOpen={open}
            lead={studio && !finding ? <NewTile label={`New ${oneWord(kind)}`} onClick={() => make(kind)} /> : undefined}
          />
        ) : <p className="lf-none">{finding ? 'Nothing matches.' : `No ${K!.many.toLowerCase()} here yet.`}</p>}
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
    /* Library: the one folder Storage comes with. What can be used again in any project, by kind. */
    body = (
      <section className="lf-sec" aria-label="Kinds">
        <div className="lf-kinds is-shelf">
          {SHELF_KINDS.map((k) => <KindCard key={k} kind={k} items={count(k)} scope={scope} studio={studio} onNew={() => make(k)} />)}
        </div>
      </section>
    );
  } else {
    const inShelf = SHELF_KINDS.flatMap((k) => count(k));
    const faces = inShelf.map(faceOf).filter((x): x is string => !!x).slice(0, 5);
    body = (
      <>
        <section className="lf-sec" aria-label="Library">
          <Link to={`/library/shelf?in=${scope}`} className="lf-shelf" aria-label={`Library, ${inShelf.length} resources`}>
            <span className="lf-shelf-tab" aria-hidden="true" />
            <span className="lf-shelf-b">
              <b>Library</b>
              <span>{SHELF_KINDS.filter((k) => count(k).length).map((k) => `${k === 'file' ? 'Other' : KIND_LABEL[k].many} ${count(k).length}`).join(' · ')}</span>
            </span>
            <span className="lf-shelf-pv" aria-hidden="true">{faces.map((src, i) => <img key={src + i} src={src} alt="" loading="lazy" draggable={false} />)}</span>
          </Link>
        </section>
        {studio ? (
          <FolderActions onSection={newSection} onFolder={() => setNaming({})} onFiles={(f) => upload(f)} onRender={() => setAdding(true)}>
            <NewMenu quiet label="New resource" onKind={make} />
          </FolderActions>
        ) : null}
        {(() => {
          const loose = folders.filter((l) => !l.sectionId || !sections.some((x) => x.id === l.sectionId));
          return (
            <>
              {loose.length || !sections.length ? (
                <section
                  className={`lf-sec lf-land${overKey === `floose:${key}` ? ' is-over' : ''}`}
                  {...(studio ? zone(`floose:${key}`, {
                    label: 'Folders',
                    folder: (id) => sectionFolder(id, undefined),
                    refuse: (c) => c.what !== 'folder' || !sel.libraryById(getState(), c.id)?.sectionId,
                    hint: () => 'Remove from its section',
                  }) : null)}
                >
                  <h2 className="lf-h">Folders{loose.length ? <span className="n">{loose.length}</span> : null}</h2>
                  {loose.length ? <div className="lf-folders">{loose.map(card)}</div> : <p className="lf-group-empty">No folders yet.</p>}
                </section>
              ) : null}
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
            <h2 className="lf-h">{scope === 'team' ? 'Latest from projects' : 'Files you added to projects'}<Link className="lf-all" to="/library/files">All {assets.length.toLocaleString()} files<Icon name="arrowRight" size={14} /></Link></h2>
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
        {...(studio && !kind ? zone(`front:${key}`, { label: scope === 'mine' ? 'your Personal library' : 'the Library, in Unsorted', files: (f) => upload(f) }) : null)}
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
      <AddRenderDialog open={adding} onClose={() => setAdding(false)} scope={scope} />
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

/* ---------- a kind: its name, how many, and a few of them on its face ---------- */

function KindCard({ kind, items, scope, studio, onNew }: { kind: LibraryKind; items: LibraryItem[]; scope: Scope; studio: boolean; onNew: () => void }) {
  const K = KIND_LABEL[kind];
  const pics = items.map(faceOf).filter((x): x is string => !!x);
  let face;
  if (!items.length) face = <span className="lf-kind-none"><Icon name={K.icon} size={26} /></span>;
  else if (kind === 'voice') face = <span className="lf-kind-waves">{items.slice(0, 3).map((i) => <span key={i.id}><i className="lf-dot" /><b className="ellipsis">{i.name}</b><Bars seed={i.id} n={18} /></span>)}</span>;
  else if (kind === 'style') face = <span className={`lf-kind-mosaic n${Math.min(4, pics.length)}`}>{pics.slice(0, 4).map((src, i) => <img key={src + i} src={src} alt="" loading="lazy" draggable={false} />)}</span>;
  else face = <span className={`lf-kind-row n${Math.min(3, pics.length)}`}>{pics.slice(0, 3).map((src, i) => <img key={src + i} src={src} alt="" loading="lazy" draggable={false} />)}</span>;
  return (
    <div className={`lf-kind k-${kind}${items.length ? '' : ' is-empty'}`}>
      <Link to={`${routes.library(kind)}?in=${scope}`} className="lf-kind-a" aria-label={`${K.many}, ${items.length}`}>
        <span className="lf-kind-pv" aria-hidden="true">{face}</span>
        <span className="lf-kind-t"><b>{kind === 'file' ? 'Other' : K.many}</b><span className="n">{items.length || ''}</span></span>
      </Link>
      {studio ? <button type="button" className="lf-kind-add" onClick={onNew} aria-label={`New ${oneWord(kind)}`} title={`New ${oneWord(kind)}`}><Icon name="plus" size={16} /></button> : null}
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
          : follows ? <span className="lf-folder-by" title="New renders of a project arrive here by themselves"><Icon name="link" size={13} /></span>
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
    <Dialog open={open} onClose={onClose} title="New folder" width={420} footer={<button type="submit" form="lf-newfolder" className="btn ink" disabled={!name.trim()}>Create</button>}>
      <form id="lf-newfolder" className="lf-nf" onSubmit={submit}>
        <input ref={ref} className="input" value={name} maxLength={60} autoComplete="off" placeholder="Name" aria-label="Folder name" onChange={(e) => setName(e.target.value)} />
        <p><Icon name={SPACE[scope].icon} size={14} />{scope === 'team' ? 'Team' : 'Personal'}{inside ? ` · ${inside}` : ''}</p>
      </form>
    </Dialog>
  );
}
