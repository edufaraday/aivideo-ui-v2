/* Phones (≤760px, the same breakpoint as the shell's tab bar) get their own layouts for Canvas, Present and Projects.
   One MediaQueryList for the whole app; components re-render only when the answer flips. */
import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 760px)';
const mql: MediaQueryList | null = typeof window !== 'undefined' && 'matchMedia' in window ? window.matchMedia(QUERY) : null;

function subscribe(cb: () => void) {
  if (!mql) return () => {};
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}
const get = () => !!mql?.matches;
const getServer = () => false;

export function usePhone(): boolean {
  return useSyncExternalStore(subscribe, get, getServer);
}

/** Smooth scrolling unless the person asked for less motion. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}
