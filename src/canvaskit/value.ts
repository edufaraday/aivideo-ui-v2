/* A number that changes often (the zoom level) and only a few small components read: they subscribe to it, so the
   canvas itself never re-renders when the camera moves. */
import { useSyncExternalStore } from 'react';

export type Value = { get: () => number; set: (n: number) => void; sub: (f: () => void) => () => void };

export function createValue(v0: number): Value {
  let v = v0;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    set: (n) => { if (n === v) return; v = n; subs.forEach((f) => f()); },
    sub: (f) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}

export function useValue(v: Value): number {
  return useSyncExternalStore(v.sub, v.get, v.get);
}
