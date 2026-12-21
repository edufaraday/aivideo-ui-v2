/* Two small pieces of shell state that several screens share and the URL does not carry.

   The side panel: the column on the right of a project. It is open or closed, and it has two faces: the project's
   Chat, and the Notes of the video on screen. The Editor says when there are notes to show (and how many are
   open), and draws them into the place the panel gives it.

   The left navigation: docked beside Home, Projects and the Library; inside a project it is out of the way and
   comes over the work when it is asked for (the button in the project's bar, the window's left edge, ⌘\). */
import { useSyncExternalStore } from 'react';
import { actions } from '@/data/store';

export type SideTab = 'chat' | 'notes';
type Side = {
  open: boolean;
  /** the face this person last chose */
  tab: SideTab;
  /** a video is on screen: the panel has Notes to show */
  notes: boolean;
  /** open notes on that video */
  count: number;
  /** where the Editor draws its notes */
  host: HTMLElement | null;
  /** the left navigation is over the work */
  nav: boolean;
  /** outside a project: AVA's panel is open beside the page */
  free: boolean;
  /** the conversation in that panel (null: a new one, made when the first words are sent) */
  talk: string | null;
};

const KEY = 'aivideo.side';
const PHONE = '(max-width: 760px)';
export const isPhone = () => { try { return window.matchMedia(PHONE).matches; } catch { return false; } };

/** In a wide window the panel has its own column, and a first visit finds it open. In a narrow one it would lie
    over the work, so it waits to be asked for. Once the person has opened or closed it, that is what it does. */
const ROOMY = '(min-width: 1100px)';
const roomy = () => { try { return window.matchMedia(ROOMY).matches; } catch { return true; } };

function saved(): Pick<Side, 'open' | 'tab' | 'free' | 'talk'> {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Side> | null;
    return { open: typeof v?.open === 'boolean' ? v.open : roomy(), tab: v?.tab === 'notes' ? 'notes' : 'chat', free: v?.free === true, talk: typeof v?.talk === 'string' ? v.talk : null };
  } catch { return { open: roomy(), tab: 'chat', free: false, talk: null }; }
}

let state: Side = { ...saved(), notes: false, count: 0, host: null, nav: false };
const subs = new Set<() => void>();

function set(patch: Partial<Side>) {
  let changed = false;
  (Object.keys(patch) as (keyof Side)[]).forEach((k) => { if (state[k] !== patch[k]) changed = true; });
  if (!changed) return;
  state = { ...state, ...patch };
  if ('open' in patch || 'tab' in patch || 'free' in patch || 'talk' in patch) {
    try { localStorage.setItem(KEY, JSON.stringify({ open: state.open, tab: state.tab, free: state.free, talk: state.talk })); } catch { /* private mode */ }
  }
  subs.forEach((f) => f());
}

export const side = {
  get: () => state,
  /** the face that is up: Notes only while a video is on screen */
  tab: (): SideTab => (state.notes && state.tab === 'notes' ? 'notes' : 'chat'),
  setOpen: (open: boolean) => set({ open }),
  toggle: () => set({ open: !state.open }),
  /** open the panel on one of its faces */
  show: (tab: SideTab) => set({ open: true, tab }),
  setTab: (tab: SideTab) => set({ tab }),
  setNotes: (notes: boolean, count = 0) => set({ notes, count }),
  setHost: (host: HTMLElement | null) => set({ host }),
  setNav: (nav: boolean) => set({ nav }),
  /** AVA beside a page that is not a project */
  setFree: (free: boolean) => set({ free }),
  toggleFree: () => set({ free: !state.free }),
  /** which conversation that panel holds; null starts a new one */
  setTalk: (talk: string | null) => set({ talk }),
  /** after a reset of the demo: back to how a first visit finds it */
  reset: () => { set({ open: roomy(), tab: 'chat', nav: false, free: false, talk: null }); try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
};

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function useSide() {
  const s = useSyncExternalStore(subscribe, side.get, side.get);
  return { ...s, tab: (s.notes && s.tab === 'notes' ? 'notes' : 'chat') as SideTab };
}

/** Bring the conversation up, wherever it lives on this screen: the side panel on a computer, the sheet on a phone. */
export function openChat() {
  if (isPhone()) actions.avaToggle(true);
  else if (/^\/p\//.test(window.location.pathname.replace(/^.*?(?=\/p\/)/, ''))) side.show('chat');
  else side.setFree(true);
}
