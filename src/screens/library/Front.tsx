/* The Library's front page (prefix lf-).

   Someone comes here to find a character, to make a new one, to see what a teammate made, or to put things away
   for later. So the page answers three questions in the order they are asked:
   - Whose? Two words at the top, Team and Mine. Team is what the whole studio shares, and everything in it says
     who made it; Mine is what only this person sees.
   - What kind? Characters, Styles, Voices and Products: each gathers its things from every folder of the space,
     shows a few of them on its face, and makes a new one from its own corner.
   - Where? Folders, which hold anything (the kinds above, and plain clips, pictures and sound). A folder shows
     what is inside it through its cover, so it does not have to be opened to be recognised.
   Under them, the newest files from the projects, and the way to all of them. One field looks through everything.
   A kind's own page (/library/character) is the same page with one kind in it. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type FormEvent } from 'react';
import type { Library, LibraryItem, LibraryKind } from '@/data/types';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Dialog } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { find, useAssets } from './assets';
import { matches, things } from './bits';
import { Face } from './Browser';
import { oneWord } from './Create';
import { fileUnplaced, unplaced } from './model';
import { Bars, bringFiles, ItemPanel, MakeSheet, NewMenu, NewTile, PeekSheet, SPACE, startMaking, ThingGrid, type Making } from './parts';
import { faceOf, foldersIn, holds, makersOf, peekOf, rememberScope, SHELVES, thingsIn, useScope, type Scope } from './space';
import './library.css';
import './browser.css';
import './front.css';

/** the kinds a search answer is grouped by, in this order */
const ORDER: LibraryKind[] = ['character', 'style', 'voice', 'product', 'brand', 'skill', 'file'];

export function LibraryFront({ kind }: { kind?: LibraryKind }) {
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
  const [naming, setNaming] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);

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
  const upload = (files: File[], to?: string) => {
    const dest = to ?? (scope === 'mine' ? actions.myLibrary() : folders.find((l) => l.name === 'Unsorted')?.id ?? actions.createLibrary('Unsorted', 'Files nobody has put away yet.'));
    void bringFiles(files, dest);
  };
  const newFolder = (name: string) => {
    const id = actions.createLibrary(name);
    if (scope === 'mine') actions.setLibraryOwner(id, me);
    setNaming(false);
    navigate(routes.library(id));
  };

  /* ---------- what the page shows ---------- */

  const count = (k: LibraryKind) => all.filter((i) => i.kind === k);
  const makers = useMemo(() => makersOf(all), [all]);
  const files = useMemo(() => {
    const own = assets.filter((a) => a.made !== 'Saved' && (scope === 'team' || a.by === me));
    return term ? find(own, { q: term, type: 'all', project: '', when: 'any' }) : own;
  }, [assets, scope, me, term]);
  const hitFolders = term && !kind ? folders.filter((l) => l.name.toLowerCase().includes(term.toLowerCase())) : [];
  const K = kind ? KIND_LABEL[kind] : null;
  const person = by ? sel.person(s, by) : null;

  const head = (
    <header className="lf-head">
      {kind ? <Link to={`${routes.library()}?in=${scope}`} className="ib lf-back" aria-label="Back to the Library" title="Library"><Icon name="chevronLeft" /></Link> : null}
      <h1 className="lf-title">{K ? K.many : 'Library'}</h1>
      {studio ? <div className="lf-spaces" role="group" aria-label="Whose library">
        {(['team', 'mine'] as Scope[]).map((v) => (
          <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)} title={SPACE[v].who}>
            {v === 'team' ? (
              <span className="lf-spaces-f" aria-hidden="true">{s.people.filter((p) => p.org === 'studio' && p.id !== me).slice(0, 3).map((p) => <Avatar key={p.id} person={p} size="xs" />)}</span>
            ) : (
              <span className="lf-spaces-f" aria-hidden="true"><Avatar person={sel.person(s, me)} size="xs" /></span>
            )}
            {SPACE[v].name}
          </button>
        ))}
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
      {studio ? <NewMenu onKind={make} onFolder={kind ? undefined : () => setNaming(true)} onFiles={(f) => upload(f)} /> : null}
    </header>
  );

  const sub = (
    <div className="lf-sub">
      <p>
        <Icon name={SPACE[scope].icon} size={14} />
        {!studio ? `What the studio keeps for ${ws.name}.` : scope === 'team' ? `Shared with everyone who works on ${ws.name}.` : 'Only you see what is here. Share a thing when the team should have it.'}
      </p>
      {scope === 'team' && makers.length > 1 ? (
        <div className="lf-people" role="group" aria-label="Made by">
          <span className="lf-people-l">Made by</span>
          {makers.slice(0, 7).map((id) => {
            const p = sel.person(s, id);
            return (
              <button key={id} type="button" aria-pressed={by === id} onClick={() => setQuery({ by: by === id ? null : id })} title={id === me ? 'You' : p.name}>
                <Avatar person={p} size="sm" title={id === me ? 'You' : p.name} />
                <span>{id === me ? 'You' : p.short}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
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
            <div className="lf-folders">{hitFolders.map((l) => <FolderCard key={l.id} lib={l} items={all.filter((i) => i.libraryId === l.id)} team={scope === 'team'} />)}</div>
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
        {!groups.length && !hitFolders.length && !(term && files.length) ? <p className="lf-none">Nothing matches. Search looks at names, descriptions and tags.</p> : null}
      </>
    );
  } else {
    body = (
      <>
        <section className="lf-sec" aria-label="Kinds">
          <div className="lf-kinds">
            {SHELVES.map((k) => <KindCard key={k} kind={k} items={count(k)} scope={scope} studio={studio} onNew={() => make(k)} />)}
          </div>
        </section>
        <section className="lf-sec">
          <h2 className="lf-h">Folders</h2>
          <div className="lf-folders">
            {folders.map((l) => <FolderCard key={l.id} lib={l} items={all.filter((i) => i.libraryId === l.id)} team={scope === 'team'} onFiles={studio ? (f) => upload(f, l.id) : undefined} />)}
            {studio ? (
              <button type="button" className="lf-folder is-new" onClick={() => setNaming(true)}>
                <span className="lf-folder-back" aria-hidden="true" />
                <span className="lf-folder-plus" aria-hidden="true"><Icon name="plus" size={20} /></span>
                <span className="lf-folder-front"><b>New folder</b></span>
              </button>
            ) : null}
          </div>
        </section>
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
      <div className="page lf" ref={page} tabIndex={-1}>
        <div className="lf-in">
          {head}
          {sub}
          {body}
        </div>
      </div>
      {itemId ? <ItemPanel itemId={itemId} onClose={close} /> : null}
      {making ? <MakeSheet making={making} onChange={setMaking} onDone={made} /> : null}
      <NameFolder open={naming} scope={scope} onClose={() => setNaming(false)} onCreate={newFolder} />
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
        <span className="lf-kind-t"><b>{K.many}</b><span className="n">{items.length || ''}</span></span>
      </Link>
      {studio ? <button type="button" className="lf-kind-add" onClick={onNew} aria-label={`New ${oneWord(kind)}`} title={`New ${oneWord(kind)}`}><Icon name="plus" size={16} /></button> : null}
    </div>
  );
}

/* ---------- a folder: what is inside shows through its cover ---------- */

export function FolderCard({ lib, items, team, onFiles }: { lib: Library; items: LibraryItem[]; team: boolean; onFiles?: (files: File[]) => void }) {
  const s = useAppState();
  const peek = useMemo(() => peekOf(lib, items, 3), [lib, items]);
  const makers = makersOf(items).slice(0, 3);
  const [over, setOver] = useState(false);
  const hasFiles = (e: DragEvent) => !!onFiles && [...e.dataTransfer.types].includes('Files');
  return (
    <Link
      to={routes.library(lib.id)}
      className={`lf-folder n${peek.length}${over ? ' is-over' : ''}`}
      data-id={lib.id}
      aria-label={`${lib.name}, ${things(items.length)}`}
      onDragOver={(e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); onFiles?.([...e.dataTransfer.files]); }}
    >
      <span className="lf-folder-back" aria-hidden="true" />
      <span className="lf-sheets" aria-hidden="true">
        {peek.map((p, i) => <PeekSheet key={p.id} p={p} style={{ '--i': i } as CSSProperties} />)}
      </span>
      <span className="lf-folder-front">
        <b className="ellipsis">{lib.name}</b>
        <span className="lf-folder-m ellipsis">{over ? 'Drop to add here' : items.length ? holds(items, 2) : 'Empty'}</span>
        {team ? (
          <span className="lf-folder-by" aria-label={`Made by ${makers.map((id) => sel.person(s, id).short).join(', ')}`}>{makers.map((id) => <Avatar key={id} person={sel.person(s, id)} size="xs" />)}</span>
        ) : <span className="lf-folder-by"><Icon name="lock" size={13} /></span>}
      </span>
    </Link>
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

function NameFolder({ open, scope, onClose, onCreate }: { open: boolean; scope: Scope; onClose: () => void; onCreate: (name: string) => void }) {
  const [name, setName] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setName(''); const t = window.setTimeout(() => ref.current?.focus(), 30); return () => window.clearTimeout(t); } }, [open]);
  const submit = (e: FormEvent) => { e.preventDefault(); if (name.trim()) onCreate(name.trim()); };
  return (
    <Dialog open={open} onClose={onClose} title="New folder" width={420} footer={<button type="submit" form="lf-newfolder" className="btn ink" disabled={!name.trim()}>Create</button>}>
      <form id="lf-newfolder" className="lf-nf" onSubmit={submit}>
        <input ref={ref} className="input" value={name} maxLength={60} autoComplete="off" placeholder="Name" aria-label="Folder name" onChange={(e) => setName(e.target.value)} />
        <p><Icon name={SPACE[scope].icon} size={14} />{scope === 'team' ? 'The team sees it and what goes in it.' : 'Only you see it, until you share it.'}</p>
      </form>
    </Dialog>
  );
}
