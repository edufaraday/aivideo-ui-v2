/* Small shared parts. Prefer these over one-off markup so every screen looks like the same product. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { Person, Project } from '@/data/types';
import { fmtTime, sel, useAppState } from '@/data/store';
import { Icon, ClaudeGlyph } from './Icon';
import { AvaGlyph } from './NavIcon';

/* ---------- avatars ---------- */
export function Avatar({ person, size, online, title }: { person: Person; size?: 'xs' | 'sm' | 'md' | 'lg'; online?: boolean; title?: string }) {
  const cls = `av${size && size !== 'md' ? ' ' + size : ''}${person.id === 'claude' ? ' claude' : ''}${person.id === 'ava' ? ' ava' : ''}`;
  const style = { '--av-bg': person.color, '--av-ink': person.ink } as CSSProperties;
  return (
    <span className={cls} style={style} title={title ?? person.name} aria-label={title ?? person.name} data-online={online ? 'true' : undefined} role="img">
      {person.id === 'claude' ? <ClaudeGlyph /> : person.id === 'ava' ? <AvaGlyph size={14} /> : person.initials}
    </span>
  );
}

export function AvatarStack({ ids, max = 4, size = 'sm' }: { ids: string[]; max?: number; size?: 'xs' | 'sm' | 'md' }) {
  const s = useAppState();
  const shown = ids.slice(0, max);
  return (
    <span className="avs" aria-label={`${ids.length} people`}>
      {shown.map((id) => <Avatar key={id} person={sel.person(s, id)} size={size} />)}
      {ids.length > max ? <span className={`av ${size}`} style={{ background: 'var(--surface-2)', color: 'var(--mute)' }}>+{ids.length - max}</span> : null}
    </span>
  );
}

/** A small caption after a name: Claude, AVA, Studio or Guest. People on the client side get no org line in v2. */
export function OrgLabel({ person }: { person: Person }) {
  if (person.id === 'claude') return <span className="claude-mark t-micro">Claude</span>;
  if (person.id === 'ava') return <span className="t-micro" style={{ color: 'var(--ava)' }}>AVA</span>;
  if (person.org === 'studio') return <span className="mute t-micro">Studio</span>;
  if (person.org === 'guest') return <span className="mute t-micro">Guest</span>;
  return null;
}

/* ---------- status ---------- */
/** v2 has no project statuses: folders do the organizing. Kept as a no-op so any remaining caller renders nothing. */
export function StatusPill(_props: { project: Project }) {
  return null;
}

export function Timecode({ t, tEnd, onClick, label }: { t: number; tEnd?: number; onClick?: () => void; label?: string }) {
  const text = tEnd !== undefined ? `${fmtTime(t)}–${fmtTime(tEnd)}` : fmtTime(t);
  return onClick ? (
    <button type="button" className="tc" onClick={onClick} aria-label={label ?? `Play from ${fmtTime(t)}`}>{text}</button>
  ) : (
    <span className="tc">{text}</span>
  );
}

export function AspectIcon({ aspect }: { aspect: string }) {
  return <Icon name={aspect === '9:16' || aspect === '4:5' || aspect === '3:4' ? 'phone' : aspect === '1:1' ? 'square' : 'landscape'} />;
}

/* ---------- poster: shows any aspect inside a 16:10 card without cropping 9:16 work to nothing ---------- */
export function Poster({ src, aspect, alt = '', hoverVideo, className, style }: { src: string; aspect?: string; alt?: string; hoverVideo?: string; className?: string; style?: CSSProperties }) {
  const [play, setPlay] = useState(false);
  const tall = aspect === '9:16' || aspect === '4:5' || aspect === '3:4';
  return (
    <div
      className={`media poster${className ? ' ' + className : ''}`}
      style={style}
      onPointerEnter={(e) => { if (hoverVideo && e.pointerType === 'mouse') setPlay(true); }}
      onPointerLeave={() => setPlay(false)}
    >
      {tall && src ? (
        <>
          <img src={src} alt="" aria-hidden="true" style={{ filter: 'blur(28px) brightness(.55) saturate(1.2)', transform: 'scale(1.3)' }} />
          <div className="poster-916">
            {play && hoverVideo ? (
              <video src={hoverVideo} autoPlay muted loop playsInline style={{ height: '100%', width: 'auto', aspectRatio: aspect === '4:5' ? '4/5' : '9/16', objectFit: 'cover', position: 'relative' }} />
            ) : (
              <img src={src} alt={alt} style={{ height: '100%', width: 'auto', aspectRatio: aspect === '4:5' ? '4/5' : '9/16', objectFit: 'cover', position: 'relative' }} />
            )}
          </div>
        </>
      ) : src ? (
        play && hoverVideo ? <video src={hoverVideo} autoPlay muted loop playsInline /> : <img src={src} alt={alt} />
      ) : (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'var(--faint)' }}><Icon name="film" size={28} /></div>
      )}
    </div>
  );
}

/* ---------- menus ---------- */
export type MenuItem =
  | { label: string; icon?: string; /** a drawn mark in place of an icon */ glyph?: ReactNode; hint?: string; checked?: boolean; onSelect: () => void; danger?: boolean; disabled?: boolean }
  /** a line that opens a list of its own in the same menu (one level): the menu stays short, the list is one press away */
  | { label: string; icon?: string; hint?: string; items: MenuItem[]; disabled?: boolean; /** its list is a choice among things that exist: it can be searched */ search?: boolean | string }
  | { header: string }
  | 'sep';

/** A popover menu anchored to a trigger. <Menu trigger={(open, props) => <button {...props}/>} items={[...]} /> */
export function Menu({ items, trigger, align = 'start', placement = 'bottom', width, search, at, onClose }: {
  items: MenuItem[];
  /** A menu asked for at a place (a right click): it is open while `at` is a point, and `onClose` puts it away.
      It needs no trigger. */
  at?: { x: number; y: number } | null;
  onClose?: () => void;
  /** The menu chooses among things that exist (boards, folders, timelines): a field at its top finds one by name.
      Any list longer than eight lines gets the field by itself. A string is the field's own words. */
  search?: boolean | string;
  trigger?: (props: { onClick: () => void; 'aria-haspopup': 'menu'; 'aria-expanded': boolean; ref: (el: HTMLElement | null) => void }) => ReactNode;
  align?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  width?: number;
}) {
  const [own, setOwn] = useState(false);
  const placed = at !== undefined;
  const open = placed ? !!at : own;
  const shut = useRef(onClose);
  shut.current = onClose;
  const setOpen = useCallback((v: boolean | ((o: boolean) => boolean)) => {
    if (placed) { if (v === false) shut.current?.(); } else setOwn(v);
  }, [placed]);
  /** the line whose own list is showing, by its label */
  const [inside, setInside] = useState<string | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const sub = inside ? items.find((it): it is Extract<MenuItem, { items: MenuItem[] }> => typeof it === 'object' && 'items' in it && it.label === inside) : undefined;
  const all = sub ? sub.items : items;
  const [q, setQ] = useState('');
  useEffect(() => { setQ(''); }, [open, inside]);
  const asks = sub ? sub.search : search;
  // `false` says it out loud: these lines are actions, not things to find
  const searchable = asks !== false && (!!asks || all.filter((it) => typeof it === 'object' && 'label' in it).length > 8);
  const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = searchable && q.trim() ? all.filter((it) => typeof it === 'object' && 'label' in it && fold(it.label).includes(fold(q.trim()))) : all;
  useEffect(() => { if (!open) setInside(null); }, [open]);
  // a list that opens or closes inside the menu: the first line of what is now showing takes the keys
  const step = useRef(false);
  useEffect(() => {
    if (!open || !step.current) return;
    step.current = false;
    menu.current?.querySelector<HTMLElement>(inside ? '.menu-q input, .menu-i:not(.menu-back):not([disabled])' : `.menu-i[data-sub="${CSS.escape(String(back.current ?? ''))}"]`)?.focus();
  }, [inside, open]);
  const back = useRef<string | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    if (at) {
      const mw = menu.current?.offsetWidth ?? width ?? 240;
      const mh = menu.current?.offsetHeight ?? 200;
      const left = Math.max(8, Math.min(at.x, window.innerWidth - mw - 8));
      const top = at.y + mh > window.innerHeight - 8 ? Math.max(8, at.y - mh) : at.y;
      setPos({ left, top });
      return;
    }
    if (!anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const mw = menu.current?.offsetWidth ?? width ?? 240;
    const mh = menu.current?.offsetHeight ?? 200;
    let left = align === 'end' ? r.right - mw : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - mw - 8));
    let top = placement === 'top' ? r.top - mh - 6 : r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    if (top < 8) top = r.bottom + 6;
    setPos({ left, top });
  }, [open, align, placement, width, inside, at?.x, at?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (menu.current?.contains(e.target as Node) || anchor.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    // Capture phase + stopImmediatePropagation: Esc closes only the menu, never the sheet or dialog it sits in.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); setOpen(false); anchor.current?.focus(); } };
    document.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key, true);
    window.setTimeout(() => menu.current?.querySelector<HTMLElement>('.menu-q input, button:not([disabled])')?.focus(), 0);
    return () => { document.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key, true); };
  }, [open, setOpen]);

  const leave = () => { step.current = true; back.current = inside; setInside(null); };
  const onKey = (e: React.KeyboardEvent) => {
    const field = menu.current?.querySelector<HTMLInputElement>('.menu-q input');
    const typing = !!field && document.activeElement === field;
    // a letter pressed anywhere in a menu that can be searched is a letter for its field
    if (field && !typing && e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) { field.focus(); return; }
    if (typing && e.key === 'Enter') { e.preventDefault(); menu.current?.querySelector<HTMLElement>('.menu-i:not(.menu-back):not([disabled])')?.click(); return; }
    if (typing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && q) return;
    if (e.key === 'ArrowLeft' && inside) { e.preventDefault(); leave(); return; }
    if (e.key === 'ArrowRight' && !inside) {
      const into = (document.activeElement as HTMLElement | null)?.dataset.sub;
      if (into) { e.preventDefault(); step.current = true; setInside(into); }
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const btns = [...(menu.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])];
    const i = btns.indexOf(document.activeElement as HTMLElement);
    // from the first line, up is the field again
    if (field && e.key === 'ArrowUp' && i <= 0) { field.focus(); return; }
    btns[(i + (e.key === 'ArrowDown' ? 1 : -1) + btns.length) % btns.length]?.focus();
  };

  return (
    <>
      {trigger ? trigger({ onClick: () => setOpen((o) => !o), 'aria-haspopup': 'menu', 'aria-expanded': open, ref: (el) => { anchor.current = el; } }) : null}
      {open
        ? createPortal(
            <div className={`menu${sub ? ' is-in' : ''}`} role="menu" ref={menu} onKeyDown={onKey} onContextMenu={(e) => e.preventDefault()} style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }}>
              {sub ? (
                <button type="button" className="menu-i menu-back" onClick={leave} aria-label={`Back from ${sub.label}`}>
                  <Icon name="chevronLeft" /><span className="ellipsis">{sub.label}</span>
                </button>
              ) : null}
              {searchable ? (
                <label className="menu-q">
                  <Icon name="search" size={14} />
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={typeof asks === 'string' ? asks : 'Search'} aria-label={typeof asks === 'string' ? asks : 'Search'} spellCheck={false} autoComplete="off" />
                </label>
              ) : null}
              {searchable && q.trim() && !shown.length ? <div className="menu-none">Nothing called “{q.trim()}”</div> : null}
              {shown.map((it, i) =>
                it === 'sep' ? <hr key={i} /> : 'header' in it ? <div key={i} className="menu-h">{it.header}</div> : 'items' in it ? (
                  <button
                    key={`${inside ?? ''}${i}`} type="button" className="menu-i" role="menuitem" aria-haspopup="menu" data-sub={it.label} disabled={it.disabled}
                    onClick={() => { step.current = true; setInside(it.label); }}
                  >
                    {it.icon ? <Icon name={it.icon} /> : null}
                    <span className="ellipsis" title={it.label}>{it.label}</span>
                    {it.hint ? <small>{it.hint}</small> : null}
                    <Icon name="chevronRight" className="menu-go" />
                  </button>
                ) : (
                  <button
                    key={`${inside ?? ''}${i}`}
                    className="menu-i"
                    role={it.checked !== undefined ? 'menuitemradio' : 'menuitem'}
                    aria-checked={it.checked}
                    disabled={it.disabled}
                    style={it.danger ? { color: 'var(--pink-2)' } : undefined}
                    onClick={() => { setOpen(false); it.onSelect(); }}
                  >
                    {it.glyph ?? (it.icon ? <Icon name={it.icon} /> : null)}
                    <span className="ellipsis" title={it.label}>{it.label}</span>
                    {it.hint ? <small>{it.hint}</small> : null}
                  </button>
                ),
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/* ---------- dialog & sheet ---------- */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Move focus into an overlay, keep Tab inside it, close on Esc, and give focus back when it closes. */
function useOverlay(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement | HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const el = ref.current;
      if (el && !el.contains(document.activeElement)) {
        const first = el.querySelector<HTMLElement>('[autofocus], ' + FOCUSABLE);
        (first ?? el).focus();
      }
    }, 0);
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { closeRef.current(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', k);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('keydown', k);
      if (before && document.contains(before)) before.focus();
    };
  }, [open]);
  return ref;
}

export function Dialog({ open, onClose, title, children, footer, width }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <div ref={ref as React.RefObject<HTMLDivElement>} tabIndex={-1} className="dialog" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} style={width ? { width: `min(${width}px, calc(100vw - 32px))` } : undefined}>
        <div className="dialog-h"><h2>{title}</h2><button className="ib" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
        <div className="dialog-b">{children}</div>
        {footer ? <div className="dialog-f">{footer}</div> : null}
      </div>
    </>,
    document.body,
  );
}

export function Sheet({ open, onClose, children, label, className, width }: { open: boolean; onClose: () => void; children: ReactNode; label: string; className?: string; width?: number }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <>
      <div className="scrim" onClick={onClose} />
      <aside ref={ref as React.RefObject<HTMLElement>} tabIndex={-1} className={`sheet${className ? ' ' + className : ''}`} role="dialog" aria-modal="true" aria-label={label} style={width ? { width: `min(${width}px, calc(100vw - 24px))` } : undefined}>{children}</aside>
    </>,
    document.body,
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

export function Segmented<T extends string>({ value, options, onChange, size, label }: { value: T; options: { value: T; label: ReactNode; icon?: string; ariaLabel?: string }[]; onChange: (v: T) => void; size?: 'sm'; label: string }) {
  return (
    <div className={`seg${size ? ' ' + size : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} aria-label={o.ariaLabel} title={o.ariaLabel} onClick={() => onChange(o.value)}>
          {o.icon ? <Icon name={o.icon} size={15} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Claude's avatar, used wherever Claude acts */
export function ClaudeAvatar({ size = 'sm' }: { size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  return <span className={`av claude${size !== 'md' ? ' ' + size : ''}`} aria-label="Claude" role="img"><ClaudeGlyph /></span>;
}
