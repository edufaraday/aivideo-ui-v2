/* The references sheet: the Library in miniature, inside the console. Two places to look, this project's media and
   the Library, drawn with the Library's own objects at the panel's size (its kinds, its folders, its things). One
   field searches the place you are in; a folder is gone into, with the way back above. Nothing here leaves the
   console: a pick lands in the slot that asked for it. */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { fmtTime, KIND_LABEL, sel, useAppState } from '@/data/store';
import type { Library, LibraryItem, LibraryKind, Project } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { Segmented } from '@/ui/parts';
import { stillOf, type DrawerAsset } from './assets';
import { above, childrenOf, isIn, nameOf } from './folders';
import type { RefType } from './console';
import type { PromptRef } from './shared';
import '@/ui/folder.css';
import './minilib.css';

type Place = 'project' | 'library';
type Thing = { id: string; name: string; type: RefType; thumb?: string; /** said in its tooltip */ meta?: string; /** a clip's or a sound's length */ dur?: string };
/** where you are in the Library: its front, one kind, or inside a folder */
type At = { kind?: LibraryKind; lib?: string };
/* the kinds on the Library's own front, in its order */
const SHELVES: LibraryKind[] = ['character', 'style', 'voice', 'product'];
const SHOW = 48;

/* a voice or a sound is followed as sound, footage kept as a file as a clip, and everything else (a character, a
   product, a style, the brand) as its picture, even where it also has a clip to show itself by */
const typeOfItem = (i: LibraryItem): RefType => (i.audio || i.kind === 'voice' ? 'audio' : i.kind === 'file' && i.video ? 'video' : 'image');
const thingOfItem = (i: LibraryItem): Thing => ({ id: i.id, name: i.name, type: typeOfItem(i), thumb: i.images[0], meta: KIND_LABEL[i.kind].one });
const thingOfAsset = (a: DrawerAsset): Thing => { const dur = a.kind !== 'image' && a.duration ? fmtTime(a.duration) : undefined; return { id: a.id, name: a.label ?? a.name, type: a.kind, thumb: stillOf(a), meta: dur, dur }; };

export function MiniLibrary({ project: p, assets, folders, folderOf, types, picked, tray, multi, label, onPick, onClose }: {
  project: Project;
  /** everything in this project's media */
  assets: DrawerAsset[];
  /** the panel's folders, as paths */
  folders: string[];
  folderOf: (a: DrawerAsset) => string | undefined;
  /** what this slot takes */
  types: RefType[];
  picked: string[];
  /** what is picked so far, shown above the shelves so that any of it can be taken out without looking for it */
  tray?: PromptRef[];
  /** several can be picked: the sheet stays open and counts */
  multi?: { n: number; max: number };
  label: string;
  onPick: (r: PromptRef) => void;
  onClose: () => void;
}) {
  const s = useAppState();
  const takes = (t: Thing) => types.includes(t.type) && (t.type !== 'image' || !!t.thumb);
  const mine = useMemo(() => assets.filter((a) => takes(thingOfAsset(a))), [assets, types.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => sel.library(s, undefined, p.workspaceId).filter((i) => takes(thingOfItem(i))), [s, p.workspaceId, types.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const libs = sel.libraries(s, p.workspaceId);

  const [place, setPlace] = useState<Place>(mine.length ? 'project' : 'library');
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | null>(null);
  const [at, setAt] = useState<At>({});
  const field = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { field.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [place, folder, at, q]);

  const term = q.trim().toLowerCase();
  const hit = (name: string, more = '') => !term || name.toLowerCase().includes(term) || more.toLowerCase().includes(term);

  /* ---------- this project ---------- */
  const inFolder = (a: DrawerAsset, f: string) => { const x = folderOf(a); return !!x && isIn(x, f); };
  const projFolders = term ? folders.filter((f) => hit(nameOf(f)) && mine.some((a) => inFolder(a, f))) : childrenOf(folders, folder).filter((f) => mine.some((a) => inFolder(a, f)));
  const projThings = (term ? mine.filter((a) => hit(a.label ?? a.name, a.prompt ?? '')) : mine.filter((a) => (folderOf(a) ?? null) === folder)).map(thingOfAsset);

  /* ---------- the Library ---------- */
  const inside = (id: string): Set<string> => {
    const ids = new Set([id]);
    for (let grew = true; grew;) { grew = false; libs.forEach((l) => { if (l.parentId && ids.has(l.parentId) && !ids.has(l.id)) { ids.add(l.id); grew = true; } }); }
    return ids;
  };
  const deep = (id: string) => { const ids = inside(id); return items.filter((i) => i.libraryId && ids.has(i.libraryId)); };
  const lib = at.lib ? libs.find((l) => l.id === at.lib) : undefined;
  const libFolders = (term ? libs.filter((l) => hit(l.name)) : libs.filter((l) => (lib ? l.parentId === lib.id : !at.kind && !l.parentId))).filter((l) => deep(l.id).length);
  const libThings = (term
    ? items.filter((i) => hit(i.name, `${KIND_LABEL[i.kind].one} ${i.tags.join(' ')}`))
    : lib ? items.filter((i) => i.libraryId === lib.id)
      : at.kind ? items.filter((i) => i.kind === at.kind)
        : items.filter((i) => i.usedIn.includes(p.id) && i.kind !== 'brand')).map(thingOfItem);
  const front = place === 'library' && !term && !lib && !at.kind;
  const brand = front ? items.filter((i) => i.kind === 'brand').map(thingOfItem) : [];
  const shelves = SHELVES.map((k) => ({ k, items: items.filter((i) => i.kind === k) })).filter((x) => x.items.length);

  /* ---------- the way back ---------- */
  const trail: { name: string; go: () => void }[] = place === 'project'
    ? (folder ? [{ name: 'This project', go: () => setFolder(null) }, ...above(folder).map((f) => ({ name: nameOf(f), go: () => setFolder(f) })), { name: nameOf(folder), go: () => {} }] : [])
    : lib ? [{ name: 'Library', go: () => setAt({}) }, ...libTrail(libs, lib).map((l) => ({ name: l.name, go: () => setAt({ lib: l.id }) })), { name: lib.name, go: () => {} }]
      : at.kind ? [{ name: 'Library', go: () => setAt({}) }, { name: KIND_LABEL[at.kind].many, go: () => {} }] : [];
  const back = trail.length > 1 ? trail[trail.length - 2].go : null;

  const things = place === 'project' ? projThings : libThings;
  const nothing = !things.length && !brand.length && !(place === 'project' ? projFolders.length : libFolders.length) && !(front && shelves.length);

  const tile = (t: Thing) => {
    const on = picked.includes(t.id);
    const full = !on && !!multi && multi.n >= multi.max;
    return (
      <li key={t.id}>
        <button
          type="button"
          className="ml-i"
          data-type={t.type}
          aria-pressed={on}
          aria-disabled={full || undefined}
          aria-label={`${on ? 'Remove' : 'Use'} ${t.name}`}
          title={full ? `${multi!.max} at most` : t.meta ? `${t.name} · ${t.meta}` : t.name}
          onClick={() => { if (!full) onPick({ id: t.id, name: t.name, thumb: t.thumb, type: t.type }); }}
        >
          <span className="ml-pv">
            {t.thumb ? <img src={t.thumb} alt="" loading="lazy" decoding="async" draggable={false} /> : <Wave seed={t.id} />}
            {t.type === 'video' ? <span className="ml-clip mono">{t.dur ?? <Icon name="play" size={10} />}</span> : null}
            {on ? <span className="ml-on" aria-hidden="true"><Icon name="check" size={12} /></span> : null}
          </span>
          <span className="ml-l ellipsis">{t.name}</span>
        </button>
      </li>
    );
  };

  return (
    <div className="ml" role="dialog" aria-label={label}>
      <div className="ml-h">
        <label className="ml-search">
          <Icon name="search" size={15} />
          <input
            ref={field}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape' && q) { e.preventDefault(); e.stopPropagation(); setQ(''); } }}
            placeholder={place === 'project' ? 'Search this project' : 'Search the Library'}
            aria-label={place === 'project' ? 'Search this project' : 'Search the Library'}
            spellCheck={false}
            autoComplete="off"
          />
          {q ? <button type="button" className="ml-search-x" onClick={() => { setQ(''); field.current?.focus(); }} aria-label="Clear the search"><Icon name="close" size={12} /></button> : null}
        </label>
        {multi ? <span className="ml-n mono" aria-label={`${multi.n} of ${multi.max} picked`}>{multi.n}/{multi.max}</span> : null}
        {multi ? <button type="button" className="btn xs" onClick={onClose}>Done</button>
          : <button type="button" className="ib sm" onClick={onClose} aria-label="Close" title="Close"><Icon name="close" size={14} /></button>}
      </div>

      <div className="ml-where">
        {trail.length ? (
          <nav className="ml-trail" aria-label="Where you are">
            <button type="button" className="ib sm" onClick={() => back?.()} aria-label="Back" title="Back"><Icon name="chevronLeft" size={15} /></button>
            {trail.map((c, i) => (i < trail.length - 1
              ? <span key={i} className="ml-crumb"><button type="button" onClick={c.go}>{c.name}</button><i aria-hidden="true">/</i></span>
              : <b key={i} className="ellipsis">{c.name}</b>))}
          </nav>
        ) : (
          <Segmented size="sm" label="Where to look" value={place} onChange={(v) => { setPlace(v); setQ(''); }} options={[{ value: 'project', label: 'This project' }, { value: 'library', label: 'Library' }]} />
        )}
      </div>

      {tray?.length ? (
        <ul className="ml-tray" aria-label="Picked">
          {tray.map((r) => (
            <li key={r.id} className="ml-tray-i" title={r.name}>
              {r.thumb ? <img src={r.thumb} alt="" loading="lazy" decoding="async" draggable={false} /> : <Wave seed={r.id} n={7} />}
              <button type="button" onClick={() => onPick(r)} aria-label={`Remove ${r.name}`}><Icon name="close" size={10} /></button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="ml-b" ref={body}>
        {front && shelves.length ? (
          <ul className="ml-kinds" aria-label="Kinds">
            {shelves.map(({ k, items: xs }) => (
              <li key={k}>
                <button type="button" className={`ml-kind k-${k}`} onClick={() => setAt({ kind: k })} aria-label={`${KIND_LABEL[k].many}, ${xs.length}`}>
                  <span className="ml-kind-pv" aria-hidden="true">
                    {k === 'voice' ? <Wave seed={xs[0].id} /> : xs.filter((i) => i.images[0]).slice(0, 3).map((i, n) => <img key={i.id} src={i.images[0]} alt="" loading="lazy" draggable={false} style={{ '--i': n } as CSSProperties} />)}
                  </span>
                  <span className="ml-kind-t"><b className="ellipsis">{KIND_LABEL[k].many}</b></span>
                  <span className="ml-kind-n mono" aria-hidden="true">{xs.length}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        {(place === 'project' ? projFolders.length : libFolders.length) ? (
          <Group title={term || front ? 'Folders' : undefined}>
            <ul className="ml-folders">
              {place === 'project'
                ? projFolders.map((f) => {
                  const inIt = mine.filter((a) => inFolder(a, f));
                  return <li key={f}><Folder name={nameOf(f)} n={inIt.length} peek={inIt.map(stillOf).filter((x): x is string => !!x).slice(0, 3)} onOpen={() => { setFolder(f); setQ(''); }} /></li>;
                })
                : libFolders.map((l) => {
                  const inIt = deep(l.id);
                  return <li key={l.id}><Folder name={l.name} n={inIt.length} peek={inIt.map((i) => i.images[0]).filter(Boolean).slice(0, 3)} onOpen={() => { setAt({ lib: l.id }); setQ(''); }} /></li>;
                })}
            </ul>
          </Group>
        ) : null}

        {brand.length ? <Group title="Brand"><ul className="ml-g">{brand.slice(0, 8).map(tile)}</ul></Group> : null}

        {things.length ? (
          <Group title={front ? 'Used in this project' : term && (place === 'project' ? projFolders.length : libFolders.length) ? 'Media' : undefined} n={term ? things.length : undefined}>
            <ul className="ml-g">{things.slice(0, SHOW).map(tile)}</ul>
            {things.length > SHOW ? <p className="ml-more">{SHOW} of {things.length.toLocaleString()}</p> : null}
          </Group>
        ) : null}

        {nothing ? <p className="ml-none">{term ? `No match for “${q.trim()}”` : place === 'project' ? 'Nothing here yet' : 'Nothing in the Library yet'}</p> : null}
      </div>
    </div>
  );
}

/** the folders above a Library folder, from the top down */
function libTrail(libs: Library[], l: Library): Library[] {
  const out: Library[] = [];
  for (let x = l.parentId ? libs.find((y) => y.id === l.parentId) : undefined; x; x = x.parentId ? libs.find((y) => y.id === x!.parentId) : undefined) out.unshift(x);
  return out;
}

function Group({ title, n, children }: { title?: string; n?: number; children: ReactNode }) {
  return (
    <section className="ml-sec">
      {title ? <h4 className="ml-sh">{title}{n !== undefined ? <span className="n">{n}</span> : null}</h4> : null}
      {children}
    </section>
  );
}

/** the folder object of the Library and of Projects (src/ui/folder.css), at the sheet's size */
function Folder({ name, n, peek, onOpen }: { name: string; n: number; peek: string[]; onOpen: () => void }) {
  return (
    <button type="button" className="md-fold" onClick={onOpen} aria-label={`${name}, ${n} inside. Open`} title={name}>
      <span className={`lf-folder is-mini n${peek.length}`}>
        <span className="lf-folder-back" aria-hidden="true" />
        <span className="lf-sheets" aria-hidden="true">
          {peek.map((src, i) => <span key={src + i} className="lf-sheet" style={{ '--i': i } as CSSProperties}><img src={src} alt="" loading="lazy" decoding="async" draggable={false} /></span>)}
        </span>
        <span className="lf-folder-front"><b className="ellipsis">{name}</b><span className="lf-folder-m ellipsis">{n}</span></span>
      </span>
    </button>
  );
}

/** a sound has no picture: its tile is a wave, the same for the same sound */
export function Wave({ seed, n = 13 }: { seed: string; n?: number }) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const bars = Array.from({ length: n }, (_, i) => { h = (h * 1664525 + 1013904223) >>> 0; const edge = 1 - Math.abs(i - (n - 1) / 2) / (n / 2); return 0.22 + 0.78 * edge * (0.45 + ((h >>> 8) % 100) / 180); });
  return <span className="ml-wave" aria-hidden="true">{bars.map((b, i) => <i key={i} style={{ height: `${Math.round(Math.min(1, b) * 100)}%` }} />)}</span>;
}
