/* Small React hooks for the Video view and the review link. Layout decisions that CSS alone can't make (which
   controls exist on a phone, how wide the notes panel is next to the AVA dock, where the keyboard is) are made here,
   once. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { revealInList } from './model';

/** Same breakpoint as the shell: at or under this, the sidebar becomes a tab bar and the editor goes one column. */
export const PHONE_QUERY = '(max-width: 760px)';

function mql(query: string): MediaQueryList | null {
  try { return window.matchMedia(query); } catch { return null; }
}

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => mql(query)?.matches ?? false);
  useEffect(() => {
    const m = mql(query);
    if (!m) return;
    const h = () => setOn(m.matches);
    h();
    m.addEventListener('change', h);
    return () => m.removeEventListener('change', h);
  }, [query]);
  return on;
}

export const usePhone = () => useMedia(PHONE_QUERY);

/** A callback with a stable identity that always runs the latest closure, so memoised children don't re-render
    every frame while the playhead moves. */
export function useStable<A extends unknown[], R>(fn: (...a: A) => R): (...a: A) => R {
  const ref = useRef(fn);
  useLayoutEffect(() => { ref.current = fn; });
  return useCallback((...a: A) => ref.current(...a), []);
}

/** Watches an element's width and returns a size name. Only re-renders when the name changes. `dep` re-measures
    when something other than the width changes the answer (the assets drawer opening, say). */
export function useWidthClass(ref: RefObject<HTMLElement | null>, pick: (w: number) => string, dep?: unknown): string {
  const [name, setName] = useState('');
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const next = pickRef.current(el.clientWidth);
      setName((cur) => (cur === next ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, dep]);
  return name;
}

/** Phones: keeps the editor inside the part of the screen the on-screen keyboard leaves.
    Browsers on phones shrink only the visual viewport when the keyboard opens, so a 100dvh layout would put the
    field being typed into under the keyboard and the browser would pan the whole page to find it. While a field in
    the view has focus and a keyboard is up, this writes straight onto the root (no React render):
    --vv-vvh (visible height), --vv-top (where the root starts) and data-kb = comp | name | list (which field).
    The CSS then sizes the root to what's visible and shrinks the player. It also undoes the page pan. */
export function useKeyboardRoom(ref: RefObject<HTMLElement | null>, on: boolean) {
  useEffect(() => {
    const el = ref.current;
    const vv = window.visualViewport;
    if (!on || !el || !vv) return;
    let raf = 0;
    let reveal = 0;

    const apply = () => {
      raf = 0;
      const a = document.activeElement as HTMLElement | null;
      const field = !!a && el.contains(a) && a.matches('input, textarea, [contenteditable="true"]');
      // a pinch-zoomed page also has a short visual viewport; only an unzoomed one means a keyboard
      const kb = field && vv.scale < 1.02 && window.innerHeight - vv.height > 120;
      if (!kb) {
        if (el.dataset.kb) {
          delete el.dataset.kb;
          el.style.removeProperty('--vv-vvh');
          el.style.removeProperty('--vv-top');
        }
        return;
      }
      if (window.scrollY !== 0) window.scrollTo(0, 0);
      const top = Math.max(0, Math.round(el.getBoundingClientRect().top));
      const where = a!.closest('.vv-guest') ? 'name' : a!.closest('.vv-comp') ? 'comp' : 'list';
      el.style.setProperty('--vv-vvh', `${Math.round(vv.height)}px`);
      el.style.setProperty('--vv-top', `${top}px`);
      if (el.dataset.kb !== where) el.dataset.kb = where;
      // a reply or an edit inside the list: once the list has its new height, bring the field into it
      if (where === 'list') {
        cancelAnimationFrame(reveal);
        reveal = requestAnimationFrame(() => {
          const list = el.querySelector<HTMLElement>('.vv-list');
          const row = a!.closest<HTMLElement>('.vv-reply, .vv-edit') ?? a!;
          if (list && list.contains(row)) revealInList(list, row, false);
        });
      }
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(apply); };
    // focus moves before the keyboard does; wait a frame so activeElement and the viewport have settled
    const onFocus = () => schedule();

    vv.addEventListener('resize', schedule);
    vv.addEventListener('scroll', schedule);
    el.addEventListener('focusin', onFocus);
    el.addEventListener('focusout', onFocus);
    schedule();
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(reveal);
      vv.removeEventListener('resize', schedule);
      vv.removeEventListener('scroll', schedule);
      el.removeEventListener('focusin', onFocus);
      el.removeEventListener('focusout', onFocus);
      delete el.dataset.kb;
      el.style.removeProperty('--vv-vvh');
      el.style.removeProperty('--vv-top');
    };
  }, [ref, on]);
}
