/* What each timeline was before the last changes (Undo and Redo), kept while the app is open. The Editor steps
   through it; a change made from outside the Editor (AVA, asked in the chat) goes through `commitOutside`, so it is
   a step of the very same Undo. */
import { actions } from '@/data/store';
import type { Composition } from '@/data/types';

const HIST = new Map<string, { past: Composition[]; future: Composition[] }>();
export const hist = (id: string) => { let h = HIST.get(id); if (!h) { h = { past: [], future: [] }; HIST.set(id, h); } return h; };

/** Change a timeline from outside the Editor: `cur` is what it holds now, `next` what it holds after. */
export function commitOutside(id: string, cur: Composition, next: Composition) {
  const h = hist(id);
  h.past.push(cur); if (h.past.length > 80) h.past.shift();
  h.future = [];
  actions.setComp(id, next);
}
