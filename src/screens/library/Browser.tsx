/* The Library, as the place every file of a workspace can be found (prefix lbb-).

   Three things happen here, and the page is shaped by them:
   - Store: drop files anywhere, or press Upload. Nothing is filed by hand: a file knows its type, its project, who
     added it and when.
   - Browse: everything as pictures, newest first, month by month. A clip plays under the pointer.
   - Find: one field that looks at names, projects, people, months and what a thing was made from; the five types
     as one row of words; a project and a time to narrow by. What the page shows is always the answer so far.
   A click looks at one file large, with where it came from and what it was used in, and puts it into a project.
   The canvases (the brand kit, a board of references) are the third way to look: the last of the three views. */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { actions, fmtTime, sel, useAppState } from '@/data/store';
import type { Aspect, State } from '@/data/types';
import { Link, navigate, routes, setQuery, useLocation } from '@/app/router';
import { Icon } from '@/ui/Icon';
import { Avatar, Menu } from '@/ui/parts';
import { copyText, toast } from '@/ui/toast';
import { keepInLibrary } from './Keep';
import { addFiles, bars, find, fmtDay, fmtSize, monthLabel, removeAssets, restoreAssets, TYPES, useAssets, type Asset, type AssetType, type Query, type When } from './assets';
import './browser.css';

type View = 'grid' | 'list';
const FIRST = 260;
const MORE = 420;

/** Grid, List, Canvas: the same three buttons on the browser and on a canvas, so the way back is where the way in was. */
export function ViewSwitch({ view }: { view: View | 'canvas' }) {
  const go = (v: View | 'canvas') => {
    if (v === view) return;
    if (v === 'canvas') navigate('/library/canvas');
    else if (view === 'canvas') navigate(v === 'list' ? '/library?view=list' : '/library');
    else setQuery({ view: v === 'list' ? 'list' : null });
  };
  return (
    <div className="lbb-views" role="group" aria-label="View">
      {([['grid', 'grid', 'Grid'], ['list', 'list', 'List'], ['canvas', 'frame', 'Canvas']] as const).map(([v, icon, label]) => (
        <button key={v} type="button" aria-pressed={view === v} aria-label={label} title={label} onClick={() => go(v)}><Icon name={icon} size={16} /></button>
      ))}
    </div>
  );
}

export function LibraryBrowser() {
  const s = useAppState();
  const { query } = useLocation();
  const all = useAssets();
  const studio = s.viewer.role === 'studio';

  const q = query.get('q') ?? '';
  const type = (TYPES.some((t) => t.key === query.get('type')) ? query.get('type') : 'all') as AssetType | 'all';
  const project = query.get('project') ?? '';
  const when = (query.get('when') ?? 'any') as When;
  const view: View = query.get('view') === 'list' ? 'list' : 'grid';
  const openId = query.get('a');

  const Q: Query = useMemo(() => ({ q, type, project, when }), [q, type, project, when]);
  const hits = useMemo(() => find(all, Q), [all, Q]);
  // how many of each type the words and filters leave: the row of types says where the answer is
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: 0 };
    find(all, Q, 'type').forEach((a) => { m[a.type] = (m[a.type] ?? 0) + 1; m.all += 1; });
    return m;
  }, [all, Q]);
  const filtered = !!q.trim() || type !== 'all' || !!project || when !== 'any';

  /* ---------- the field ---------- */
  const field = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('.menu, [role="dialog"], .cmdk')) return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // on the page itself, or on one of its tiles (where a closed preview leaves the focus): not in the navigation
      if (el && el !== document.body && !page.current?.contains(el)) return;
      // Esc steps back out one thing at a time: the preview, the selection (each has its own listener), then the words
      if (e.key === 'Escape') {
        if (q && !document.querySelector('.lbb-picked')) { e.preventDefault(); setQuery({ q: null }); }
        return;
      }
      // a letter typed anywhere on the page is a word for the field
      if (e.key === '/' || (e.key.length === 1 && e.key !== ' ')) {
        if (e.key === '/') e.preventDefault();
        field.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [q]);

  /* ---------- how much is drawn: the first screens at once, the rest as the page is scrolled ---------- */
  const [limit, setLimit] = useState(FIRST);
  const sig = `${q}|${type}|${project}|${when}|${view}`;
  useLayoutEffect(() => { setLimit(FIRST); page.current?.scrollTo({ top: 0 }); }, [sig]);
  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = more.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setLimit((n) => n + MORE); }, { root: page.current, rootMargin: '1200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [sig, limit >= hits.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => hits.slice(0, limit), [hits, limit]);
  const groups = useMemo(() => {
    const out: { key: string; items: Asset[] }[] = [];
    shown.forEach((a) => {
      const g = out[out.length - 1];
      if (g && g.key === a.month) g.items.push(a);
      else out.push({ key: a.month, items: [a] });
    });
    return out;
  }, [shown]);

  /* ---------- picking several ---------- */
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const lastPick = useRef<string | null>(null);
  useEffect(() => { setPicked(new Set()); lastPick.current = null; }, [sig]);
  const pick = useCallback((id: string, range: boolean) => {
    setPicked((cur) => {
      const next = new Set(cur);
      const a = lastPick.current ? hits.findIndex((x) => x.id === lastPick.current) : -1;
      const b = hits.findIndex((x) => x.id === id);
      if (range && a >= 0 && b >= 0) hits.slice(Math.min(a, b), Math.max(a, b) + 1).forEach((x) => next.add(x.id));
      else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    lastPick.current = id;
  }, [hits]);
  const anyPicked = picked.size > 0;
  const open = useCallback((id: string, e?: MouseEvent) => {
    // once something is picked, a click picks; a click with Shift or ⌘ always does
    if (anyPicked || e?.shiftKey || e?.metaKey || e?.ctrlKey) { pick(id, !!e?.shiftKey); return; }
    setQuery({ a: id }, { push: true });
  }, [anyPicked, pick]);
  const pickedAssets = useMemo(() => hits.filter((a) => picked.has(a.id)), [hits, picked]);

  /* ---------- bringing files in ---------- */
  const fileInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const bring = (files: File[]) => {
    if (!files.length) return;
    addFiles(files, s);
    setQuery({ q: null, type: null, project: null, when: null });
    toast(files.length === 1 ? `${files[0].name} is in the Library` : `${files.length} files are in the Library`);
  };
  const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
  const drag = {
    onDragEnter: (e: DragEvent) => { if (!hasFiles(e)) return; depth.current += 1; setOver(true); },
    onDragLeave: (e: DragEvent) => { if (!hasFiles(e)) return; depth.current -= 1; if (depth.current <= 0) { depth.current = 0; setOver(false); } },
    onDragOver: (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); },
    onDrop: (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); depth.current = 0; setOver(false); bring([...e.dataTransfer.files]); },
  };

  /* ---------- the two filters ---------- */
  const projects = useMemo(() => {
    const n = new Map<string, number>();
    all.forEach((a) => n.set(a.project, (n.get(a.project) ?? 0) + 1));
    const live = new Set(sel.projects(s).map((p) => p.title));
    const names = [...n.keys()];
    return {
      now: names.filter((x) => live.has(x)).sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0)),
      past: names.filter((x) => !live.has(x)).sort((a, b) => a.localeCompare(b)),
      n,
    };
  }, [all, s.projects, s.workspaceId]); // eslint-disable-line react-hooks/exhaustive-deps
  const months = useMemo(() => {
    const n = new Map<string, number>();
    all.forEach((a) => n.set(a.month, (n.get(a.month) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [all]);
  const years = useMemo(() => [...new Set(months.map(([k]) => k.slice(0, 4)))], [months]);
  const whenLabel = when === 'any' ? 'Any time' : when === 'week' ? 'Past week' : when === 'month' ? 'Past month' : when === 'half' ? 'Past 6 months' : when[0] === 'y' ? when.slice(1) : monthLabel(when.slice(1));
  const num = (n: number) => n.toLocaleString();

  const clear = () => { setQuery({ q: null, type: null, project: null, when: null }); field.current?.focus(); };

  return (
    <div className={`page lbb${over ? ' is-over' : ''}`} ref={page} tabIndex={-1} {...drag}>
      <div className="lbb-head">
        <div className="lbb-bar">
          <label className="lbb-search">
            <Icon name="search" size={18} />
            <input
              ref={field} type="search" value={q} spellCheck={false} autoComplete="off" enterKeyHint="search"
              placeholder={`Search ${num(all.length)} assets`} aria-label="Search the Library"
              onChange={(e) => setQuery({ q: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Escape') { if (q) setQuery({ q: null }); else e.currentTarget.blur(); } }}
            />
            {q ? <button type="button" className="lbb-search-x" onClick={() => { setQuery({ q: null }); field.current?.focus(); }} aria-label="Clear the search"><Icon name="close" size={14} /></button> : <kbd aria-hidden="true">/</kbd>}
          </label>
          <ViewSwitch view={view} />
          {studio ? (
            <>
              <button type="button" className="btn ink sm lbb-up" onClick={() => fileInput.current?.click()}><Icon name="upload" size={15} />Upload</button>
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => { bring([...(e.target.files ?? [])]); e.target.value = ''; }} />
            </>
          ) : null}
        </div>

        <div className="lbb-filters">
          <div className="lbb-types" role="group" aria-label="Type">
            <button type="button" aria-pressed={type === 'all'} onClick={() => setQuery({ type: null })}>All<span className="n">{num(counts.all)}</span></button>
            {TYPES.map((t) => (
              <button key={t.key} type="button" aria-pressed={type === t.key} onClick={() => setQuery({ type: type === t.key ? null : t.key })}>
                {t.many}<span className="n">{num(counts[t.key] ?? 0)}</span>
              </button>
            ))}
          </div>
          <span className="lbb-sp" />
          <Menu
            align="end" width={300}
            items={[
              { label: 'Any project', checked: !project, onSelect: () => setQuery({ project: null }) },
              'sep',
              ...(projects.now.length ? [{ header: 'Current' } as const, ...projects.now.map((p) => ({ label: p, hint: num(projects.n.get(p) ?? 0), checked: project === p, onSelect: () => setQuery({ project: p }) }))] : []),
              ...(projects.past.length ? [{ header: 'Finished' } as const, ...projects.past.map((p) => ({ label: p, hint: num(projects.n.get(p) ?? 0), checked: project === p, onSelect: () => setQuery({ project: p }) }))] : []),
            ]}
            trigger={(t) => <button type="button" className={`lbb-f${project ? ' on' : ''}`} {...t}><span className="ellipsis">{project || 'Any project'}</span><Icon name="chevronDown" size={13} /></button>}
          />
          <Menu
            align="end" width={240}
            items={[
              { label: 'Any time', checked: when === 'any', onSelect: () => setQuery({ when: null }) },
              { label: 'Past week', checked: when === 'week', onSelect: () => setQuery({ when: 'week' }) },
              { label: 'Past month', checked: when === 'month', onSelect: () => setQuery({ when: 'month' }) },
              { label: 'Past 6 months', checked: when === 'half', onSelect: () => setQuery({ when: 'half' }) },
              'sep',
              ...years.map((y) => ({ label: y, checked: when === `y${y}`, onSelect: () => setQuery({ when: `y${y}` }) })),
              'sep',
              ...months.map(([k, n]) => ({ label: monthLabel(k), hint: num(n), checked: when === `m${k}`, onSelect: () => setQuery({ when: `m${k}` }) })),
            ]}
            trigger={(t) => <button type="button" className={`lbb-f${when !== 'any' ? ' on' : ''}`} {...t}><span>{whenLabel}</span><Icon name="chevronDown" size={13} /></button>}
          />
        </div>
      </div>

      <div className="lbb-body">
        {filtered ? (
          <p className="lbb-count" role="status">
            {hits.length ? `${num(hits.length)} ${hits.length === 1 ? 'asset' : 'assets'}` : 'Nothing matches'}
            <button type="button" className="lbb-clear" onClick={clear}>Clear</button>
          </p>
        ) : null}

        {!hits.length ? (
          <div className="lbb-none">
            {all.length ? (
              <>
                <b>Nothing matches{q.trim() ? ` “${q.trim()}”` : ''}</b>
                <span>Search looks at names, projects, people, months and what a file was made from. Try fewer words{type !== 'all' || project || when !== 'any' ? ', or take a filter off' : ''}.</span>
              </>
            ) : (
              <>
                <b>The Library is empty</b>
                <span>Drop files here. Everything made or uploaded in a project shows up by itself.</span>
              </>
            )}
          </div>
        ) : view === 'grid' ? (
          groups.map((g) => (
            <section key={g.key} className="lbb-month" aria-label={monthLabel(g.key)}>
              <h2 className="lbb-month-h">{monthLabel(g.key)}</h2>
              <div className="lbb-grid">
                {g.items.map((a) => <Tile key={a.id} a={a} picked={picked.has(a.id)} picking={anyPicked} onOpen={open} onPick={pick} />)}
              </div>
            </section>
          ))
        ) : (
          <List s={s} items={shown} picked={picked} picking={anyPicked} onOpen={open} onPick={pick} />
        )}
        {limit < hits.length ? <div ref={more} className="lbb-more" aria-hidden="true" /> : null}
      </div>

      {anyPicked ? <Picked s={s} items={pickedAssets} onDone={() => setPicked(new Set())} /> : null}
      {over ? <div className="lbb-veil" aria-hidden="true"><span><Icon name="upload" size={18} />Drop to add to the Library</span></div> : null}
      {openId ? <Preview s={s} list={hits} id={openId} all={all} /> : null}
    </div>
  );
}

/* ---------- one asset, as a picture ---------- */

type TileProps = { a: Asset; picked: boolean; picking: boolean; onOpen: (id: string, e?: MouseEvent) => void; onPick: (id: string, range: boolean) => void };

const Tile = memo(function Tile({ a, picked, picking, onOpen, onPick }: TileProps) {
  const [play, setPlay] = useState(false);
  const timer = useRef(0);
  const enter = (e: React.PointerEvent) => {
    if (a.type !== 'video' || !a.src || e.pointerType !== 'mouse') return;
    timer.current = window.setTimeout(() => setPlay(true), 220);
  };
  const leave = () => { window.clearTimeout(timer.current); setPlay(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const label = `${a.name}.${a.ext}`;
  return (
    <div className={`lbb-t t-${a.type}${picked ? ' is-picked' : ''}${picking ? ' is-picking' : ''}`} style={{ '--ar': a.ar } as CSSProperties} onPointerEnter={enter} onPointerLeave={leave}>
      <button type="button" className="lbb-t-a" onClick={(e) => onOpen(a.id, e)} aria-label={`${label}, ${a.project}`}>
        <Face a={a} play={play} />
        {a.type === 'video' || a.type === 'image' ? <span className="lbb-t-cap"><span className="ellipsis">{a.name}</span></span> : null}
        {a.type === 'video' && a.duration ? <span className="lbb-t-d">{fmtTime(a.duration)}</span> : null}
      </button>
      <button type="button" className="lbb-ck" role="checkbox" aria-checked={picked} aria-label={`Select ${label}`} onClick={(e) => onPick(a.id, e.shiftKey)}><Icon name="check" size={12} /></button>
    </div>
  );
});

/** What an asset looks like when it is small: its picture, its sound, its first lines, or its kind. */
function Face({ a, play }: { a: Asset; play?: boolean }) {
  if (a.type === 'video' || a.type === 'image') {
    return (
      <>
        {a.thumb ? <img src={a.thumb} alt="" loading="lazy" decoding="async" style={{ objectPosition: a.pos }} /> : <span className="lbb-t-none"><Icon name={a.type === 'video' ? 'film' : 'image'} size={20} /></span>}
        {play && a.src ? <video src={a.src} muted autoPlay loop playsInline preload="auto" style={{ objectPosition: a.pos }} onPlaying={(e) => e.currentTarget.setAttribute('data-on', '')} /> : null}
      </>
    );
  }
  if (a.type === 'audio') {
    return (
      <span className="lbb-snd">
        <span className="lbb-wave" aria-hidden="true">{bars(a.id).map((h, i) => <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />)}</span>
        <span className="lbb-t-n"><span className="ellipsis">{a.name}</span><small>{a.duration ? fmtTime(a.duration) : a.ext}</small></span>
      </span>
    );
  }
  if (a.type === 'code') {
    return (
      <span className="lbb-code">
        <pre aria-hidden="true">{(a.text ?? '').split('\n').slice(0, 7).join('\n')}</pre>
        <span className="lbb-t-n"><span className="ellipsis">{a.name}.{a.ext}</span></span>
      </span>
    );
  }
  return (
    <span className="lbb-file">
      <span className="lbb-ext" aria-hidden="true">{a.ext || 'file'}</span>
      <span className="lbb-t-n"><span className="ellipsis">{a.name}</span></span>
    </span>
  );
}

/* ---------- the same assets as rows: for names, sizes and dates ---------- */

type SortKey = 'at' | 'name' | 'project' | 'size';

function List({ s, items, picked, picking, onOpen, onPick }: { s: State; items: Asset[]; picked: Set<string>; picking: boolean; onOpen: (id: string, e?: MouseEvent) => void; onPick: (id: string, range: boolean) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'at', dir: -1 });
  const rows = useMemo(() => {
    if (sort.key === 'at' && sort.dir === -1) return items;
    const by: Record<SortKey, (a: Asset, b: Asset) => number> = {
      at: (a, b) => a.at.localeCompare(b.at), name: (a, b) => a.name.localeCompare(b.name), project: (a, b) => a.project.localeCompare(b.project), size: (a, b) => a.size - b.size,
    };
    return [...items].sort((a, b) => by[sort.key](a, b) * sort.dir);
  }, [items, sort]);
  const head = (key: SortKey, label: string, cls = '') => (
    <button type="button" className={`lbb-lh ${cls}`} aria-pressed={sort.key === key} onClick={() => setSort((c) => (c.key === key ? { key, dir: c.dir === 1 ? -1 : 1 } : { key, dir: key === 'at' || key === 'size' ? -1 : 1 }))}>
      {label}{sort.key === key ? <Icon name={sort.dir === 1 ? 'chevronUp' : 'chevronDown'} size={12} /> : null}
    </button>
  );
  return (
    <div className={`lbb-list${picking ? ' is-picking' : ''}`} role="table" aria-label="Assets">
      <div className="lbb-lr lbb-lhr" role="row">
        <span />
        {head('name', 'Name')}
        {head('project', 'Project', 'c-proj')}
        <span className="lbb-lh c-by">Added by</span>
        {head('at', 'Added', 'c-at')}
        {head('size', 'Size', 'c-size')}
      </div>
      {rows.map((a) => {
        const who = sel.person(s, a.by);
        const t = TYPES.find((x) => x.key === a.type)!;
        return (
          <div key={a.id} className={`lbb-lr${picked.has(a.id) ? ' is-picked' : ''}`} role="row">
            <button type="button" className="lbb-ck" role="checkbox" aria-checked={picked.has(a.id)} aria-label={`Select ${a.name}`} onClick={(e) => onPick(a.id, e.shiftKey)}><Icon name="check" size={12} /></button>
            <button type="button" className="lbb-ln" onClick={(e) => onOpen(a.id, e)}>
              <span className={`lbb-lt t-${a.type}`}>{a.thumb ? <img src={a.thumb} alt="" loading="lazy" decoding="async" /> : <Icon name={t.icon} size={15} />}</span>
              <span className="ellipsis">{a.name}<small>.{a.ext}</small></span>
            </button>
            <span className="c-proj ellipsis">{a.project}</span>
            <span className="c-by"><Avatar person={who} size="xs" /><span className="ellipsis">{who.short}</span></span>
            <span className="c-at">{fmtDay(a.at)}</span>
            <span className="c-size">{fmtSize(a.size)}</span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- putting assets into a project ---------- */

const aspectOf = (a: Asset): Aspect => (a.ar < 0.7 ? '9:16' : a.ar < 0.9 ? '4:5' : a.ar < 1.2 ? '1:1' : '16:9');
const usable = (a: Asset) => (a.type === 'video' || a.type === 'image' || a.type === 'audio') && !!a.src;

function addTo(projectId: string, title: string, items: Asset[]) {
  const ok = items.filter(usable);
  if (!ok.length) { toast('Only videos, images and sound can go into a project’s media'); return; }
  const ids = actions.bringIn(projectId, ok.map((a) => ({ kind: a.type as 'video' | 'image' | 'audio', name: a.name, src: a.src!, poster: a.type === 'video' ? a.thumb : undefined, duration: a.duration, aspect: aspectOf(a) })));
  toast(`${ok.length === 1 ? ok[0].name : `${ok.length} assets`} added to ${title}`, { action: { label: 'Undo', run: () => { actions.removeGenerations(ids); } }, ms: 6000 });
}

function projectItems(s: State, run: (id: string, title: string) => void) {
  const all = sel.projects(s);
  const rank = (id: string) => { const i = s.recent.indexOf(id); return i < 0 ? 999 : i; };
  return [...all].sort((a, b) => rank(a.id) - rank(b.id) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 12).map((p) => ({ label: p.title, onSelect: () => run(p.id, p.title) }));
}

function download(a: Asset) {
  const name = `${a.name}.${a.ext}`;
  const url = a.src ?? (a.text ? URL.createObjectURL(new Blob([a.text], { type: 'text/plain' })) : '');
  if (!url) { toast('This demo file has nothing in it to download'); return; }
  const link = document.createElement('a');
  link.href = url; link.download = name; link.rel = 'noopener';
  document.body.appendChild(link); link.click(); link.remove();
  if (!a.src) window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function remove(items: Asset[], after?: () => void) {
  const ids = removeAssets(items.map((a) => a.id));
  after?.();
  toast(items.length === 1 ? `Removed ${items[0].name}` : `Removed ${items.length} assets`, { action: { label: 'Undo', run: () => restoreAssets(ids) }, ms: 6000 });
}

/** What can be done with the ones that are picked. It is only on the page while something is. */
function Picked({ s, items, onDone }: { s: State; items: Asset[]; onDone: () => void }) {
  const studio = s.viewer.role === 'studio';
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.menu, [role="dialog"]')) onDone(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onDone]);
  return (
    <div className="lbb-picked" role="toolbar" aria-label="Selected assets">
      <span className="lbb-picked-n">{items.length} selected</span>
      <Menu placement="top" width={280} items={[{ header: 'Add to a project' }, ...projectItems(s, (id, title) => { addTo(id, title, items); onDone(); })]} trigger={(t) => <button type="button" className="btn ink sm" {...t}>Add to a project</button>} />
      <button type="button" className="btn sm ghost" onClick={() => items.forEach(download)}>Download</button>
      {studio ? <button type="button" className="btn sm ghost" onClick={() => remove(items, onDone)}>Remove</button> : null}
      <button type="button" className="ib sm" onClick={onDone} aria-label="Clear the selection" title="Clear"><Icon name="close" size={14} /></button>
    </div>
  );
}

/* ---------- one asset, large: what it is, where it came from, what it was used in ---------- */

/** the cuts an asset was used in: real ones of this workspace, the same every time for one asset */
function usedInOf(s: State, a: Asset): { label: string; href: string }[] {
  if (!a.usedIn) return [];
  const cuts = sel.projects(s).flatMap((p) => {
    const v = sel.latest(s, p.id);
    return v ? [{ label: `${p.title}, v${v.n}`, href: routes.project(p.id, { v: v.n }), own: p.id === a.projectId }] : [];
  });
  if (!cuts.length) return [];
  let h = 0;
  for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) >>> 0;
  const own = cuts.filter((c) => c.own);
  const rest = cuts.filter((c) => !c.own);
  const out = [...own];
  for (let i = 0; out.length < Math.min(a.usedIn, cuts.length) && i < rest.length; i++) out.push(rest[(h + i) % rest.length]);
  return [...new Map(out.map((c) => [c.href, c])).values()];
}

function Preview({ s, list, id, all }: { s: State; list: Asset[]; id: string; all: Asset[] }) {
  const at = list.findIndex((a) => a.id === id);
  const a = at >= 0 ? list[at] : all.find((x) => x.id === id);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setQuery({ a: null }), []);
  const step = useCallback((d: 1 | -1) => { const n = list[at + d]; if (at >= 0 && n) setQuery({ a: n.id }); }, [list, at]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    return () => { if (before && document.contains(before)) before.focus(); };
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('.menu')) return;
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable="true"]');
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (typing) return;
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [close, step]);
  // the address named an asset that is gone: the page behind is the answer
  useEffect(() => { if (!a) close(); }, [a, close]);
  if (!a) return null;

  const who = sel.person(s, a.by);
  const t = TYPES.find((x) => x.key === a.type)!;
  const used = usedInOf(s, a);
  const facts = [t.one, a.duration ? fmtTime(a.duration) : null, fmtSize(a.size)].filter(Boolean).join(' · ');
  const studio = s.viewer.role === 'studio';

  return createPortal(
    <div className="lbb-pv" role="dialog" aria-modal="true" aria-label={`${a.name}.${a.ext}`} ref={box} tabIndex={-1}>
      <div className="lbb-pv-scrim" onClick={close} />
      <div className="lbb-pv-stage" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
        {at > 0 ? <button type="button" className="lbb-pv-step prev" onClick={() => step(-1)} aria-label="Previous asset" title="Previous (←)"><Icon name="chevronLeft" /></button> : null}
        <div className={`lbb-pv-media t-${a.type}`} key={a.id}>
          {a.type === 'video' && a.src ? <video src={a.src} poster={a.thumb} controls autoPlay loop playsInline />
            : a.type === 'image' && a.src ? <img src={a.src} alt={a.name} />
            : a.type === 'audio' ? (
              <div className="lbb-pv-snd">
                <span className="lbb-wave" aria-hidden="true">{bars(a.id, 72).map((h, i) => <i key={i} style={{ height: `${Math.round(h * 100)}%` }} />)}</span>
                {a.src ? <audio src={a.src} controls autoPlay /> : null}
              </div>
            ) : a.type === 'code' ? <pre className="lbb-pv-code">{a.text}</pre>
            : <div className="lbb-pv-file"><span className="lbb-ext">{a.ext || 'file'}</span><span>{fmtSize(a.size)}</span></div>}
        </div>
        {at >= 0 && at < list.length - 1 ? <button type="button" className="lbb-pv-step next" onClick={() => step(1)} aria-label="Next asset" title="Next (→)"><Icon name="chevronRight" /></button> : null}
      </div>

      <aside className="lbb-pv-side">
        <div className="lbb-pv-h">
          <h2>{a.name}<small>.{a.ext}</small></h2>
          <Menu
            align="end" width={240}
            items={[
              { label: 'Copy link', icon: 'link', onSelect: () => void copyText(window.location.href, 'Link copied') },
              ...(a.href ? [{ label: a.made === 'Saved' ? 'Open on its canvas' : 'Open in the Editor', icon: 'external', onSelect: () => navigate(a.href!) }] : []),
              ...(studio && a.made !== 'Saved' && a.thumb && (a.type === 'image' || a.type === 'video') ? [{ label: 'Keep as a reference', icon: 'library', onSelect: () => keepInLibrary({ src: a.thumb!, name: a.name.split(',')[0], projectId: a.projectId ?? '', prompt: a.prompt, video: a.type === 'video' ? a.src : undefined }) }] : []),
              ...(studio && a.made !== 'Saved' && a.made !== 'Rendered' ? ['sep' as const, { label: 'Remove from the Library', icon: 'trash', danger: true, onSelect: () => remove([a], close) }] : []),
            ]}
            trigger={(tr) => <button type="button" className="ib sm" {...tr} aria-label="More"><Icon name="more" size={16} /></button>}
          />
          <button type="button" className="ib sm" onClick={close} aria-label="Close" title="Close (Esc)"><Icon name="close" size={16} /></button>
        </div>
        <p className="lbb-pv-facts">{facts}</p>

        <div className="lbb-pv-acts">
          {usable(a) ? (
            <Menu width={280} items={[{ header: 'Add to a project' }, ...projectItems(s, (pid, title) => addTo(pid, title, [a]))]} trigger={(tr) => <button type="button" className="btn ink" {...tr}><Icon name="plus" size={16} />Add to a project</button>} />
          ) : a.type === 'code' && a.text ? (
            <button type="button" className="btn ink" onClick={() => void copyText(a.text!, 'Copied')}><Icon name="copy" size={16} />Copy</button>
          ) : null}
          <button type="button" className="btn" onClick={() => download(a)}><Icon name="download" size={16} />Download</button>
        </div>

        <dl className="lbb-pv-dl">
          <dt>{a.made === 'Saved' ? 'Canvas' : 'Project'}</dt>
          <dd>{a.projectId ? <Link to={routes.project(a.projectId)} className="lbb-pv-link">{a.project}</Link> : a.href && a.made === 'Saved' ? <Link to={a.href} className="lbb-pv-link">{a.project}</Link> : a.project}</dd>
          <dt>{a.made}</dt>
          <dd className="lbb-pv-who"><Avatar person={who} size="xs" /><span>{who.name}, {fmtDay(a.at)}</span></dd>
          {used.length ? (
            <>
              <dt>Used in</dt>
              <dd className="lbb-pv-used">{used.map((u) => <Link key={u.href} to={u.href} className="lbb-pv-link">{u.label}</Link>)}</dd>
            </>
          ) : null}
          {a.prompt ? (<><dt>Prompt</dt><dd className="lbb-pv-prompt">{a.prompt}</dd></>) : null}
          {a.made === 'Saved' && a.text && a.type !== 'code' ? (<><dt>About</dt><dd className="lbb-pv-prompt">{a.text}</dd></>) : null}
        </dl>
        {at >= 0 ? <p className="lbb-pv-n">{(at + 1).toLocaleString()} of {list.length.toLocaleString()}</p> : null}
      </aside>
    </div>,
    document.body,
  );
}
