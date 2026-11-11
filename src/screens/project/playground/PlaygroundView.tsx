/* Playground: everything generated for a project, in one place, next to the Editor and the Canvas.
   A sticky glass toolbar (folders, kind, search, size), a grid of takes (newest first), a floating console to
   make more, and a viewer for one take. The grid is strict: equal columns of square tiles (the size slider sets
   the column width), every take whole inside its square whatever its shape, and captions of one fixed height, so
   every row lines up. The viewer shows a take at its true shape. Folder, kind and the open take live in the URL so they can be linked.
   Studio only: clients never get the tab, and this view says so if they arrive by link. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent as RKeyboardEvent } from 'react';
import { actions, getState, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Generation, GenKind, LibraryKind, Project } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Dialog, Menu, Segmented } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { stopAudio } from './audio';
import { ASSET_TYPE, GenCard, type CardAct } from './Card';
import { Console, type ConsoleApi } from './Console';
import { Lightbox } from './Lightbox';
import {
  conKindMeta, conKindOf, download, isRetiredSound, isTyping, makerOf, readLS, reducedMotion, shortName, splitRefs, starters,
  useNoHover, usePhone, writeLS, type Starter,
} from './model';
import './playground.css';

type KindFilter = 'all' | GenKind;
const KIND_OPTIONS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'video', label: 'Video' }, { value: 'image', label: 'Image' }, { value: 'audio', label: 'Voice' },
];
const SIZE_KEY = 'aivideo.playground.size';
const SIZE_MIN = 140, SIZE_MAX = 380, SIZE_DEFAULT = 230;
const clampSize = (n: unknown) => Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(Number(n) || SIZE_DEFAULT)));
const foldersKey = (id: string) => `aivideo.playground.folders.${id}`;

export function PlaygroundView({ project }: { project: Project }) {
  const s = useAppState();
  if (s.viewer.role !== 'studio') return <Guard project={project} />;
  return <Playground key={project.id} project={project} />;
}

function Guard({ project: p }: { project: Project }) {
  return (
    <div className="pg pg-guard" data-id={p.id}>
      <div className="empty pg-guard-in">
        <b>The Playground is where the studio makes shots</b>
        <span>You can watch {p.title} and leave notes in the Editor.</span>
        <Link className="btn" to={routes.project(p.id)}><Icon name="film" />Open the Editor</Link>
      </div>
    </div>
  );
}

function Playground({ project: p }: { project: Project }) {
  const s = useAppState();
  const phone = usePhone();
  const touch = useNoHover();
  const { query } = useLocation();
  const kq = query.get('kind');
  const kind: KindFilter = kq === 'video' || kq === 'image' || kq === 'audio' ? kq : 'all';
  const fav = query.get('fav') === '1';
  const folder = fav ? null : query.get('folder');
  const lbId = query.get('g');

  const [q, setQ] = useState('');
  const [size, setSize] = useState(() => clampSize(readLS(SIZE_KEY, SIZE_DEFAULT)));
  const [extra, setExtra] = useState<string[]>(() => {
    const x = readLS<unknown>(foldersKey(p.id), []);
    return Array.isArray(x) ? x.filter((f): f is string => typeof f === 'string') : [];
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const [moveId, setMoveId] = useState<string | null>(null);
  const [delId, setDelId] = useState<string | null>(null);
  const [width, setWidth] = useState(0);

  const scrollRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const liveRef = useRef<HTMLParagraphElement>(null);
  const consoleApi = useRef<ConsoleApi>(null);
  const namingDone = useRef(false);

  useEffect(() => { const t = window.setTimeout(() => writeLS(SIZE_KEY, size), 250); return () => window.clearTimeout(t); }, [size]);
  useEffect(() => { writeLS(foldersKey(p.id), extra); }, [extra, p.id]);
  useEffect(() => () => stopAudio(), []);

  /* the toolbar wraps in a narrow window: measure once before paint, then on resize (the grid itself is CSS) */
  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    setWidth(Math.round(el.clientWidth));
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      setWidth((prev) => (prev === w ? prev : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* ---------- data ---------- */
  const all = useMemo(() => sel.generations(s, p.id).filter((g) => !isRetiredSound(g)), [s.generations, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const libIds = useMemo(() => new Set(s.library.map((i) => i.id)), [s.library]);
  const folders = useMemo(() => {
    const out: string[] = [];
    for (let i = all.length - 1; i >= 0; i--) { const f = all[i].folder; if (f && !out.includes(f)) out.push(f); }
    extra.forEach((f) => { if (!out.includes(f)) out.push(f); });
    if (folder && !out.includes(folder)) out.push(folder);
    return out;
  }, [all, extra, folder]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    all.forEach((g) => { if (g.folder) m.set(g.folder, (m.get(g.folder) ?? 0) + 1); });
    return m;
  }, [all]);
  const favCount = all.reduce((n, g) => n + (g.favorite ? 1 : 0), 0);
  const needle = q.trim().toLowerCase();
  const visible = all.filter((g) =>
    (kind === 'all' || g.kind === kind) && (!fav || g.favorite) && (!folder || g.folder === folder) &&
    (!needle || `${g.prompt} ${g.model} ${g.folder ?? ''} ${makerOf(s, g.by).name}`.toLowerCase().includes(needle)));

  /* ---------- layout: square tiles in equal columns; captions one fixed height (none when the tiles are tiny) ---------- */
  const cap = phone ? 44 : size < 190 ? 0 : 62;

  /* ---------- viewer ---------- */
  const ready = visible.filter((g) => g.status === 'ready');
  const lbG = lbId ? all.find((g) => g.id === lbId && g.status === 'ready') : undefined;
  const lbItems = lbG ? (ready.some((x) => x.id === lbG.id) ? ready : [lbG]) : [];
  // a link to a take that no longer exists opens nothing; tidy the URL
  const lbMissing = !!lbId && !all.some((g) => g.id === lbId);
  useEffect(() => { if (lbMissing) setQuery({ g: null }); }, [lbMissing]);
  // Opening the viewer adds a history step, so Back (or the phone's back gesture) closes it instead of leaving the
  // project. Stepping between takes replaces it. Closing steps back when we added the step, otherwise tidies the URL.
  const pushed = useRef(false);
  useEffect(() => { if (!lbId) pushed.current = false; }, [lbId]);
  const openViewer = (id: string) => {
    if (lbId) { setQuery({ g: id }); return; }
    pushed.current = true;
    setQuery({ g: id }, { push: true });
  };
  const closeViewer = () => {
    if (pushed.current) { pushed.current = false; window.history.back(); }
    else setQuery({ g: null });
  };

  /* ---------- announcements for screen readers ---------- */
  const announce = (text: string) => { if (liveRef.current) liveRef.current.textContent = text; };
  const pendingIds = all.filter((g) => g.status === 'generating').map((g) => g.id).join(',');
  const prevPending = useRef<string[]>([]);
  useEffect(() => {
    const now = pendingIds ? pendingIds.split(',') : [];
    const done = prevPending.current.filter((id) => !now.includes(id) && getState().generations.some((g) => g.id === id));
    prevPending.current = now;
    if (done.length) announce(`${done.length} ${done.length === 1 ? 'take is' : 'takes are'} ready`);
  }, [pendingIds]);

  /* ---------- actions ---------- */
  const save = (g: Generation, k: LibraryKind) => {
    const name = shortName(g.prompt);
    const id = actions.saveGenerationToLibrary(g.id, k, name);
    if (!id) { toast('This take is still generating.'); return; }
    toast(`“${name}” is in the Library under ${KIND_LABEL[k].many}`, { action: { label: 'Open', run: () => navigate(routes.libraryItem(id)) } });
  };
  const act = (id: string, a: CardAct) => {
    const g = getState().generations.find((x) => x.id === id);
    if (!g) return;
    if (typeof a === 'object') { save(g, a.save); return; }
    switch (a) {
      case 'open': openViewer(id); break;
      case 'fav': actions.toggleGenFavorite(id); break;
      case 'like': {
        const sp = splitRefs(g.prompt);
        consoleApi.current?.prefill({ kind: conKindOf(g), prompt: sp.text, model: g.model, aspect: g.aspect, refNames: sp.refs });
        if (lbId) closeViewer();
        break;
      }
      case 'editor': navigate(routes.project(p.id)); toast('Added to the end of the timeline'); break;
      case 'move': setMoveId(id); break;
      case 'copy': void copyText(g.prompt, 'Prompt copied'); break;
      case 'download': download(g); break;
      case 'delete': setDelId(id); break;
      case 'cancel': actions.deleteGeneration(id); toast('Generation cancelled'); break;
      case 'library': if (g.libraryId) navigate(routes.libraryItem(g.libraryId)); break;
    }
  };
  const actRef = useRef(act);
  useLayoutEffect(() => { actRef.current = act; });
  const onAct = useCallback((id: string, a: CardAct) => actRef.current(id, a), []);

  const confirmDelete = () => {
    const id = delId;
    setDelId(null);
    if (!id) return;
    if (lbId === id) {
      const i = lbItems.findIndex((x) => x.id === id);
      const nb = lbItems[i + 1] ?? lbItems[i - 1];
      if (nb && nb.id !== id) setQuery({ g: nb.id }); else closeViewer();
    }
    actions.deleteGeneration(id);
    toast('Deleted from the Playground');
  };

  const pickFolder = (f: string | null) => { setQuery({ folder: f, fav: null }); scrollRef.current?.scrollTo({ top: 0 }); };
  const pickFav = () => { setQuery({ fav: '1', folder: null }); scrollRef.current?.scrollTo({ top: 0 }); };
  const pickKind = (k: KindFilter) => setQuery({ kind: k === 'all' ? null : k });
  const showEverything = () => { setQ(''); setQuery({ kind: null, fav: null, folder: null }); };

  const startNaming = () => { namingDone.current = false; setNaming(true); };
  const commitFolder = (value: string, keep = true) => {
    if (namingDone.current) return;
    namingDone.current = true;
    setNaming(false);
    const name = value.trim().replace(/\s+/g, ' ').slice(0, 32);
    if (!keep || !name) return;
    if (!folders.includes(name)) setExtra((x) => (x.includes(name) ? x : [...x, name]));
    pickFolder(name);
  };
  const removeFolder = (f: string) => {
    setExtra((x) => x.filter((y) => y !== f));
    pickFolder(null);
    toast(`Removed the ${f} folder`);
  };

  /* takes dragged onto a folder (or Favourites) go there */
  const dropTo = (target: { folder?: string; fav?: boolean }) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!e.dataTransfer.types.includes(ASSET_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      e.currentTarget.classList.add('pg-drop');
    },
    // moving over the chip's icon or count is not leaving it
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) e.currentTarget.classList.remove('pg-drop'); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.currentTarget.classList.remove('pg-drop');
      const raw = e.dataTransfer.getData(ASSET_TYPE);
      if (!raw) return;
      e.preventDefault();
      let id = '';
      try { id = String((JSON.parse(raw) as { id?: unknown }).id ?? ''); } catch { return; }
      const g = getState().generations.find((x) => x.id === id && x.projectId === p.id);
      if (!g) { toast('Only takes from this Playground go in its folders.'); return; }
      if (target.fav) { if (!g.favorite) actions.toggleGenFavorite(id); toast('Added to favourites'); }
      else if (target.folder && g.folder !== target.folder) { actions.setGenFolder(id, target.folder); toast(`Moved to ${target.folder}`); }
    },
  });

  /* A file (or a take's link) dropped where nothing takes it would make the browser leave the app to show it.
     Takes dropped on empty space just go back; files get a pointer to the Library, where they belong. */
  const fileOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    const t = e.dataTransfer.types;
    if (t.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    else if (t.includes(ASSET_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'none'; }
  };
  const fileDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files') || e.defaultPrevented) return;
    e.preventDefault();
    toast('Drop files on the Editor’s timeline to use them');
  };

  const onGenerated = (k: GenKind, prompt: string, label: string) => {
    const patch: Record<string, null> = {};
    if (kind !== 'all' && kind !== k) patch.kind = null;
    if (fav) patch.fav = null;
    if (Object.keys(patch).length) setQuery(patch);
    if (needle && !prompt.toLowerCase().includes(needle)) setQ('');
    scrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
    announce(label);
  };
  const pickStarter = (x: Starter) => consoleApi.current?.prefill({ kind: x.kind, prompt: x.prompt });

  /* "/" finds a take */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || document.querySelector('.pg-lb, .dialog, .menu')) return;
      e.preventDefault();
      setSearchOpen(true);
      requestAnimationFrame(() => searchRef.current?.focus());
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  const searchKey = (e: RKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Escape') return;
    if (q) { e.preventDefault(); setQ(''); }
    else { e.currentTarget.blur(); setSearchOpen(false); }
  };

  /* ---------- toolbar ---------- */
  const chips = (
    <div className="pg-chips" role="group" aria-label="Folders">
      <button type="button" className="chip pg-chip" aria-pressed={!folder && !fav} onClick={() => pickFolder(null)}>
        All<span className="n">{all.length}</span>
      </button>
      <button type="button" className="chip pg-chip" aria-pressed={fav} onClick={pickFav} {...dropTo({ fav: true })}>
        <Icon name="star" size={14} />Favourites<span className="n">{favCount}</span>
      </button>
      {folders.map((f) => (
        <button key={f} type="button" className="chip pg-chip" aria-pressed={folder === f} onClick={() => pickFolder(f)} {...dropTo({ folder: f })}>
          <Icon name="folder" size={14} />{f}<span className="n">{counts.get(f) ?? 0}</span>
        </button>
      ))}
      {naming ? (
        <input
          className="pg-newf"
          autoFocus
          maxLength={32}
          placeholder="Folder name"
          aria-label="New folder name"
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); commitFolder(e.currentTarget.value); }
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commitFolder('', false); }
          }}
          onBlur={(e) => commitFolder(e.currentTarget.value)}
        />
      ) : (
        <button type="button" className="chip pg-chip pg-chip-add" onClick={startNaming} aria-label="New folder" title="New folder">
          <Icon name="plus" size={14} /><span className="pg-chip-add-l">Folder</span>
        </button>
      )}
    </div>
  );

  const searchField = (
    <label className={`search pg-search${phone ? ' phone' : ''}`}>
      <Icon name="search" />
      <input
        ref={searchRef}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={searchKey}
        placeholder="Search prompts, models, people"
        aria-label="Search takes"
        autoFocus={phone}
        enterKeyHint="search"
      />
      {q ? <button type="button" className="pg-x" onClick={() => { setQ(''); searchRef.current?.focus(); }} aria-label="Clear search"><Icon name="close" size={14} /></button> : !phone ? <kbd>/</kbd> : null}
    </label>
  );

  const narrow = !phone && width > 0 && width < 860;
  const lifted = false;

  return (
    <div className={`pg${phone ? ' phone' : ''}${narrow ? ' narrow' : ''}${lifted ? ' lifted' : ''}`} data-id={p.id} onDragOver={fileOver} onDrop={fileDrop}>
      <div className="pg-scroll" ref={scrollRef}>
        <div className="pg-bar glass">
          {phone ? (
            searchOpen ? (
              <div className="pg-bar-m">
                {searchField}
                <button type="button" className="ib" onClick={() => { setQ(''); setSearchOpen(false); }} aria-label="Close search"><Icon name="close" /></button>
              </div>
            ) : (
              <div className="pg-bar-m">
                {chips}
                <Menu
                  align="end"
                  items={[{ header: 'Show' }, ...KIND_OPTIONS.map((o) => ({ label: o.label, checked: kind === o.value, onSelect: () => pickKind(o.value) }))]}
                  trigger={(t) => <button type="button" className={`ib${kind !== 'all' ? ' on' : ''}`} {...t} aria-label={`Show: ${KIND_OPTIONS.find((o) => o.value === kind)?.label}`}><Icon name="filter" /></button>}
                />
                <button type="button" className={`ib${q ? ' on' : ''}`} onClick={() => setSearchOpen(true)} aria-label={q ? `Search: ${q}` : 'Search takes'}><Icon name="search" /></button>
              </div>
            )
          ) : (
            <>
              {chips}
              <div className="pg-tools">
                <Segmented label="Show" size="sm" value={kind} onChange={pickKind} options={KIND_OPTIONS} />
                {searchField}
                <label className="pg-size" title="Thumbnail size">
                  <Icon name="grid" size={14} />
                  <input
                    type="range"
                    className="pg-range"
                    min={SIZE_MIN}
                    max={SIZE_MAX}
                    step={10}
                    value={size}
                    onChange={(e) => setSize(clampSize(e.target.value))}
                    aria-label="Thumbnail size"
                    style={{ '--v': (size - SIZE_MIN) / (SIZE_MAX - SIZE_MIN) } as CSSProperties}
                  />
                  <Icon name="square" size={16} />
                </label>
              </div>
            </>
          )}
        </div>

        <div className="pg-body">
          <div className="pg-measure" ref={measureRef} aria-hidden="true" />
          {!all.length ? (
            <Starters project={p} onPick={pickStarter} />
          ) : !visible.length ? (
            <NoMatch
              q={q}
              kind={kind}
              fav={fav}
              folder={folder}
              removable={!!folder && extra.includes(folder) && !counts.get(folder)}
              onClear={() => { setQ(''); searchRef.current?.focus(); }}
              onAll={showEverything}
              onRemove={() => folder && removeFolder(folder)}
            />
          ) : null}
          {visible.length ? (
            <section
              className="pg-grid"
              aria-label={`${visible.length} ${visible.length === 1 ? 'take' : 'takes'}`}
              style={{ '--pg-size': `${size}px`, '--pg-cap': `${cap}px` } as CSSProperties}
            >
              {visible.map((g) => (
                <GenCard
                  key={g.id}
                  g={g}
                  cap={cap > 0}
                  href={`/p/${p.id}/playground?g=${g.id}`}
                  maker={makerOf(s, g.by)}
                  touch={touch}
                  inLibrary={!!g.libraryId && libIds.has(g.libraryId)}
                  onAct={onAct}
                />
              ))}
            </section>
          ) : null}
          <div className="pg-pad" aria-hidden="true" />
        </div>
      </div>

      <Console project={p} folder={folder} apiRef={consoleApi} onGenerated={onGenerated} phone={phone} lift={lifted} />
      <p className="vh" aria-live="polite" ref={liveRef} />

      {lbG ? (
        <Lightbox
          items={lbItems}
          g={lbG}
          touch={touch}
          phone={phone}
          onClose={closeViewer}
          onNav={(id) => setQuery({ g: id })}
          onAct={onAct}
        />
      ) : null}

      {moveId ? <MoveDialog id={moveId} folders={folders} counts={counts} onClose={() => setMoveId(null)} onCreate={(f) => setExtra((x) => (x.includes(f) ? x : [...x, f]))} /> : null}

      <Dialog
        open={!!delId}
        onClose={() => setDelId(null)}
        title="Delete this take?"
        width={440}
        footer={<><button type="button" className="btn ghost" onClick={() => setDelId(null)}>Cancel</button><button type="button" className="btn ink" onClick={confirmDelete}><Icon name="trash" />Delete</button></>}
      >
        <p className="t-small mute">It leaves the Playground for everyone on {p.title}. Copies already in the Library stay where they are.</p>
      </Dialog>
    </div>
  );
}

/* ---------- empty project: the Canvas's language, a hairline drawing of the grid and a few ways in ---------- */
const WAVE = [6, 14, 24, 12, 32, 18, 28, 10, 20, 8, 4];

/** the empty grid's quiet scenery: three finished takes (a picture, a clip, a sound) and an empty one AVA is making */
function EmptyArt() {
  return (
    <svg className="pg-art" viewBox="0 0 440 150" fill="none" aria-hidden="true">
      {/* a picture */}
      <rect x="20" y="20" width="84" height="84" rx="10" className="pg-art-face" />
      <rect x="20" y="20" width="84" height="84" rx="10" className="pg-art-line" />
      <circle cx="82" cy="44" r="7" className="pg-art-mark" />
      <path d="M30 92l20-18 13 10 18-20 14 14" className="pg-art-mark" />
      <rect x="20" y="114" width="56" height="5" rx="2.5" className="pg-art-fill" />
      <rect x="20" y="125" width="34" height="5" rx="2.5" className="pg-art-fill" />
      {/* a clip */}
      <rect x="118" y="20" width="84" height="84" rx="10" className="pg-art-face" />
      <rect x="118" y="20" width="84" height="84" rx="10" className="pg-art-line" />
      <circle cx="160" cy="62" r="17" className="pg-art-line" />
      <path d="M155 54l13 8-13 8z" className="pg-art-mark" />
      <rect x="180" y="92" width="16" height="6" rx="3" className="pg-art-fill" />
      <rect x="118" y="114" width="48" height="5" rx="2.5" className="pg-art-fill" />
      <rect x="118" y="125" width="30" height="5" rx="2.5" className="pg-art-fill" />
      {/* a sound */}
      <rect x="216" y="20" width="84" height="84" rx="10" className="pg-art-face" />
      <rect x="216" y="20" width="84" height="84" rx="10" className="pg-art-line" />
      <path d={WAVE.map((h, i) => `M${228 + i * 6} ${62 - h / 2}v${h}`).join('')} className="pg-art-ink" />
      <rect x="216" y="114" width="52" height="5" rx="2.5" className="pg-art-fill" />
      <rect x="216" y="125" width="38" height="5" rx="2.5" className="pg-art-fill" />
      {/* the next take, being made */}
      <rect x="314" y="20" width="84" height="84" rx="10" className="pg-art-face" />
      <rect x="314" y="20" width="84" height="84" rx="10" className="pg-art-line" strokeDasharray="4 5" />
      <path d="M352 47c1.2 6.4 3.4 8.6 9.8 9.8-6.4 1.2-8.6 3.4-9.8 9.8-1.2-6.4-3.4-8.6-9.8-9.8 6.4-1.2 8.6-3.4 9.8-9.8z" className="pg-art-spark" />
      <circle cx="372" cy="40" r="2" className="pg-art-dot" />
      <g transform="translate(150 -118)">
        <path d="M214 196l0 30 8-8 6 14 6-2.6-6-13.6 11.4-.4z" className="pg-art-ptr" />
        <rect x="236" y="226" width="34" height="16" rx="8" className="pg-art-tag" />
        <text x="253" y="237.5" textAnchor="middle" className="pg-art-tagt">AVA</text>
      </g>
    </svg>
  );
}

function Starters({ project: p, onPick }: { project: Project; onPick: (x: Starter) => void }) {
  const s = useAppState();
  const list = starters(s, p).slice(0, 3);
  return (
    <section className="pg-empty" aria-labelledby="pg-empty-t">
      <EmptyArt />
      <div className="pg-empty-h">
        <span className="pg-empty-k mono">Empty playground</span>
        <h2 id="pg-empty-t" className="pg-empty-t">Make the first take</h2>
        <p className="pg-empty-l">Describe a shot below, or start from one of these.</p>
      </div>
      <div className="pg-starts" role="list">
        {list.map((x, i) => {
          const m = conKindMeta(x.kind);
          return (
            <button
              key={x.prompt} type="button" role="listitem" className={`pg-start${i === 0 ? ' ava' : ''}`}
              onClick={() => onPick(x)}
              aria-label={`Start with ${m.label.toLowerCase()}: ${x.prompt}`}
              title={x.prompt}
            >
              <span className="pg-start-ic"><Icon name={m.icon} /></span>
              <span className="pg-start-t">{x.prompt}</span>
              <span className="pg-start-l">{m.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function NoMatch({ q, kind, fav, folder, removable, onClear, onAll, onRemove }: {
  q: string; kind: KindFilter; fav: boolean; folder: string | null; removable: boolean;
  onClear: () => void; onAll: () => void; onRemove: () => void;
}) {
  let title: string, sub: string;
  if (q.trim()) { title = `Nothing matches “${q.trim()}”`; sub = 'Search looks at prompts, models, folders and who made each take.'; }
  else if (fav) { title = 'No favourites yet'; sub = 'Star a take to keep it here, or drag one onto Favourites.'; }
  else if (folder && kind === 'all') { title = `${folder} is empty`; sub = 'Generate with this folder open, or drag takes onto it.'; }
  else { title = `No ${kind === 'audio' ? 'voice takes' : `${kind}s`} here`; sub = 'Try another kind, or show everything.'; }
  return (
    <div className="pg-none">
      <b>{title}</b>
      <span>{sub}</span>
      <div className="pg-none-row">
        {q.trim() ? <button type="button" className="btn sm" onClick={onClear}>Clear search</button> : null}
        {removable ? <button type="button" className="btn sm ghost" onClick={onRemove}><Icon name="trash" />Remove this folder</button> : null}
        {!q.trim() ? <button type="button" className="btn sm" onClick={onAll}>Show everything</button> : null}
      </div>
    </div>
  );
}

/* ---------- move a take to a folder ---------- */
function MoveDialog({ id, folders, counts, onClose, onCreate }: { id: string; folders: string[]; counts: Map<string, number>; onClose: () => void; onCreate: (f: string) => void }) {
  const s = useAppState();
  const g = s.generations.find((x) => x.id === id);
  const [name, setName] = useState('');
  useEffect(() => { if (!g) onClose(); }, [g, onClose]);
  if (!g) return null;
  const move = (f: string | undefined) => {
    if (f !== g.folder) {
      actions.setGenFolder(g.id, f);
      toast(f ? `Moved to ${f}` : 'Taken out of its folder');
    }
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="Move to folder" width={420}>
      <div className="pg-mv" role="radiogroup" aria-label="Folders">
        {folders.map((f) => (
          <button key={f} type="button" role="radio" aria-checked={g.folder === f} className="pg-mv-i" onClick={() => move(f)}>
            <Icon name="folder" /><span className="ellipsis">{f}</span><span className="pg-mv-n">{counts.get(f) ?? 0}</span>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={!g.folder} className="pg-mv-i" onClick={() => move(undefined)}>
          <Icon name="circle" /><span>No folder</span>
        </button>
      </div>
      <form
        className="pg-mv-new"
        onSubmit={(e) => {
          e.preventDefault();
          const f = name.trim().replace(/\s+/g, ' ').slice(0, 32);
          if (!f) return;
          onCreate(f);
          move(f);
        }}
      >
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="New folder" aria-label="New folder name" maxLength={32} />
        <button type="submit" className="btn" disabled={!name.trim()}>Create and move</button>
      </form>
    </Dialog>
  );
}
