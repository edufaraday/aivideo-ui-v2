/* Which campaign's review is open, and where in it. A campaign is reviewed in one window, opened from its card in
   a conversation, from its folder, or by AVA when a sentence asks to see something ("show me the form"). */
import { useSyncExternalStore } from 'react';

export type Section = 'campaign' | 'adset' | 'ads' | 'click';
export interface ReviewAt { id: string; section?: Section; /** the preview shows the ad, or what a tap opens */ screen?: 'ad' | 'click'; ad?: string; /** a counter, so asking twice for the same place moves there again */ n: number }

let at: ReviewAt | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const review = {
  open(id: string, o: Omit<ReviewAt, 'id' | 'n'> = {}) { at = { id, ...o, n: (at?.n ?? 0) + 1 }; emit(); },
  close() { at = null; emit(); },
  get: () => at,
};
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useReview = (): ReviewAt | null => useSyncExternalStore(subscribe, review.get, review.get);
