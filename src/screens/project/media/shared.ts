/* Types the panel's tabs share. */
import type { Project } from '@/data/types';
import type { ConKind } from '../playground/model';
import type { Where } from './place';

/** something a take follows: a picture (when no type is given), a clip or a sound */
export type PromptRef = { id: string; name: string; thumb?: string; type?: 'image' | 'video' | 'audio' };
export type PromptPrefill = { kind?: ConKind; prompt?: string; model?: string; /** how many takes */ count?: number; /** the picture the shot starts on */ first?: PromptRef };
export type PromptApi = {
  /** the words in the field now */
  text: () => string;
  prefill: (x: PromptPrefill) => void;
  focus: () => void;
  addRefs: (refs: PromptRef[]) => void;
};

export type TabProps = {
  project: Project;
  where: Where;
  /** columns for media grids at the panel's current width */
  cols: number;
  /** jump to the Media tab and set up its prompt box */
  openPrompt: (x: PromptPrefill) => void;
};

export const LS = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch { return fallback; }
  },
  write(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
  },
};

/** Brand colours for CTA-style text, from the Library (accent on deep). */
export function brandColours(items: { kind: string; colors?: { name: string; hex: string }[] }[]): { accent: string; deep: string; name: string } | null {
  const b = items.find((i) => i.kind === 'brand' && i.colors && i.colors.length >= 2);
  if (!b || !b.colors) return null;
  const [a, d] = b.colors;
  return { accent: a.hex, deep: d.hex, name: a.name };
}
