/* "@" in a field: the people you work with and the things in the Library, by name, without leaving the sentence.
   The field keeps the caret; this list only follows what is typed after the @. Up and Down move, Enter or Tab
   picks, Esc puts it away. */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Person } from '@/data/types';
import { Icon } from './Icon';
import { Avatar } from './parts';

export interface AtOption {
  id: string;
  label: string;
  hint?: string;
  person?: Person;
  image?: string;
  icon?: string;
  /** a quiet header over the first option of each group */
  group?: string;
}
export type AtState = { start: number; query: string; i: number };

/** the "@word" the caret is at the end of, if any */
export function atQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|[\s(])@([\p{L}\p{N}_-]{0,24})$/u.exec(text.slice(0, caret));
  return m ? { start: m.index + m[1].length, query: m[2] } : null;
}

const fold = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** does a name (or one of its words) start with what was typed? */
export const atMatch = (query: string, ...names: string[]) => {
  const q = fold(query);
  return !q || names.some((n) => fold(n).split(/\s+/).some((w) => w.startsWith(q)));
};
/** the same name, however it was typed */
export const sameName = (a: string, b: string) => fold(a) === fold(b);

/** Keys for a field that has the list open. Returns true when the key was the list's. */
export function atKey(e: KeyboardEvent, at: AtState | null, options: AtOption[], set: (at: AtState | null) => void, pick: (o: AtOption) => void): boolean {
  if (!at || !options.length) return false;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    set({ ...at, i: (at.i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length });
    return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(options[Math.min(at.i, options.length - 1)]); return true; }
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); set(null); return true; }
  return false;
}

export function AtMenu({ anchor, options, index, onIndex, onPick, at }: {
  /** the field (or its pill): the list opens under its left edge, or above when there is no room */
  anchor: HTMLElement | null;
  options: AtOption[];
  index: number;
  onIndex: (i: number) => void;
  onPick: (o: AtOption) => void;
  /** a point to open at instead (the caret, where the field can say where it is) */
  at?: { x: number; y: number };
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const r = anchor?.getBoundingClientRect();
    const x = at?.x ?? (r ? r.left + 44 : 8);
    const below = at?.y ?? (r ? r.bottom + 8 : 8);
    const above = (at ? at.y - 28 : r ? r.top - 8 : 8) - h;
    const left = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    const top = below + h > window.innerHeight - 8 && above > 8 ? above : below;
    setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
  }, [anchor, at?.x, at?.y, options.length]);

  useLayoutEffect(() => {
    box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [index]);

  if (!options.length) return null;
  return createPortal(
    <div
      ref={box}
      className="menu at-menu"
      role="listbox"
      aria-label="People and the Library"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      // the field keeps the caret
      onPointerDown={(e) => e.preventDefault()}
    >
      {options.map((o, i) => (
        <div key={o.id}>
          {o.group && o.group !== options[i - 1]?.group ? <div className="menu-h">{o.group}</div> : null}
          <button
            type="button"
            role="option"
            aria-selected={i === index}
            className="menu-i at-i"
            tabIndex={-1}
            onPointerMove={() => { if (i !== index) onIndex(i); }}
            onClick={() => onPick(o)}
          >
            {o.person ? <Avatar person={o.person} size="xs" /> : (
              <span className="at-th" aria-hidden="true">{o.image ? <img src={o.image} alt="" loading="lazy" /> : <Icon name={o.icon ?? 'library'} size={14} />}</span>
            )}
            <span className="ellipsis">{o.label}</span>
            {o.hint ? <span className="hint ellipsis">{o.hint}</span> : null}
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
