/* "/" : reach anything that exists, from where you are writing.

   One small window for every place that asks "which one?": projects, boards, the Library, conversations, folders.
   It is searched the moment it opens (the caret is already in its field), narrowed by kind with Tab, walked with
   the arrows, and what the arrows stand on shows itself on the right: its picture, where it lives, what it carries.
   Enter takes it. With hundreds of projects and thousands of files it works the same way; only the counts grow.
   `multi` keeps it open and ticks what is chosen (the references of a generation). */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { sel, useAppState } from '@/data/store';
import { REF_KINDS, refInfo, searchRefs, type RefInfo } from '@/data/refs';
import type { RefKind, State } from '@/data/types';
import { Icon, type IconName } from './Icon';
import './refpicker.css';

export type RefPickerClose = { picked?: boolean; /** closed by Backspace in an empty field */ backspace?: boolean };

export function RefPicker({ anchor, kinds, picked = [], multi, max, label = 'Search projects, boards, the Library', place = 'auto', width, onPick, onClose }: {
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
  const at = Math.min(i, Math.max(0, items.length - 1));
  const cur: RefInfo | undefined = items[at];
  const full = multi && max !== undefined && picked.length >= max;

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
    window.addEventListener('resize', put);
    window.addEventListener('scroll', put, true);
    return () => { window.removeEventListener('resize', put); window.removeEventListener('scroll', put, true); };
  }, [anchor, place, width, items.length === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose({}); };
    document.addEventListener('pointerdown', down, true);
    return () => document.removeEventListener('pointerdown', down, true);
  }, [anchor, onClose]);
  useLayoutEffect(() => { box.current?.querySelector('.rp-i[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [at, scope, q]);

  const take = (info: RefInfo, keep: boolean) => {
    if (multi && max !== undefined && picked.length >= max && !picked.includes(info.key)) return;
    onPick(info, multi || keep);
    if (!multi && !keep) onClose({ picked: true });
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (items.length) setI((at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (cur) take(cur, e.shiftKey);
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
          aria-activedescendant={cur ? `rp-${cur.key}` : undefined}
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
          {items.length ? items.map((it, n) => {
            const on = picked.includes(it.key);
            const head = scope === 'all' && !q.trim() && it.ref.kind !== items[n - 1]?.ref.kind ? REF_KINDS.find((k) => k.kind === it.ref.kind)?.many : null;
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
            <div className="rp-none">Nothing called “{q.trim()}”</div>
          )}
        </div>
        {cur ? <Preview s={s} info={cur} /> : <div className="rp-pre" aria-hidden="true" />}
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
      {info.image ? <img src={info.image} alt="" loading="lazy" draggable={false} /> : <Icon name={info.icon as IconName} size={16} />}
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
  return (
    <div className="rp-pre" aria-hidden="true" key={info.key}>
      <div className={`rp-pre-m is-${info.ref.kind}`}>
        {board ? (
          <div className="rp-cols">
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
          <div className="rp-fan">{inside.map((p, n) => <img key={p.id} src={p.poster} alt="" style={{ ['--n' as string]: n - (inside.length - 1) / 2 }} />)}</div>
        ) : talk.length ? (
          <div className="rp-talk">{talk.map((m) => <p key={m.id} className={m.role === 'user' ? 'is-me' : undefined}>{m.text}</p>)}</div>
        ) : info.image ? (
          <>
            <img className="rp-pre-bg" src={info.image} alt="" />
            <img className="rp-pre-img" src={info.image} alt="" />
          </>
        ) : (
          <Icon name={info.icon as IconName} size={34} />
        )}
      </div>
      <b className="rp-pre-n">{info.name}</b>
      <span className="rp-pre-k">{[info.kind, info.where].filter(Boolean).join(' · ')}</span>
      {info.facts.length ? <ul className="rp-pre-f">{info.facts.slice(0, 3).map((f) => <li key={f}>{f}</li>)}</ul> : null}
    </div>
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
