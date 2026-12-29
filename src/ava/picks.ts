/* What a conversation is pointing at before the next line is sent (kept per conversation, while the app is open).

   Marking a frame AVA made, pointing at the moment under the playhead, dropping a clip on the field: each puts a
   small frame over the field, and the next line is about those. The thread's frames and the field share this, so a
   mark made up in the thread shows over the field at once. */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AvaRef } from '@/data/types';

const held = new Map<string, AvaRef[]>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const NONE: AvaRef[] = [];

export const refKey = (r: AvaRef): string =>
  r.k === 'moment' ? `m:${r.projectId}:${r.versionId ?? r.tl ?? ''}:${r.t}:${r.tEnd ?? ''}` : r.k === 'video' ? `v:${r.projectId}:${r.tl ?? ''}` : `g:${r.id ?? r.src}`;

export const pointing = {
  get: (thread: string): AvaRef[] => held.get(thread) ?? NONE,
  has: (thread: string, r: AvaRef) => (held.get(thread) ?? NONE).some((x) => refKey(x) === refKey(r)),
  add(thread: string, r: AvaRef) {
    const cur = held.get(thread) ?? NONE;
    if (cur.some((x) => refKey(x) === refKey(r))) return;
    // one moment at a time: pointing at another moment moves the finger
    held.set(thread, [...(r.k === 'moment' ? cur.filter((x) => x.k !== 'moment') : cur), r].slice(-8));
    emit();
  },
  remove(thread: string, r: AvaRef) {
    const cur = held.get(thread) ?? NONE;
    const next = cur.filter((x) => refKey(x) !== refKey(r));
    if (next.length === cur.length) return;
    held.set(thread, next);
    emit();
  },
  toggle(thread: string, r: AvaRef) { if (pointing.has(thread, r)) pointing.remove(thread, r); else pointing.add(thread, r); },
  clear(thread: string) { if (held.get(thread)?.length) { held.set(thread, NONE); emit(); } },
  /** a conversation got its id with its first line: what was pointed at comes along */
  move(from: string, to: string) { const cur = held.get(from); if (cur?.length) { held.set(to, cur); held.delete(from); emit(); } },
};

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const usePointing = (thread: string): AvaRef[] => useSyncExternalStore(subscribe, () => pointing.get(thread), () => pointing.get(thread));

/** what the pieces of a thread need to know about where they are */
export interface ChatWhere {
  thread: string;
  /** the project this conversation belongs to, if it has one */
  projectId?: string;
  studio: boolean;
  go: (to: string) => void;
  onSend: (text: string) => void;
}
export const ChatCtx = createContext<ChatWhere>({ thread: '', studio: true, go: () => undefined, onSend: () => undefined });
export const useChat = () => useContext(ChatCtx);
