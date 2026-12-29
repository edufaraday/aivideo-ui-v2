/* A row that scrolls sideways (a board's columns) holding things that scroll up and down (a column's cards).

   A browser gives a wheel or trackpad gesture to the first scrolling thing under the pointer and keeps it there, so
   a sideways swipe that begins over a column would move nothing. Here every sideways move goes to the row, wherever
   the pointer is, and up and down stays with what is under it. The empty parts of the row can be dragged too, for a
   mouse whose wheel only turns one way (Shift and the wheel works as well). */
import { useCallback, useEffect, useState, type RefObject } from 'react';

const BUSY = 'a, button, input, textarea, select, label, [draggable="true"], [contenteditable="true"], [role="menu"], [role="dialog"]';

/** something between the pointer and the row that scrolls sideways by itself keeps its own gesture */
function innerRow(from: EventTarget | null, row: HTMLElement) {
  for (let n = from as HTMLElement | null; n && n !== row; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}

export function useSideways(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const row = ref.current;
    if (!row) return;

    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return; // a pinch, or the browser's zoom
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey && !e.deltaX ? e.deltaY : 0;
      if (!dx || row.scrollWidth <= row.clientWidth || innerRow(e.target, row)) return;
      row.scrollLeft += dx * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? row.clientWidth : 1);
      // the gesture is the row's, also at its ends: nothing behind it moves and the browser does not go back a page
      e.preventDefault();
    };

    let drag: { x: number; left: number; id: number; on: boolean } | null = null;
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || e.pointerType !== 'mouse' || row.scrollWidth <= row.clientWidth) return;
      if ((e.target as HTMLElement).closest(BUSY)) return;
      drag = { x: e.clientX, left: row.scrollLeft, id: e.pointerId, on: false };
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) {
        if (Math.abs(dx) < 5) return;
        drag.on = true;
        row.classList.add('is-panning');
        try { row.setPointerCapture(drag.id); } catch { /* the pointer is gone */ }
      }
      row.scrollLeft = drag.left - dx;
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      if (drag.on) {
        row.classList.remove('is-panning');
        // the press that ends a drag is not a click on what lies under it
        const eat = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
        window.addEventListener('click', eat, { capture: true, once: true });
        window.setTimeout(() => window.removeEventListener('click', eat, true), 0);
      }
      drag = null;
    };

    row.addEventListener('wheel', wheel, { passive: false });
    row.addEventListener('pointerdown', down);
    row.addEventListener('pointermove', move);
    row.addEventListener('pointerup', up);
    row.addEventListener('pointercancel', up);
    return () => {
      row.removeEventListener('wheel', wheel);
      row.removeEventListener('pointerdown', down);
      row.removeEventListener('pointermove', move);
      row.removeEventListener('pointerup', up);
      row.removeEventListener('pointercancel', up);
      row.classList.remove('is-panning');
    };
  }, [ref]);
}

/** A row of things that runs past the edge (Home's recent projects): which ends still hide something, and a way to
    turn a page of it, for a mouse whose wheel only goes up and down. */
export function useRowEdges(ref: RefObject<HTMLElement | null>, count: number) {
  const [edge, setEdge] = useState({ start: true, end: true });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const next = { start: el.scrollLeft < 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 };
    setEdge((e) => (e.start === next.start && e.end === next.end ? e : next));
  }, [ref]);
  useEffect(() => {
    measure();
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, measure, count]);
  const page = useCallback((dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.82, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [ref]);
  return { edge, measure, page };
}
