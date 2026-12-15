/* Watch first, edit on request.

   The Editor opens on the video and what people said about it: the same page a client reviews on. The tools (the
   media panel, the timelines, the timeline itself) come when someone asks for them with Edit, and from then on this
   project opens that way for that person. A project with nothing cut yet has nothing to watch, so it opens ready
   to cut. A tiny external store, so the top bar's button and the view agree. */
import { useSyncExternalStore } from 'react';

const KEY = (personId: string, projectId: string) => `aivideo.edit.${personId}.${projectId}`;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** what this person chose for this project: true (edit), false (watch), or null when they never chose */
export function editingPref(personId: string, projectId: string): boolean | null {
  try {
    const v = localStorage.getItem(KEY(personId, projectId));
    return v === '1' ? true : v === '0' ? false : null;
  } catch { return null; }
}
export function setEditing(personId: string, projectId: string, on: boolean) {
  try { localStorage.setItem(KEY(personId, projectId), on ? '1' : '0'); } catch { /* private mode: it holds until the page goes */ }
  mem.set(KEY(personId, projectId), on);
  subs.forEach((f) => f());
}
/** private mode keeps the choice for the visit */
const mem = new Map<string, boolean>();

export function useEditingPref(personId: string, projectId: string): boolean | null {
  return useSyncExternalStore(subscribe, () => mem.get(KEY(personId, projectId)) ?? editingPref(personId, projectId));
}
