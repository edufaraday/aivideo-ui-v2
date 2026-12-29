/* "/" : reach anything that exists, from where you are writing.

   One small window for every place that asks "which one?": projects, boards, Storage, conversations, folders.
   Storage is walked as it is: Library first, then the folders, each gone into with the way back above.
   It is searched the moment it opens (the caret is already in its field), narrowed by kind with Tab, walked with
   the arrows, and what the arrows stand on shows itself on the right, as the thing it is: a clip or a render
   plays, a picture is the picture, a voice is a wave that can be heard. Nothing the list already says is repeated.
   Enter takes it. With hundreds of projects and thousands of files it works the same way; only the counts grow.
   `multi` keeps it open and ticks what is chosen (the references of a generation). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { fmtAgo, sel, useAppState } from '@/data/store';
import { ADS, feed, INTEGRATIONS, isAds, isConnected } from '@/data/integrations';
import { navigate } from '@/app/router';
import { IntegrationMark } from './IntegrationMark';
import { Avatar } from './parts';
import { REF_KINDS, refInfo, searchRefs, type RefInfo } from '@/data/refs';
import type { RefKind, State } from '@/data/types';
import { storageAt, type Dir, type Where } from '@/screens/library/browse';
import { Icon, type IconName } from './Icon';
import './refpicker.css';
import { ratioValue, skillOf } from '@/screens/home/skills';
import { SkillPicture } from '@/screens/home/SkillPanel';

export type RefPickerClose = { picked?: boolean; /** closed by Backspace in an empty field */ backspace?: boolean };
/** a line of the list: something to take, or a folder of Storage to go into */
type Row = { key: string; info?: RefInfo; dir?: Dir };

export function RefPicker({ anchor, kinds, picked = [], multi, max, label = 'Search projects, Storage, connected sources', place = 'auto', width, onPick, onClose }: {
  /** it opens under this element's left edge, or over it when there is no room below */
  anchor: HTMLElement | null;
  kinds?: RefKind[];
  /** keys (kind:id) that are already chosen */
  picked?: string[];
  multi?: boolean;
  /** multi: how many may be chosen */
  max?: number;
  label?: string;
  place?: 'auto' | 'below' | 'above';
  width?: number;
  onPick: (info: RefInfo, keepOpen: boolean) => void;
  onClose: (how: RefPickerClose) => void;
}) {
  const s = useAppState();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<RefKind | 'all'>('all');
  const [i, setI] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; w: number; up: boolean } | null>(null);
  const scopes = useMemo(() => REF_KINDS.filter((k) => !kinds || kinds.includes(k.kind)), [kinds]);
  const found = useMemo(() => searchRefs(s, q, scope, { kinds }), [s, q, scope, kinds]);
  const items = found.items;
  /* Storage with nothing typed is its own hierarchy: Library, the folders, and what a folder holds */
  const [where, setWhere] = useState<Where>({ at: 'top' });
  const browsing = scope === 'thing' && !q.trim();
  const here = useMemo(() => (browsing ? storageAt(s, where) : null), [browsing, s, where]);
  const rows: Row[] = useMemo(() => (here
    ? [...here.dirs.map((dir): Row => ({ key: dir.key, dir })), ...here.items.slice(0, 120).map((x) => refInfo(s, { kind: 'thing', id: x.id })).filter((x): x is RefInfo => !!x).map((info): Row => ({ key: info.key, info }))]
    : items.map((info): Row => ({ key: info.key, info }))), [here, items, s]);
  const at = Math.min(i, Math.max(0, rows.length - 1));
  const row: Row | undefined = rows[at];
  const cur: RefInfo | undefined = row?.info;
  const go = (to: Where) => { setWhere(to); setI(0); };
  const full = multi && max !== undefined && picked.length >= max;
  /* what the organization has not connected yet stands under the sources, one press from being one */
  const waiting = (!kinds || kinds.includes('source')) && (scope === 'source' || (scope === 'all' && /^(sl|di|me|ti|yo|wh|dr|no|gi|co|so)/i.test(q.trim())))
    ? INTEGRATIONS.filter((x) => !isConnected(s, x.id) && (!q.trim() || scope === 'source' && x.name.toLowerCase().includes(q.trim().toLowerCase()) || x.name.toLowerCase().startsWith(q.trim().toLowerCase()))).slice(0, 4) : [];

  useLayoutEffect(() => {
    const put = () => {
      const r = anchor?.getBoundingClientRect();
      const h = box.current?.offsetHeight ?? 420;
      const w = Math.min(width ?? Math.max(360, Math.min(r?.width ?? 640, 680)), window.innerWidth - 16);
      const left = Math.max(8, Math.min(r?.left ?? 8, window.innerWidth - w - 8));
      const below = (r?.bottom ?? 0) + 10;
      const above = (r?.top ?? 0) - 10 - h;
      const up = place === 'above' || (place === 'auto' && below + h > window.innerHeight - 8 && above > 8);
      setPos({ left, top: up ? Math.max(8, above) : below, w, up });
    };
    put();
    // the field it hangs from can still be growing as it opens (a console that has just been entered): it follows
    const ro = anchor && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(put) : null;
    if (anchor) ro?.observe(anchor);
    window.addEventListener('resize', put);
    window.addEventListener('scroll', put, true);
    return () => { ro?.disconnect(); window.removeEventListener('resize', put); window.removeEventListener('scroll', put, true); };
  }, [anchor, place, width, rows.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose({}); };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [anchor, onClose]);
  useLayoutEffect(() => { box.current?.querySelector('.rp-i[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, scope, q, where]);

  const take = (info: RefInfo, keep: boolean) => {
    if (multi && max !== undefined && picked.length >= max && !picked.includes(info.key)) return;
    onPick(info, multi || keep);
    if (!multi && !keep) onClose({ picked: true });
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) setI((at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (row?.dir) go(row.dir.to);
      else if (cur) take(cur, e.shiftKey);
    } else if (e.key === 'ArrowRight' && browsing && row?.dir) {
      e.preventDefault();
      go(row.dir.to);
    } else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && browsing && here?.up) {
      // a folder is left the way it was entered
      e.preventDefault();
      go(here.up);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const order: (RefKind | 'all')[] = ['all', ...scopes.map((k) => k.kind)];
      setScope(order[(order.indexOf(scope) + (e.shiftKey ? -1 : 1) + order.length) % order.length]);
      setI(0);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose({});
    } else if (e.key === 'Backspace' && !q) {
      e.preventDefault();
      onClose({ backspace: true });
    }
  };

  return createPortal(
    <div
      ref={box}
      className={`rp${pos?.up ? ' is-up' : ''}${multi ? ' is-multi' : ''}${pos && pos.w < 520 ? ' is-slim' : ''}`}
      role="dialog"
      aria-label={label}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: pos?.w }}
    >
      <div className="rp-top">
        <Icon name="search" size={16} className="rp-top-i" />
        <input
          ref={input}
          className="rp-q"
          value={q}
          onChange={(e) => { setQ(e.target.value); setI(0); }}
          onKeyDown={onKey}
          placeholder={label}
          aria-label={label}
          role="combobox"
          aria-expanded="true"
          aria-controls="rp-list"
          aria-activedescendant={row ? `rp-${row.key}` : undefined}
          spellCheck={false}
          autoComplete="off"
        />
        <kbd className="rp-esc">esc</kbd>
      </div>
      {scopes.length > 1 ? (
        <div className="rp-scopes" role="tablist" aria-label="Kind">
          {[{ kind: 'all' as const, many: 'All' }, ...scopes].map((k) => (
            <button
              key={k.kind}
              type="button"
              role="tab"
              tabIndex={-1}
              aria-selected={scope === k.kind}
              className="rp-scope"
              disabled={k.kind !== 'all' && !found.counts[k.kind]}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => { setScope(k.kind); setI(0); }}
            >
              {k.many}{k.kind !== 'all' ? <i>{found.counts[k.kind]}</i> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div className="rp-body">
        <div className="rp-list" id="rp-list" role="listbox" aria-label="Results" aria-multiselectable={multi || undefined}>
          {here?.up ? (
            <div className="rp-path">
              <button type="button" className="rp-up" tabIndex={-1} aria-label="Back" onPointerDown={(e) => e.preventDefault()} onClick={() => go(here.up!)}><Icon name="chevronLeft" size={15} /></button>
              {here.path.map((c) => <span key={c.name}><button type="button" tabIndex={-1} onPointerDown={(e) => e.preventDefault()} onClick={() => go(c.to)}>{c.name}</button><i aria-hidden="true">/</i></span>)}
              <b className="ellipsis">{here.name}</b>
            </div>
          ) : null}
          {rows.length ? rows.map((r, n) => {
            if (r.dir) {
              const d = r.dir;
              return (
                <button
                  key={r.key} type="button" id={`rp-${r.key}`} role="option" tabIndex={-1} aria-selected={n === at} className="rp-i rp-i--dir"
                  onPointerDown={(e) => e.preventDefault()} onPointerMove={() => { if (n !== at) setI(n); }} onClick={() => go(d.to)}
                >
                  <span className="rp-th is-dir" aria-hidden="true"><Icon name={d.icon as IconName} size={16} /></span>
                  <span className="rp-i-t"><b className="ellipsis">{d.name}</b></span>
                  <span className="rp-i-k">{d.n.toLocaleString()}<Icon name="chevronRight" size={13} /></span>
                </button>
              );
            }
            const it = r.info!;
            const on = picked.includes(it.key);
            const head = scope === 'all' && !q.trim() && it.ref.kind !== rows[n - 1]?.info?.ref.kind ? REF_KINDS.find((k) => k.kind === it.ref.kind)?.many : null;
            return (
              <div key={it.key} role="presentation">
                {head ? <div className="rp-h">{head}</div> : null}
                <button
                  type="button"
                  id={`rp-${it.key}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={n === at}
                  aria-checked={multi ? on : undefined}
                  className={`rp-i${on ? ' is-on' : ''}`}
                  disabled={full && !on}
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => { if (n !== at) setI(n); }}
                  onClick={(e) => take(it, e.shiftKey)}
                >
                  <Thumb info={it} />
                  <span className="rp-i-t"><b className="ellipsis">{it.name}</b><span className="ellipsis">{it.where}</span></span>
                  {on ? <Icon name="check" size={15} className="rp-i-on" /> : <span className="rp-i-k">{it.kind}</span>}
                </button>
              </div>
            );
          }) : (
            <div className="rp-none">{q.trim() ? <>Nothing called “{q.trim()}”</> : 'Nothing here yet'}</div>
          )}
          {waiting.length > 0 && (
            <div role="presentation">
              <div className="rp-h">Connect</div>
              {waiting.map((w) => (
                <button key={w.id} type="button" tabIndex={-1} className="rp-i rp-i--new" onPointerDown={(e) => e.preventDefault()} onClick={() => { onClose({}); navigate(`/context?tab=sources&at=${w.id}`); }}>
                  <span className="rp-th is-source" aria-hidden="true"><IntegrationMark id={w.id} size={16} /></span>
                  <span className="rp-i-t"><b className="ellipsis">{w.name}</b><span className="ellipsis">{w.kind}</span></span>
                  <span className="rp-i-k">Connect</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {row?.dir ? (
          <div className="rp-pre" key={row.key}>
            <div className="rp-pre-m is-folder">
              {row.dir.peek.length ? <div className="rp-fan" aria-hidden="true">{row.dir.peek.map((src, n, all) => <img key={src + n} src={src} alt="" style={{ ['--n' as string]: n - (all.length - 1) / 2 }} />)}</div> : <Icon name={row.dir.icon as IconName} size={34} />}
            </div>
          </div>
        ) : cur ? <Preview s={s} info={cur} /> : <div className="rp-pre" aria-hidden="true" />}
      </div>
      {multi ? (
        <div className="rp-foot">
          <span>{picked.length}{max !== undefined ? ` of ${max}` : ''} chosen</span>
          <button type="button" className="btn pri sm" onClick={() => onClose({ picked: picked.length > 0 })}>Done</button>
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function Thumb({ info }: { info: RefInfo }) {
  return (
    <span className={`rp-th is-${info.ref.kind}`} aria-hidden="true">
      {info.source ? <IntegrationMark id={info.source.id} size={16} /> : info.image ? <img src={info.image} alt="" loading="lazy" draggable={false} /> : <Icon name={info.icon as IconName} size={16} />}
    </span>
  );
}

/** what the arrows stand on, shown as itself */
function Preview({ s, info }: { s: State; info: RefInfo }) {
  const board = info.ref.kind === 'board' ? sel.board(s, info.ref.id) : undefined;
  const cards = board ? sel.cards(s, board.id) : [];
  const most = board ? Math.max(1, ...board.columns.map((c) => cards.filter((p) => p.task?.col === c.id).length)) : 1;
  const talk = info.ref.kind === 'talk' ? sel.avaThread(s, info.ref.id).slice(0, 2) : [];
  const inside = info.ref.kind === 'folder' ? sel.projects(s).filter((p) => p.folderId === info.ref.id && p.poster).slice(0, 3) : [];
  const media = !board && !inside.length && !talk.length;
  // a skill that can be run is seen as what it makes: its example, playing
  const item = info.ref.kind === 'thing' ? sel.libraryItem(s, info.ref.id) : undefined;
  const run = item ? skillOf(item) : null;
  if (run) {
    return (
      <div className="rp-pre" key={info.key}>
        <div className="rp-pre-m is-skill" data-kind={run.show.kind} style={{ '--ar': ratioValue(run.show.ratio) } as CSSProperties}><SkillPicture sk={run} play big={run.show.kind === 'report' || run.show.kind === 'code'} /></div>
      </div>
    );
  }
  if (info.source) {
    const src = info.source;
    return (
      <div className="rp-pre" key={info.key}>
        <div className="rp-pre-m is-source">
          {isAds(src.id) ? (
            <div className="rp-ads">
              {ADS.map((ad) => {
                const p = sel.project(s, ad.projectId);
                return (
                  <div key={ad.id} className="rp-ad">
                    {p?.poster ? <img src={p.poster} alt="" /> : <i />}
                    <span><b className="ellipsis">{ad.name}</b><em>Hook {Math.round(ad.hook * 100)}% · hold {Math.round(ad.hold * 100)}%</em></span>
                    <strong>{ad.results}</strong>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rp-feed">
              {feed(src.id, src.place).slice(0, 4).map((m) => {
                const who = sel.person(s, m.who);
                return <p key={m.id}><Avatar person={who} size="xs" /><span><b>{who.short}<i>{fmtAgo(new Date(Date.now() - m.minutesAgo * 60_000).toISOString())}</i></b>{m.text}</span></p>;
              })}
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="rp-pre" key={info.key}>
      <div className={`rp-pre-m is-${info.ref.kind}${media && info.video ? ' is-media is-video' : media && info.audio ? ' is-sound' : media && info.image ? ' is-media' : ''}`}>
        {board ? (
          <div className="rp-cols" aria-hidden="true">
            {board.columns.map((c) => {
              const n = cards.filter((p) => p.task?.col === c.id).length;
              return (
                <span key={c.id} className="rp-col">
                  <i style={{ height: `${Math.max(8, (n / most) * 100)}%` }} className={c.done ? 'is-done' : undefined} />
                  <b>{n}</b>
                  <span className="ellipsis">{c.name}</span>
                </span>
              );
            })}
          </div>
        ) : inside.length ? (
          <div className="rp-fan" aria-hidden="true">{inside.map((p, n) => <img key={p.id} src={p.poster} alt="" style={{ ['--n' as string]: n - (inside.length - 1) / 2 }} />)}</div>
        ) : talk.length ? (
          <div className="rp-talk" aria-hidden="true">{talk.map((m) => <p key={m.id} className={m.role === 'user' ? 'is-me' : undefined}>{m.text}</p>)}</div>
        ) : info.video ? (
          <Player src={info.video} poster={info.image} />
        ) : info.audio ? (
          <Sound src={info.audio} seed={info.key} />
        ) : info.image ? (
          <>
            <img className="rp-pre-bg" src={info.image} alt="" />
            <img className="rp-pre-img" src={info.image} alt="" />
          </>
        ) : (
          <Icon name={info.icon as IconName} size={34} />
        )}
      </div>
      {media && info.note ? <span className="rp-pre-k">{info.note}</span> : null}
    </div>
  );
}

const clock = (t: number) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00');
const PlayMark = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
    {on ? <path d="M6.6 4.6v10.8M13.4 4.6v10.8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /> : <path d="M7 4.3v11.4l9-5.7Z" fill="currentColor" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />}
  </svg>
);

/** where in it the pointer is, as a share of its length */
function useScrub(length: number, to: (t: number) => void) {
  const at = (e: RPointerEvent<HTMLDivElement>) => {
    if (!length) return;
    const r = e.currentTarget.getBoundingClientRect();
    to(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * length);
  };
  return {
    onPointerDown: (e: RPointerEvent<HTMLDivElement>) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture?.(e.pointerId); at(e); },
    onPointerMove: (e: RPointerEvent<HTMLDivElement>) => { if (e.buttons & 1) at(e); },
  };
}

/** a clip or a render, playing: without sound once the arrows have rested on it; a press pauses it, the line seeks */
function Player({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState(0);
  const [d, setD] = useState(0);
  useEffect(() => {
    const id = window.setTimeout(() => { void ref.current?.play().catch(() => undefined); }, 240);
    return () => window.clearTimeout(id);
  }, [src]);
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined); else v.pause();
  };
  const scrub = useScrub(d, (x) => { if (ref.current) { ref.current.currentTime = x; setT(x); } });
  return (
    <>
      {poster ? <img className="rp-pre-bg" src={poster} alt="" /> : null}
      <video
        ref={ref} className="rp-vid" src={src} poster={poster} muted loop playsInline preload="metadata"
        onPlay={() => setOn(true)} onPause={() => setOn(false)}
        onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setD(e.currentTarget.duration)}
      />
      <button type="button" className="rp-play" tabIndex={-1} aria-label={on ? 'Pause' : 'Play'} data-on={on || undefined} onPointerDown={(e) => e.preventDefault()} onClick={toggle}>
        <span><PlayMark on={on} /></span>
      </button>
      <div className="rp-ctl">
        <span className="rp-time">{clock(t)}<i> / {clock(d)}</i></span>
        <div className="rp-scrub" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(d)} aria-valuenow={Math.round(t)} {...scrub}><i style={{ transform: `scaleX(${d ? Math.min(1, t / d) : 0})` }} /></div>
      </div>
    </>
  );
}

/** a voice or a sound: its wave, and a press to hear it (it never starts by itself) */
function Sound({ src, seed }: { src: string; seed: string }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [on, setOn] = useState(false);
  const [t, setT] = useState(0);
  const [d, setD] = useState(0);
  const bars = useMemo(() => {
    let h = 7;
    for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return Array.from({ length: 40 }, (_, i) => {
      h = (h * 1664525 + 1013904223) >>> 0;
      const env = 0.35 + 0.65 * Math.sin((i / 39) * Math.PI);
      return Math.max(0.1, (((h >>> 9) % 100) / 100) * 0.75 * env + 0.25 * env);
    });
  }, [seed]);
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => undefined); else a.pause();
  };
  const scrub = useScrub(d, (x) => { if (ref.current) { ref.current.currentTime = x; setT(x); } });
  const share = d ? t / d : 0;
  return (
    <>
      <audio ref={ref} src={src} preload="metadata" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setT(0); }} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setD(e.currentTarget.duration)} />
      <div className="rp-wave" {...scrub}>{bars.map((b, i) => <i key={i} className={i / bars.length < share ? 'is-on' : undefined} style={{ height: `${Math.round(b * 100)}%` }} />)}</div>
      <div className="rp-snd">
        <button type="button" className="rp-snd-b" tabIndex={-1} aria-label={on ? 'Pause' : 'Play'} onPointerDown={(e) => e.preventDefault()} onClick={toggle}><PlayMark on={on} /></button>
        <span className="rp-time">{clock(t)}<i> / {clock(d)}</i></span>
      </div>
    </>
  );
}

/** a pointer as a small card: its picture or its mark, and its name (the tray of a field, the references of a context) */
export function RefChip({ info, onRemove, onOpen }: { info: RefInfo; onRemove?: () => void; onOpen?: () => void }) {
  return (
    <span className="rf" data-kind={info.ref.kind} data-tip={`${info.kind}: ${info.name}`}>
      <button type="button" className="rf-b" onClick={onOpen} tabIndex={onOpen ? 0 : -1}>
        <Thumb info={info} />
        <span className="rf-n ellipsis">{info.name}</span>
      </button>
      {onRemove ? <button type="button" className="rf-x" aria-label={`Remove ${info.name}`} onClick={onRemove}><Icon name="close" size={11} /></button> : null}
    </span>
  );
}

export { refInfo };
