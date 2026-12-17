/* The Library's own floating chrome on the shared canvas (src/canvaskit draws the island, the zoom pill and the
   Layers panel, exactly as on a project canvas): the library switcher and search at the top, and the island's
   "Library Section" button, directly below the pink +, with the popover that adds a section. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { actions } from '@/data/store';
import type { Library } from '@/data/types';
import { Icon } from '@/ui/Icon';
import { NavIcon } from '@/ui/NavIcon';
import { IslandButton, IslandPopover, keepCanvasFocus, usePopover } from '@/canvaskit';
import { things } from './bits';
import { sectionIcon, sectionMenuLabel, SECTION_HINT, SECTION_KINDS } from './model';
import { clamp, type SectionKind } from './layout';

/* ---------- a popover menu the Library owns: it scrolls when it is long, and its rows line up ---------- */

/** A menu anchored to a button (mounted only while open). Esc closes it and gives focus back to the button, without
    reaching the sheet or page behind it; a click elsewhere closes it; arrows, Home and End move between its items. */
export function Pop({ anchor, onClose, place = 'below', align = 'start', label, className, children }: {
  anchor: RefObject<HTMLElement | null>;
  /** refocus: give focus back to the button (Esc, Tab); false when a click outside or a choice moved it on */
  onClose: (refocus: boolean) => void;
  place?: 'right' | 'below' | 'above';
  align?: 'start' | 'end';
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const a = anchor.current, m = ref.current;
    if (!a || !m) return;
    const r = a.getBoundingClientRect();
    const mw = m.offsetWidth, mh = m.offsetHeight, W = window.innerWidth, H = window.innerHeight;
    let left: number, top: number;
    if (place === 'right') {
      left = r.right + 12;
      top = r.top + r.height / 2 - mh / 2;
    } else {
      left = align === 'end' ? r.right - mw : r.left;
      const below = r.bottom + 6, above = r.top - mh - 6;
      top = place === 'above' ? (above >= 8 || below + mh > H - 8 ? above : below) : (below + mh <= H - 8 || above < 8 ? below : above);
    }
    setPos({ left: clamp(left, 8, Math.max(8, W - mw - 8)), top: clamp(top, 8, Math.max(8, H - mh - 8)) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];

  useEffect(() => {
    const t = window.setTimeout(() => {
      const list = items();
      const first = list.find((el) => el.getAttribute('aria-checked') === 'true') ?? list[0];
      first?.focus({ preventScroll: true });
      first?.scrollIntoView({ block: 'nearest' });
    }, 0);
    const down = (e: PointerEvent) => {
      const target = e.target as Node;
      if (ref.current?.contains(target) || anchor.current?.contains(target)) return;
      close.current(false);
    };
    // capture + stopImmediatePropagation: Esc closes only this menu, never the inspector sheet or page behind it
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      close.current(true);
    };
    document.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key, true);
    return () => { window.clearTimeout(t); document.removeEventListener('pointerdown', down); window.removeEventListener('keydown', key, true); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onKey = (e: RKeyboardEvent) => {
    if (e.key === 'Tab') { e.preventDefault(); close.current(true); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLElement);
    const n = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
    list[n].focus({ preventScroll: true });
    list[n].scrollIntoView({ block: 'nearest' });
  };

  return createPortal(
    <div
      ref={ref}
      className={`menu lb-pop${className ? ' ' + className : ''}`}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** open state and the button a Pop hangs from */
export function usePop() {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const close = (refocus: boolean) => { setOpen(false); if (refocus) btn.current?.focus({ preventScroll: true }); };
  return { open, setOpen, btn, close };
}

/* ---------- the library switcher ---------- */

export function LibrarySwitcher({ lib, libs, counts, studio, variant, onSwitch, onNew, onRename, onDelete }: {
  lib: Library;
  libs: Library[];
  counts: Map<string, number>;
  studio: boolean;
  variant: 'pill' | 'title';
  onSwitch: (id: string) => void;
  onNew: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const p = usePop();
  const pick = (fn: () => void) => () => { p.setOpen(false); fn(); };
  const trigger = {
    ref: p.btn,
    type: 'button' as const,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': p.open,
    'aria-label': `Library: ${lib.name}. Switch library`,
    onClick: () => p.setOpen((o) => !o),
  };
  return (
    <>
      {variant === 'pill' ? (
        <button className="lb-switch glass" {...trigger} onPointerDown={keepCanvasFocus}>
          <NavIcon name="library" active size={18} />
          <span className="lb-switch-k">Library</span>
          <span className="lb-switch-sep" aria-hidden="true">/</span>
          <span className="lb-switch-n ellipsis">{lib.name}</span>
          <Icon name="chevronDown" size={14} className="lb-switch-c" />
        </button>
      ) : (
        <button className="lb-m-switch" {...trigger}>
          <span className="lb-m-switch-n">{lib.name}</span>
          <Icon name="chevronDown" size={18} />
        </button>
      )}
      {p.open ? (
        <Pop anchor={p.btn} onClose={p.close} label="Libraries" className="lb-swm">
          {libs.map((l) => (
            <button
              key={l.id}
              type="button"
              role="menuitemradio"
              aria-checked={l.id === lib.id}
              className="menu-i lb-swm-i"
              data-id={l.id}
              onClick={pick(() => { if (l.id !== lib.id) onSwitch(l.id); })}
            >
              <span className="lb-swm-t">
                <b className="ellipsis">{l.name}</b>
                <small>{l.ownerId ? 'Only you' : 'Team'} · {things(counts.get(l.id) ?? 0)}</small>
              </span>
            </button>
          ))}
          {studio && !libs.some((l) => l.ownerId) ? (
            // everyone has a library of their own; it exists from the first time it is opened or kept into
            <button type="button" role="menuitemradio" aria-checked={false} className="menu-i lb-swm-i" onClick={pick(() => onSwitch(actions.myLibrary()))}>
              <span className="lb-swm-t"><b className="ellipsis">Sketchbook</b><small>Only you</small></span>
            </button>
          ) : null}
          {studio ? (
            <>
              <hr />
              <button type="button" role="menuitem" className="menu-i" onClick={pick(onNew)}><Icon name="plus" /><span>New library</span></button>
              <button type="button" role="menuitem" className="menu-i" onClick={pick(onRename)}><Icon name="text" /><span>Rename library</span></button>
              <button type="button" role="menuitem" className="menu-i lb-pop-danger" onClick={pick(onDelete)}><Icon name="trash" /><span>Delete library…</span></button>
            </>
          ) : null}
        </Pop>
      ) : null}
    </>
  );
}

/* ---------- search ---------- */

export function SearchBox({ q, onQ, inputRef, scope }: { q: string; onQ: (v: string) => void; inputRef: RefObject<HTMLInputElement | null>; scope: string }) {
  return (
    <label className="lb-search glass">
      <Icon name="search" />
      <input
        ref={inputRef}
        type="search"
        value={q}
        onChange={(e) => onQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          if (q) onQ(''); else e.currentTarget.blur();
        }}
        placeholder={`Search ${scope}`}
        aria-label={`Search ${scope}`}
        enterKeyHint="search"
      />
      {q ? (
        <button type="button" className="lb-search-x" onClick={() => { onQ(''); inputRef.current?.focus(); }} aria-label="Clear search"><Icon name="close" size={14} /></button>
      ) : (
        <kbd aria-hidden="true">/</kbd>
      )}
    </label>
  );
}

/* ---------- the island's "Library Section" button ---------- */

/** a framed section: a rounded frame with a header bar and its title */
function SectionGlyph() {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M6 4h12a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5v-11A2.5 2.5 0 0 1 6 4zM3.5 9h17M6.5 6.5h4" />
    </svg>
  );
}

/** Directly below the pink + in the island (the kit's islandSlot): the same 40px button, soft square and tooltip as
    the rest of the island. Its popover opens beside it and adds a section at the middle of the view. */
export function SectionButton({ onAdd }: { onAdd: (k: SectionKind) => void }) {
  const p = usePopover();
  // the new section's name takes the focus (it opens ready to rename), so the popover doesn't hand it back
  const pick = (k: SectionKind) => { p.setOpen(false); onAdd(k); };
  return (
    <>
      <IslandButton label="Library Section" icon={<SectionGlyph />} haspopup expanded={p.open} btnRef={p.btn} onClick={() => p.setOpen((o) => !o)} />
      {p.open ? (
        <IslandPopover anchor={p.btn} onClose={p.close} label="Library Section" className="lb-secpop">
          <div className="menu-h">Add a section</div>
          {SECTION_KINDS.map((k) => (
            <button key={k} type="button" role="menuitem" className={`menu-i lb-secpop-i${k === 'custom' ? ' is-custom' : ''}`} onClick={() => pick(k)}>
              <span className="lb-secpop-ic"><Icon name={sectionIcon(k)} /></span>
              <span className="lb-secpop-t"><b>{sectionMenuLabel(k)}</b><small>{SECTION_HINT[k]}</small></span>
            </button>
          ))}
        </IslandPopover>
      ) : null}
    </>
  );
}
