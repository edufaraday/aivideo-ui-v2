/* Reference things from the Library in the composer. One popover, searchable, grouped by shelf with the
   intent's shelf first. It stays open so several items can be picked; Esc or a click outside closes it. */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { KIND_LABEL, LIBRARY_KINDS } from '@/data/store';
import type { LibraryItem, LibraryKind } from '@/data/types';
import { navigate, routes } from '@/app/router';
import { Icon } from '@/ui/Icon';

export type PickerClose = { picked: boolean; refocus: boolean; backspace?: boolean };

export function LibraryPicker({ anchor, ignore, items, suggested, selected, onToggle, onClose }: {
  anchor: HTMLElement;
  /** an element whose clicks should not count as "outside" (the button that toggles the picker) */
  ignore?: HTMLElement | null;
  items: LibraryItem[];
  suggested: LibraryKind;
  selected: string[];
  onToggle: (id: string) => void;
  onClose: (how: PickerClose) => void;
}) {
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const picked = useRef(false);
  const closeRef = useRef(onClose);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => { closeRef.current = onClose; });

  const ql = q.trim().toLowerCase();
  const matches = (i: LibraryItem) =>
    !ql || i.name.toLowerCase().includes(ql) || KIND_LABEL[i.kind].one.toLowerCase().includes(ql) || i.tags.some((t) => t.toLowerCase().includes(ql));
  const kinds: LibraryKind[] = [suggested, ...LIBRARY_KINDS.filter((k) => k !== suggested)];
  const groups = kinds.map((k) => ({ k, items: items.filter((i) => i.kind === k && matches(i)) })).filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);

  // place under the anchor (or above it when there is no room), aligned to its right edge
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      if (!el) return;
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
      let top = r.bottom + 8;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    };
    place();
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [anchor, flat.length]);

  useEffect(() => {
    input.current?.focus();
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || ignore?.contains(t)) return;
      closeRef.current({ picked: picked.current, refocus: false });
    };
    document.addEventListener('pointerdown', down);
    return () => document.removeEventListener('pointerdown', down);
  }, [ignore]);

  const options = () => [...(box.current?.querySelectorAll<HTMLButtonElement>('.hm-pick-i') ?? [])];
  const toggle = (id: string) => { picked.current = true; onToggle(id); };

  const onBoxKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      // the popover lives at the end of <body>; Tab would strand focus there, so hand it back instead
      e.preventDefault();
      e.stopPropagation();
      closeRef.current({ picked: picked.current, refocus: true });
      return;
    }
    if (e.target === input.current) return;
    const list = options();
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); list[Math.min(i + 1, list.length - 1)]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (i === 0) input.current?.focus(); else list[i - 1]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); list[list.length - 1]?.focus(); }
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); options()[0]?.focus(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const first = flat[0];
      if (!first) return;
      if (!selected.includes(first.id)) toggle(first.id);
      closeRef.current({ picked: true, refocus: true });
    } else if (e.key === 'Backspace' && !q) {
      e.preventDefault();
      closeRef.current({ picked: picked.current, refocus: true, backspace: true });
    }
  };

  return createPortal(
    <div
      ref={box}
      className="menu hm-pick"
      role="dialog"
      aria-label="Reference from the Library"
      tabIndex={-1}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      onKeyDown={onBoxKey}
      onBlur={(e) => {
        // the toggle button closes the picker itself on click; closing here too would reopen it on that click
        const next = e.relatedTarget as Node | null;
        if (next && !box.current?.contains(next) && !ignore?.contains(next)) closeRef.current({ picked: picked.current, refocus: false });
      }}
    >
      <label className="search hm-pick-search">
        <Icon name="search" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={onInputKey}
          placeholder="Search the Library"
          aria-label="Search the Library"
          spellCheck={false}
        />
      </label>
      <div className="hm-pick-list">
        {!items.length ? (
          <div className="hm-pick-empty">
            <span>Nothing in the Library yet.</span>
            <button type="button" className="btn xs" onClick={() => { closeRef.current({ picked: false, refocus: false }); navigate(routes.library()); }}>
              Open the Library
            </button>
          </div>
        ) : !groups.length ? (
          <div className="hm-pick-empty"><span>Nothing matches “{q.trim()}”.</span></div>
        ) : (
          groups.map((g) => (
            <div key={g.k} role="group" aria-label={KIND_LABEL[g.k].many}>
              <div className="menu-h">{KIND_LABEL[g.k].many}{g.k === suggested ? <span className="hm-pick-sug"> · suggested</span> : null}</div>
              <ul>
                {g.items.map((it) => {
                  const on = selected.includes(it.id);
                  return (
                    <li key={it.id}>
                      <button type="button" className="menu-i hm-pick-i" aria-pressed={on} data-id={it.id} onClick={() => toggle(it.id)}>
                        <span className="hm-pick-th" aria-hidden="true">
                          {it.images[0] ? <img src={it.images[0]} alt="" loading="lazy" /> : <Icon name={KIND_LABEL[it.kind].icon} size={14} />}
                        </span>
                        <span className="ellipsis">{it.name}</span>
                        {on ? <Icon name="check" size={16} className="hm-pick-ck" /> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </div>,
    document.body,
  );
}
