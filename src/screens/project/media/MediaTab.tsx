/* Media: the project's pictures, clips and sound, in folders, with the prompt box underneath. Submit a prompt and
   the new takes appear at the top of the grid as shimmering tiles, then resolve in place.
   Every item is the same square tile (clips, pictures and sound alike), the media whole and centred inside it, with
   its name underneath, so the grid lines up in strict rows whatever the shapes.
   Click selects (⌘/Shift for more), double-click or Enter puts it on the timeline, and everything drags: onto the
   timeline, the Canvas, a folder, or the prompt box (as a reference). */
import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
  type DragEvent, type KeyboardEvent as RKeyboardEvent, type MouseEvent as RMouseEvent, type MutableRefObject, type PointerEvent as RPointerEvent, type RefObject,
} from 'react';
import { actions, fmtTime, sel, useAppState } from '@/data/store';
import type { Generation, GenKind, Project } from '@/data/types';
import { navigate } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Menu } from '@/ui/parts';
import { toast } from '@/ui/toast';
import { keepInLibrary } from '@/screens/library/Keep';
import { stopAudio, toggleAudio, useAudio } from '../playground/audio';
import { reducedMotion } from '../playground/model';
import {
  dragAsset, GROUPS, isAssetDrag, isFileDrag, laneItem, readDrag, stillOf, uploadAsset, useProjectAssets,
  type AssetGroup, type DrawerAsset,
} from './assets';
import { arStyle, colsStyle, guessAr, SoundWave, useTrueShape } from './frame';
import { getLocal, ingest, patchLocal, removeUploads, restoreUploads, UPLOADS, useLocal } from './local';
import { addToDoc } from '@/shell/events';
import { place, type Where } from './place';

/** where + puts a thing: the page on the Doc, the timeline everywhere else */
const addTo = () => (window.location.pathname.endsWith('/doc') ? 'the page' : 'the timeline');
import { PromptBox } from './PromptBox';
import { NewFolderIcon } from './icons';
import { LS, type PromptApi } from './shared';

type KindFilter = 'all' | 'video' | 'image' | 'audio';
type View = 'grid' | 'list';
const KINDS: { value: KindFilter; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'video', label: 'Video' }, { value: 'image', label: 'Image' }, { value: 'audio', label: 'Audio' },
];
const VIEW_KEY = 'aivideo.media.view';
/** where takes made from the panel go when no folder is open */
export const PANEL_FOLDER = 'Panel';

export function MediaTab({ project: p, where, cols, apiRef, uploadRef }: {
  project: Project;
  where: Where;
  cols: number;
  apiRef: RefObject<PromptApi | null>;
  /** the shell hands files dropped anywhere on the panel to this tab */
  uploadRef?: MutableRefObject<((files: File[]) => void) | null>;
}) {
  const s = useAppState();
  const local = useLocal(p.id);
  const stored = useProjectAssets(p);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<KindFilter>('all');
  const [view, setViewState] = useState<View>(() => (LS.read<string>(VIEW_KEY, 'grid') === 'list' ? 'list' : 'grid'));
  const [folder, setFolder] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [fresh, setFresh] = useState<string[]>([]);
  const [fileDrop, setFileDrop] = useState(false);
  const [overFolder, setOverFolder] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const watching = useRef(new Set<string>());
  const timers = useRef<number[]>([]);
  const anchor = useRef<string | null>(null);
  /** the new-folder field commits once: Enter, Esc and blur can all arrive */
  const namingOpen = useRef(false);

  const setView = (v: View) => { setViewState(v); LS.write(VIEW_KEY, v); };
  useEffect(() => () => { timers.current.forEach((t) => window.clearTimeout(t)); stopAudio(); }, []);
  // a new project starts unfiltered
  useEffect(() => { setFolder(null); setSelected([]); setQ(''); setKind('all'); }, [p.id]);

  /* ---------- what's in the panel ---------- */
  const all = useMemo(() => [...local.uploads.map(uploadAsset), ...stored], [local.uploads, stored]);
  const folderOf = useCallback((a: DrawerAsset) => (a.group === 'playground' || a.group === 'uploads' ? a.folder : local.placed[a.id]), [local.placed]);
  const making = useMemo(() => sel.generations(s, p.id).filter((g) => g.status === 'generating'), [s, p.id]);

  const folders = useMemo(() => {
    const out: string[] = [];
    const add = (f?: string) => { if (f && !out.includes(f)) out.push(f); };
    sel.generations(s, p.id).forEach((g) => add(g.folder));
    local.uploads.forEach((u) => add(u.folder));
    Object.values(local.placed).forEach(add);
    local.folders.forEach(add);
    return out;
  }, [s, p.id, local]);
  const genFolders = useMemo(() => new Set(sel.generations(s, p.id).map((g) => g.folder).filter(Boolean) as string[]), [s, p.id]);

  // a folder that no longer exists (its last take moved away) falls back to everything
  useEffect(() => { if (folder && !folders.includes(folder)) setFolder(null); }, [folder, folders]);

  const needle = q.trim().toLowerCase();
  const passes = (a: DrawerAsset) =>
    (kind === 'all' || a.kind === kind) && (folder === null || folderOf(a) === folder) &&
    (!needle || `${a.name} ${a.label ?? ''} ${a.from} ${a.prompt ?? ''}`.toLowerCase().includes(needle));
  const shown = all.filter(passes);
  const pend = making.filter((g) => (kind === 'all' || g.kind === kind) && (folder === null || g.folder === folder) && (!needle || g.prompt.toLowerCase().includes(needle)));
  const order = shown.map((a) => a.id);
  const selAssets = shown.filter((a) => selected.includes(a.id));

  /* ---------- results that land get a moment of attention ---------- */
  useEffect(() => {
    if (!watching.current.size) return;
    const landed: string[] = [];
    watching.current.forEach((id) => {
      const g = s.generations.find((x) => x.id === id);
      if (!g) watching.current.delete(id);
      else if (g.status === 'ready') { landed.push(id); watching.current.delete(id); }
    });
    if (!landed.length) return;
    setFresh((f) => [...f, ...landed]);
    requestAnimationFrame(() => {
      const el = scrollRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(landed[0])}"]`);
      el?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    });
    timers.current.push(window.setTimeout(() => setFresh((f) => f.filter((x) => !landed.includes(x))), 2200));
  }, [s.generations]);

  const target = folder && folder !== UPLOADS ? folder : PANEL_FOLDER;
  const onSubmitted = useCallback((ids: string[], gk: GenKind) => {
    ids.forEach((id) => watching.current.add(id));
    if (needle) setQ('');
    setKind((k) => (k === 'all' || k === gk ? k : 'all'));
    if (folder === UPLOADS) setFolder(null);
    scrollRef.current?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }, [needle, folder]);

  /* ---------- selection and actions (stable callbacks for the memoised tiles) ---------- */
  const live = useRef({ order, selected, where, shown });
  live.current = { order, selected, where, shown };

  const pick = useCallback((id: string, e: RMouseEvent | RKeyboardEvent) => {
    const { order: ord, selected: cur } = live.current;
    if (e.metaKey || e.ctrlKey) {
      setSelected(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
      anchor.current = id;
      return;
    }
    if (e.shiftKey && anchor.current && ord.includes(anchor.current)) {
      const a = ord.indexOf(anchor.current), b = ord.indexOf(id);
      setSelected(ord.slice(Math.min(a, b), Math.max(a, b) + 1));
      return;
    }
    anchor.current = id;
    setSelected(cur.length === 1 && cur[0] === id ? [] : [id]);
  }, []);

  /** on the Doc a thing goes in the page; everywhere else, on the timeline */
  const toDoc = (xs: DrawerAsset[]) => addToDoc(xs.map((a) => ({ id: a.id, kind: a.kind, src: a.src, poster: a.poster, name: a.label ?? a.name, duration: a.duration, aspect: a.aspect })));
  const addOne = useCallback((a: DrawerAsset) => (live.current.where.onDoc ? toDoc([a]) : place(laneItem(a), live.current.where)), []);
  const addMany = (xs: DrawerAsset[]) => {
    if (!xs.length) return;
    if (where.onDoc) { toDoc(xs); return; }
    const clips = xs.every((a) => a.kind === 'video');
    place(xs.map(laneItem), where, xs.length === 1 ? undefined : `${xs.length} ${clips ? 'clips' : 'items'}`);
  };

  /** file things into a folder (null takes them out); one toast for the lot */
  const moveTo = (ids: string[], to: string | null) => {
    const xs = all.filter((x) => ids.includes(x.id) && (folderOf(x) ?? null) !== to);
    if (!xs.length) return;
    xs.filter((a) => a.kept).forEach((a) => actions.setGenFolder(a.id, to ?? undefined));
    const ups = xs.filter((a) => a.group === 'uploads' && !a.kept).map((a) => a.id);
    const rest = xs.filter((a) => a.group !== 'playground' && a.group !== 'uploads').map((a) => a.id);
    if (ups.length || rest.length) {
      patchLocal(p.id, (x) => {
        const placed = { ...x.placed };
        rest.forEach((id) => { if (to) placed[id] = to; else delete placed[id]; });
        return { placed, uploads: x.uploads.map((u) => (ups.includes(u.id) ? { ...u, folder: to ?? UPLOADS } : u)) };
      });
    }
    const what = xs.length === 1 ? `“${xs[0].label ?? xs[0].name}”` : `${xs.length} items`;
    toast(to ? `Moved ${what} to ${to}` : `Took ${what} out of ${xs.length === 1 ? 'its folder' : 'their folders'}`);
  };

  const upload = (files: File[]) => {
    const into = folder ?? UPLOADS;
    const { added, skipped } = ingest(p.id, files, into);
    const skip = skipped ? ` Skipped ${skipped} that ${skipped === 1 ? 'isn’t' : 'aren’t'} a picture, clip or sound.` : '';
    if (added.length) toast(`Added ${added.length} ${added.length === 1 ? 'file' : 'files'} to ${into}.${skip}`);
    else if (skipped) toast(`Nothing added. Pictures, clips and sound only.`);
    if (added.length) {
      setKind((k) => (k === 'all' || added.every((u) => u.kind === k) ? k : 'all'));
      if (needle) setQ('');
      scrollRef.current?.scrollTo({ top: 0 });
    }
  };

  useEffect(() => {
    if (!uploadRef) return;
    uploadRef.current = upload;
    return () => { uploadRef.current = null; };
  });

  const removeSelectedUploads = (ids: string[]) => {
    const gone = removeUploads(p.id, ids);
    // footage that came with the project is kept with it, not in this browser
    const kept = actions.removeGenerations(ids);
    const n = gone.length + kept.length;
    setSelected((cur) => cur.filter((x) => !ids.includes(x)));
    toast(`Removed ${n} ${n === 1 ? 'upload' : 'uploads'}`, { action: { label: 'Undo', run: () => { restoreUploads(p.id, gone); actions.restoreGenerations(kept); } } });
  };

  const startNaming = () => { namingOpen.current = true; setNaming(true); };
  const createFolder = (raw: string | null) => {
    if (!namingOpen.current) return;
    namingOpen.current = false;
    setNaming(false);
    const name = (raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
    if (!name) return;
    const dupe = folders.find((f) => f.toLowerCase() === name.toLowerCase()) ?? getLocal(p.id).folders.find((f) => f.toLowerCase() === name.toLowerCase());
    if (dupe) { setFolder(dupe); toast(`${dupe} already exists`); return; }
    patchLocal(p.id, (x) => ({ folders: [...x.folders, name] }));
    setFolder(name);
    toast(`New folder ${name}. Takes you generate now go here.`);
  };
  const removeFolder = (name: string) => {
    patchLocal(p.id, (x) => ({ folders: x.folders.filter((f) => f !== name) }));
    setFolder(null);
  };

  /* ---------- drops: files from the computer anywhere on the tab (never let the browser open them instead) ---------- */
  const onGridDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!fileDrop) setFileDrop(true);
  };
  const onGridDrop = (e: DragEvent<HTMLDivElement>) => {
    setFileDrop(false);
    if (!isFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer.files?.length) upload([...e.dataTransfer.files]);
  };

  const folderDrop = (name: string | null) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (!isAssetDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (overFolder !== (name ?? '')) setOverFolder(name ?? '');
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOverFolder(null); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      setOverFolder(null);
      const a = readDrag(e);
      if (!a) return;
      e.preventDefault();
      moveTo([a.id], name);
    },
  });

  /* ---------- render ---------- */
  const countIn = (f: string) => all.filter((a) => folderOf(a) === f).length + making.filter((g) => g.folder === f).length;
  const peekIn = (f: string) => all.filter((a) => folderOf(a) === f && stillOf(a)).slice(0, 3);
  const nothingAtAll = !all.length && !making.length;
  const folderEmpty = folder !== null && !shown.length && !pend.length && !needle && kind === 'all';
  const isLocalFolder = folder !== null && local.folders.includes(folder) && !genFolders.has(folder) && countIn(folder) === 0;
  const pickable = all.filter((a) => a.kind !== 'audio' && stillOf(a));

  const groups: { key: AssetGroup | 'one'; label: string | null; items: DrawerAsset[]; pend: Generation[] }[] =
    folder !== null || needle
      ? [{ key: 'one', label: null, items: shown, pend }]
      : GROUPS.map((g) => ({ key: g.key, label: g.label, items: shown.filter((a) => a.group === g.key), pend: g.key === 'playground' ? pend : [] }))
          .filter((g) => g.items.length || g.pend.length);

  const kindLabel = KINDS.find((k) => k.value === kind)?.label ?? 'All';
  const one = selAssets.length === 1 ? selAssets[0] : null;
  const selUploads = selAssets.filter((a) => a.group === 'uploads').map((a) => a.id);
  const moreItems = [
    ...(one?.href ? [{ label: `Open in ${one.group === 'versions' ? 'the Editor' : one.group === 'library' ? 'the Library' : one.group === 'directions' ? 'Present' : 'the Canvas'}`, icon: 'external', onSelect: () => navigate(one.href) }] : []),
    ...(one && one.kind !== 'audio' ? [{ label: 'Open the file', icon: 'eye', onSelect: () => window.open(one.src, '_blank', 'noopener') }] : []),
    // one picture or clip that worked can be kept: from then on it answers to its name after an @
    ...(one && one.kind !== 'audio' && one.group !== 'library' && stillOf(one) ? [{ label: 'Keep in the Library', icon: 'library', onSelect: () => keepInLibrary({ src: stillOf(one)!, name: one.name, projectId: p.id, prompt: one.prompt, video: one.kind === 'video' ? one.src : undefined, generationId: one.kept ? one.id : undefined }) }] : []),
    ...moveItems(folders.filter((f) => selAssets.some((a) => folderOf(a) !== f)).slice(0, 8), (f) => moveTo(selAssets.map((a) => a.id), f)),
    ...(selUploads.length ? ['sep' as const, { label: selUploads.length === 1 ? 'Remove upload' : 'Remove uploads', icon: 'trash', danger: true, onSelect: () => removeSelectedUploads(selUploads) }] : []),
  ];
  if (moreItems[0] === 'sep') moreItems.shift();

  return (
    <div
      className="md-media"
      onDragOver={onGridDragOver}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDrop(false); }}
      onDrop={onGridDrop}
    >
      <div className="md-tools">
        <button type="button" className="ib sm md-ib" aria-label="Upload pictures, clips or sound" title="Upload" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" />
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          hidden
          onChange={(e) => { const fs = e.currentTarget.files; if (fs?.length) upload([...fs]); e.currentTarget.value = ''; }}
        />
        <label className="md-search">
          <Icon name="search" size={15} />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } }}
            placeholder="Search media"
            aria-label="Search media"
          />
          {q ? <button type="button" className="md-x" onClick={() => { setQ(''); searchRef.current?.focus(); }} aria-label="Clear search"><Icon name="close" size={12} /></button> : null}
        </label>
        <button
          type="button"
          className="ib sm md-ib"
          aria-label={view === 'grid' ? 'Show as a list' : 'Show as a grid'}
          title={view === 'grid' ? 'List' : 'Grid'}
          onClick={() => setView(view === 'grid' ? 'list' : 'grid')}
        >
          <Icon name={view === 'grid' ? 'list' : 'grid'} />
        </button>
        <button type="button" className="ib sm md-ib" aria-label="New folder" title="New folder" onClick={startNaming}>
          <NewFolderIcon />
        </button>
        <Menu
          align="end"
          width={180}
          items={[{ header: 'Show' }, ...KINDS.map((k) => ({ label: k.label, checked: k.value === kind, hint: String(all.filter((a) => (k.value === 'all' || a.kind === k.value) && (folder === null || folderOf(a) === folder)).length), onSelect: () => setKind(k.value) }))]}
          trigger={(t) => (
            <button type="button" className={`md-filter${kind !== 'all' ? ' on' : ''}`} {...t} aria-label={`Show: ${kindLabel}`}>
              <Icon name="filter" size={15} /><span>{kindLabel}</span>
            </button>
          )}
        />
      </div>

      <div
        className={`md-scroll${fileDrop ? ' drop' : ''}`}
        ref={scrollRef}
        onKeyDown={(e) => {
          const t = e.target as HTMLElement;
          if (e.key === 'Escape' && selected.length && !t.closest('input')) { e.stopPropagation(); setSelected([]); return; }
          // arrows move between tiles by where they sit on screen, in the grid and across the list
          if (e.key.startsWith('Arrow') && !e.metaKey && !e.ctrlKey && !e.altKey && t.matches(NAV)) {
            e.preventDefault();
            const next = nearest(t, e.key, e.currentTarget);
            if (next) { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' }); }
          }
        }}
      >
        {folders.length || naming ? (
          <div className="md-folds" role="group" aria-label="Folders">
            <button type="button" className={`md-fold${overFolder === '' ? ' over' : ''}`} aria-pressed={folder === null} onClick={() => setFolder(null)} {...folderDrop(null)}>
              <span className="md-fold-box"><span className="md-fold-n mono">{all.length + making.length}</span><span className="md-fold-all" aria-hidden="true"><Icon name="assets" size={16} /></span></span>
              <span className="md-fold-name">All media</span>
            </button>
            {folders.map((f) => {
              const n = countIn(f);
              const peek = peekIn(f);
              return (
                <button key={f} type="button" className={`md-fold${overFolder === f ? ' over' : ''}`} aria-pressed={folder === f} onClick={() => setFolder(folder === f ? null : f)} title={`${f} · ${n} ${n === 1 ? 'item' : 'items'}`} {...folderDrop(f)}>
                  <span className="md-fold-box">
                    <span className="md-fold-n mono">{n}</span>
                    {peek.length ? (
                      <span className="md-fold-peek" aria-hidden="true">
                        {peek.map((a) => <img key={a.id} src={stillOf(a)} alt="" loading="lazy" decoding="async" draggable={false} />)}
                      </span>
                    ) : null}
                  </span>
                  <span className="md-fold-name ellipsis">{f}</span>
                </button>
              );
            })}
            {naming ? (
              <form className="md-fold md-fold-new" onSubmit={(e) => { e.preventDefault(); createFolder(new FormData(e.currentTarget).get('name') as string | null); }}>
                <span className="md-fold-box"><NewFolderIcon size={16} /></span>
                <input
                  name="name"
                  className="md-fold-in"
                  autoFocus
                  maxLength={40}
                  placeholder="Folder name"
                  aria-label="New folder name"
                  onBlur={(e) => createFolder(e.currentTarget.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); namingOpen.current = false; setNaming(false); } }}
                />
              </form>
            ) : null}
          </div>
        ) : null}

        {where.onCanvas && all.length ? <p className="md-hint"><Icon name="hand" size={14} />Drag onto the canvas to place it</p> : null}
        {where.onDoc && all.length ? <p className="md-hint"><Icon name="hand" size={14} />Drag into the page, or press + on a thing</p> : null}

        {nothingAtAll ? (
          <div className="md-empty">
            <b>No media in this project yet</b>
            <span>Describe a shot below, or bring in your own pictures, clips and sound.</span>
            <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}><Icon name="upload" />Upload files</button>
          </div>
        ) : folderEmpty ? (
          <div className="md-empty">
            <b>{folder} is empty</b>
            <span>Drag media onto the folder, or generate with it open.</span>
            {isLocalFolder ? <button type="button" className="btn sm" onClick={() => removeFolder(folder!)}><Icon name="trash" />Remove folder</button> : null}
          </div>
        ) : !shown.length && !pend.length ? (
          <div className="md-empty">
            <b>{needle ? `Nothing matches “${q.trim()}”` : `No ${kind === 'audio' ? 'sound' : kind === 'image' ? 'pictures' : 'clips'} here yet`}</b>
            <button type="button" className="btn sm" onClick={() => { setQ(''); setKind('all'); setFolder(null); }}>Show everything</button>
          </div>
        ) : (
          groups.map((g) => (
            <section key={g.key} className="md-group" aria-label={g.label ?? folder ?? 'Results'}>
              {g.label ? (
                <h3 className="md-gh">
                  <span className="label">{g.label}</span>
                  <span className="md-gh-n">{g.items.length}</span>
                  {g.pend.length ? <span className="md-busy"><span className="md-busy-dot" aria-hidden="true" />{g.pend.length} generating</span> : null}
                </h3>
              ) : null}
              {view === 'grid' ? (
                <GridGroup items={g.items} pend={g.pend} cols={cols} selected={selected} fresh={fresh} onPick={pick} onAdd={addOne} />
              ) : (
                <ul className="md-list">
                  {g.pend.map((x) => <GenRow key={x.id} g={x} />)}
                  {g.items.map((a) => <Row key={a.id} a={a} on={selected.includes(a.id)} fresh={fresh.includes(a.id)} onPick={pick} onAdd={addOne} />)}
                </ul>
              )}
            </section>
          ))
        )}
      </div>
      {fileDrop ? <div className="md-dropzone" aria-hidden="true"><Icon name="upload" size={20} /><span>Drop to add to {folder ?? UPLOADS}</span></div> : null}

      {selAssets.length ? (
        <div className="md-sel" role="region" aria-label="Selection">
          <span className="md-sel-n">{selAssets.length} selected</span>
          <span className="spacer" />
          {selAssets.some((a) => a.kind !== 'audio') ? (
            <button
              type="button"
              className="btn xs ghost"
              onClick={() => {
                apiRef.current?.addRefs(selAssets.filter((a) => a.kind !== 'audio').map((a) => ({ id: a.id, name: a.label ?? a.name, thumb: stillOf(a) })));
                setSelected([]);
              }}
            >
              Use as reference
            </button>
          ) : null}
          <button type="button" className="btn xs" onClick={() => addMany(selAssets)}><Icon name="plus" />Add to timeline</button>
          {moreItems.length ? (
            <Menu
              align="end"
              placement="top"
              items={moreItems}
              trigger={(t) => <button type="button" className="ib sm" {...t} aria-label="More for the selection" title="More"><Icon name="more" /></button>}
            />
          ) : null}
          <button type="button" className="ib sm" aria-label="Clear selection" title="Clear · Esc" onClick={() => setSelected([])}><Icon name="close" size={15} /></button>
        </div>
      ) : null}

      <PromptBox project={p} folder={target} apiRef={apiRef} onSubmitted={onSubmitted} pickable={pickable} />
      <p id="md-tile-hint" className="vh">Space selects, Enter adds it to the timeline, arrow keys move between items. Drag it to the timeline, the canvas or a folder.</p>
    </div>
  );
}

/* ---------- keyboard: the nearest item in the arrow's direction ---------- */
const NAV = '.md-tile, .md-row-b';
function nearest(from: HTMLElement, key: string, root: HTMLElement): HTMLElement | null {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(NAV))) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const bx = b.left + b.width / 2, by = b.top + b.height / 2;
    let along: number, across: number;
    if (key === 'ArrowDown') { if (b.top < a.bottom - 4) continue; along = b.top - a.bottom; across = Math.abs(bx - ax); }
    else if (key === 'ArrowUp') { if (b.bottom > a.top + 4) continue; along = a.top - b.bottom; across = Math.abs(bx - ax); }
    else if (key === 'ArrowRight') { if (b.left < a.right - 4) continue; along = b.left - a.right; across = Math.abs(by - ay); }
    else if (key === 'ArrowLeft') { if (b.right > a.left + 4) continue; along = a.left - b.right; across = Math.abs(by - ay); }
    else return null;
    const sc = along + across * 2;
    if (sc < score) { score = sc; best = el; }
  }
  return best;
}

function moveItems(fs: string[], go: (f: string) => void) {
  return fs.length ? [{ header: 'Move to' }, ...fs.map((f) => ({ label: f, icon: 'folder', onSelect: () => go(f) }))] : [];
}

/* ---------- grid ---------- */
type TileProps = {
  selected: string[];
  fresh: string[];
  onPick: (id: string, e: RMouseEvent | RKeyboardEvent) => void;
  onAdd: (a: DrawerAsset) => void;
};

function GridGroup({ items, pend, cols, selected, fresh, onPick, onAdd }: TileProps & { items: DrawerAsset[]; pend: Generation[]; cols: number }) {
  // one strict grid: what's being made first (so a prompt's result is never below the fold), then everything else
  return (
    <ul className="md-grid" style={colsStyle(cols)}>
      {pend.map((g) => <GenTile key={g.id} g={g} />)}
      {items.map((a) => (a.kind === 'audio'
        ? <AudioTile key={a.id} a={a} on={selected.includes(a.id)} fresh={fresh.includes(a.id)} onPick={onPick} onAdd={onAdd} />
        : <Tile key={a.id} a={a} on={selected.includes(a.id)} fresh={fresh.includes(a.id)} onPick={onPick} onAdd={onAdd} />))}
    </ul>
  );
}

type OneProps = { a: DrawerAsset; on: boolean; fresh: boolean; onPick: TileProps['onPick']; onAdd: TileProps['onAdd'] };
const sameAsset = (x: OneProps, y: OneProps) =>
  x.on === y.on && x.fresh === y.fresh && x.onPick === y.onPick && x.onAdd === y.onAdd &&
  x.a.id === y.a.id && x.a.src === y.a.src && x.a.poster === y.a.poster && x.a.name === y.a.name && x.a.label === y.a.label &&
  x.a.from === y.a.from && x.a.duration === y.a.duration && x.a.aspect === y.a.aspect && x.a.href === y.a.href && x.a.sound === y.a.sound;

const endDrag = (e: DragEvent<HTMLElement>) => e.currentTarget.classList.remove('md-dragging');
const kindWord = (a: DrawerAsset) => (a.kind === 'video' ? 'Clip' : a.kind === 'image' ? 'Picture' : a.sound === 'voice' ? 'Voice' : 'Sound');
/** the drag ghost is the square, not the label under it */
const startDrag = (a: DrawerAsset, e: DragEvent<HTMLElement>) => {
  dragAsset(a, e, e.currentTarget.querySelector<HTMLElement>('.md-frame'));
  const el = e.currentTarget;
  requestAnimationFrame(() => el.classList.add('md-dragging'));
};

function useHoverPlay(a: DrawerAsset) {
  const [hot, setHot] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const enter = (e: RPointerEvent) => {
    if (e.pointerType !== 'mouse' || a.kind !== 'video' || reducedMotion()) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHot(true), 160);
  };
  const leave = () => { window.clearTimeout(timer.current); setHot(false); };
  return { hot, enter, leave };
}

/** A picture or a clip: the square, the media whole inside it, the length bottom-right, the name underneath. */
const Tile = memo(function Tile({ a, on, fresh, onPick, onAdd }: OneProps) {
  const { hot, enter, leave } = useHoverPlay(a);
  const [broken, setBroken] = useState(false);
  const still = stillOf(a);
  const { ar, measure } = useTrueShape(a.id, guessAr(a.kind, a.aspect));
  const name = a.label ?? a.name;
  const pic = (!!still && !broken) || hot;
  return (
    <li className={`md-cell${fresh ? ' md-fresh' : ''}`} data-id={a.id} onPointerEnter={enter} onPointerLeave={leave}>
      <button
        type="button"
        className="md-tile"
        aria-pressed={on}
        aria-label={`${kindWord(a)}: ${name}, ${a.from}${a.duration ? `, ${fmtTime(a.duration)}` : ''}`}
        aria-describedby="md-tile-hint"
        title={`${name} · ${a.from}`}
        draggable
        onDragStart={(e) => { leave(); startDrag(a, e); }}
        onDragEnd={endDrag}
        onClick={(e) => onPick(a.id, e)}
        onDoubleClick={() => onAdd(a)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAdd(a); } }}
      >
        <span className="md-frame">
          {pic ? (
            <span className="md-fit" aria-hidden="true">
              <span className="md-pic" style={arStyle(ar)}>
                {still && !broken ? <img src={still} alt="" loading="lazy" decoding="async" draggable={false} onLoad={measure} onError={() => setBroken(true)} /> : null}
                {hot ? (
                  <video
                    src={a.src}
                    muted
                    loop
                    playsInline
                    autoPlay
                    preload="auto"
                    onLoadedMetadata={still && !broken ? undefined : measure}
                    onPlaying={(e) => e.currentTarget.classList.add('on')}
                  />
                ) : null}
              </span>
            </span>
          ) : (
            <span className="md-ph" aria-hidden="true"><Icon name={a.kind === 'video' ? 'film' : 'image'} size={20} /></span>
          )}
          {a.kind === 'video' ? <span className="pill-dark md-dur" aria-hidden="true">{a.duration ? <span className="mono">{fmtTime(a.duration)}</span> : <Icon name="play" />}</span> : null}
          {on ? <span className="md-check" aria-hidden="true"><Icon name="check" size={12} /></span> : null}
        </span>
        <span className="md-lab" aria-hidden="true">{name}</span>
      </button>
      <span className="md-over">
        <span className="md-acts">
          <button type="button" className="md-add" tabIndex={-1} aria-label={`Add ${name} to ${addTo()}`} title={`Add to ${addTo()}`} onClick={() => onAdd(a)}>
            <Icon name="plus" size={14} />
          </button>
        </span>
      </span>
    </li>
  );
}, sameAsset);

/** Sound, in the same square: a round play button in the middle, its waveform across the lower third, the length
    bottom-right, the name underneath. */
const AudioTile = memo(function AudioTile({ a, on, fresh, onPick, onAdd }: OneProps) {
  const au = useAudio();
  const playing = au.key === a.id && au.playing;
  const name = a.label ?? a.name;
  return (
    <li className={`md-cell${playing ? ' playing' : ''}${fresh ? ' md-fresh' : ''}`} data-id={a.id}>
      <button
        type="button"
        className="md-tile"
        aria-pressed={on}
        aria-label={`${kindWord(a)}: ${name}, ${a.from}${a.duration ? `, ${fmtTime(a.duration)}` : ''}`}
        aria-describedby="md-tile-hint"
        title={`${name} · ${a.from}`}
        draggable
        onDragStart={(e) => startDrag(a, e)}
        onDragEnd={endDrag}
        onClick={(e) => onPick(a.id, e)}
        onDoubleClick={() => onAdd(a)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAdd(a); } }}
      >
        <span className="md-frame">
          <SoundWave seed={a.id} kind={a.sound ?? 'sound'} />
          <span className="pill-dark md-dur" aria-hidden="true">
            <Icon name={a.sound === 'voice' ? 'voice' : 'audio'} />
            {a.duration ? <span className="mono">{fmtTime(a.duration)}</span> : null}
          </span>
          {on ? <span className="md-check" aria-hidden="true"><Icon name="check" size={12} /></span> : null}
        </span>
        <span className="md-lab" aria-hidden="true">{name}</span>
      </button>
      <span className="md-over">
        <button type="button" className="md-play md-cplay" aria-pressed={playing} aria-label={playing ? `Pause ${name}` : `Play ${name}`} title={playing ? 'Pause' : 'Play'} onClick={() => toggleAudio(a.id, a.src)}>
          <Icon name={playing ? 'pause' : 'play'} size={14} />
        </button>
        <span className="md-acts">
          <button type="button" className="md-add" tabIndex={-1} aria-label={`Add ${name} to ${addTo()}`} title={`Add to ${addTo()}`} onClick={() => onAdd(a)}>
            <Icon name="plus" size={14} />
          </button>
        </span>
      </span>
    </li>
  );
}, sameAsset);

/* ---------- list ---------- */
const Row = memo(function Row({ a, on, fresh, onPick, onAdd }: OneProps) {
  const au = useAudio();
  const playing = au.key === a.id && au.playing;
  const still = stillOf(a);
  const name = a.label ?? a.name;
  return (
    <li className={`md-row${on ? ' on' : ''}${fresh ? ' md-fresh' : ''}`} data-id={a.id}>
      {a.kind === 'audio' ? (
        <button type="button" className="md-play sm" aria-pressed={playing} aria-label={playing ? `Pause ${name}` : `Play ${name}`} onClick={() => toggleAudio(a.id, a.src)}>
          <Icon name={playing ? 'pause' : 'play'} size={13} />
        </button>
      ) : (
        <span className="md-row-th" aria-hidden="true">{still ? <img src={still} alt="" loading="lazy" decoding="async" draggable={false} /> : <Icon name="film" size={14} />}</span>
      )}
      <button
        type="button"
        className="md-row-b"
        aria-pressed={on}
        aria-label={`${kindWord(a)}: ${name}, ${a.from}`}
        aria-describedby="md-tile-hint"
        draggable
        onDragStart={(e) => dragAsset(a, e, e.currentTarget.closest<HTMLElement>('.md-row'))}
        onClick={(e) => onPick(a.id, e)}
        onDoubleClick={() => onAdd(a)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onAdd(a); } }}
      >
        <span className="md-row-t ellipsis">{name}</span>
        <span className="md-row-m ellipsis">{a.from}</span>
      </button>
      {a.duration ? <span className="md-row-len mono">{fmtTime(a.duration)}</span> : null}
      <button type="button" className="md-add static" tabIndex={-1} aria-label={`Add ${name} to ${addTo()}`} title={`Add to ${addTo()}`} onClick={() => onAdd(a)}>
        <Icon name="plus" size={14} />
      </button>
    </li>
  );
}, sameAsset);

/* ---------- generating ---------- */
function promptLine(g: Generation) {
  return g.prompt.replace(/\s*References: [^]+$/, '');
}
/** A take being made: the same square, shimmering, with the shape it will have; the prompt underneath. */
const GenTile = memo(function GenTile({ g }: { g: Generation }) {
  const what = g.kind === 'image' ? 'a picture' : g.kind === 'audio' ? 'sound' : 'a clip';
  const line = promptLine(g);
  return (
    <li className="md-cell" data-id={g.id}>
      <div className="md-gen-c" role="img" aria-label={`Generating ${what}: ${line}`}>
        <span className="md-frame md-gen">
          {g.kind !== 'audio' ? <span className="md-fit"><span className="md-pic md-gen-pic" style={arStyle(guessAr(g.kind, g.aspect))} /></span> : null}
          <span className="md-gen-l"><Icon name={g.kind === 'image' ? 'image' : g.kind === 'audio' ? 'audio' : 'film'} size={16} /></span>
          <span className="md-gen-bar" />
        </span>
        <span className="md-lab">{line}</span>
      </div>
    </li>
  );
});
const GenRow = memo(function GenRow({ g }: { g: Generation }) {
  return (
    <li className="md-snd md-gen-row" data-id={g.id} aria-label={`Generating: ${promptLine(g)}`}>
      <span className="md-play ghost" aria-hidden="true"><Icon name={g.kind === 'audio' ? 'audio' : g.kind === 'image' ? 'image' : 'film'} size={14} /></span>
      <span className="md-snd-t"><span className="ellipsis">{promptLine(g)}</span><span className="md-snd-len">Generating</span></span>
      <span className="md-gen-bar" aria-hidden="true" />
    </li>
  );
});

/** for the shell: how many things the Media tab holds */
export function useMediaCount(p: Project): number {
  const local = useLocal(p.id);
  const stored = useProjectAssets(p);
  return stored.length + local.uploads.length;
}

