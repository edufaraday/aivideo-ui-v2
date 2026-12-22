/* Two small pieces of shell state that several screens share and the URL does not carry.

   The side panel: the column on the right of a project. It holds one thing at a time, and each has its own door:
   the conversation with AVA (AVA's mark in the project's bar), or the comments of the cut on screen (the pencil
   in the Editor: with the comments up, the picture takes the pencil). The Editor says when there are comments to
   show (and how many are open), and draws them into the place the panel gives it.

   The left navigation: docked beside Home, Projects and the Library; inside a project it is out of the way and
   comes over the work when it is asked for (the button in the project's bar, the window's left edge, ⌘\). */
import { useSyncExternalStore } from 'react';
import { actions } from '@/data/store';

export type SideTab = 'chat' | 'notes';
type Side = {
  open: boolean;
  /** what the panel holds: the conversation, or the comments of the cut on screen */
  tab: SideTab;
  /** the conversation was up when the comments came: it comes back when they go */
  back: boolean;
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
    // the comments are a mode of the Editor: a visit never starts in it
    return { open: typeof v?.open === 'boolean' ? v.open : roomy(), tab: 'chat', free: v?.free === true, talk: typeof v?.talk === 'string' ? v.talk : null };
  } catch { return { open: roomy(), tab: 'chat', free: false, talk: null }; }
}

let state: Side = { ...saved(), back: false, notes: false, count: 0, host: null, nav: false };
/** Who has comments to show right now: the Editor with a cut on screen, a video's own page. Each speaks for itself,
    so one of them leaving (a render closed over the Editor) never takes the other's comments away. */
const offers = new Map<symbol, number>();
const subs = new Set<() => void>();

function set(patch: Partial<Side>) {
  let changed = false;
  (Object.keys(patch) as (keyof Side)[]).forEach((k) => { if (state[k] !== patch[k]) changed = true; });
  if (!changed) return;
  state = { ...state, ...patch };
  if ('open' in patch || 'tab' in patch || 'free' in patch || 'talk' in patch) {
    // what is kept is the conversation's place: with the comments up, whether it was open before them
    try { localStorage.setItem(KEY, JSON.stringify({ open: state.tab === 'notes' ? state.back : state.open, free: state.free, talk: state.talk })); } catch { /* private mode */ }
  }
  subs.forEach((f) => f());
}

export const side = {
  get: () => state,
  /** what is up: the comments only while a cut is on screen */
  tab: (): SideTab => (state.notes && state.tab === 'notes' ? 'notes' : 'chat'),
  setOpen: (open: boolean) => set(open ? { open } : { open, tab: 'chat', back: false }),
  /** AVA's mark: the conversation comes, or goes. With the comments up it takes their place. */
  toggle: () => set(state.open && side.tab() === 'chat' ? { open: false } : { open: true, tab: 'chat', back: false }),
  /** bring the conversation, or the comments of the cut on screen */
  show: (tab: SideTab) => {
    if (tab === 'chat') set({ open: true, tab: 'chat', back: false });
    else if (side.tab() !== 'notes') set({ open: true, tab: 'notes', back: state.open });
    else set({ open: true });
  },
  /** the comments go: the conversation comes back if it was there before them */
  leaveNotes: () => { if (state.tab === 'notes') set({ tab: 'chat', open: state.back, back: false }); },
  /** A screen with a cut on it says its comments can be shown here, and how many are open; null takes that back.
      `who` is that screen's own token, so it can only take back what it gave. */
  offerNotes: (who: symbol, count: number | null) => {
    if (count === null) offers.delete(who); else offers.set(who, count);
    const notes = offers.size > 0;
    const open = notes ? [...offers.values()][offers.size - 1] : 0;
    // the last cut left the screen with its comments up
    if (!notes && state.tab === 'notes') set({ notes, count: 0, tab: 'chat', open: state.back, back: false });
    else set({ notes, count: open });
  },
  setHost: (host: HTMLElement | null) => set({ host }),
  setNav: (nav: boolean) => set({ nav }),
  /** AVA beside a page that is not a project */
  setFree: (free: boolean) => set({ free }),
  toggleFree: () => set({ free: !state.free }),
  /** which conversation that panel holds; null starts a new one */
  setTalk: (talk: string | null) => set({ talk }),
  /** after a reset of the demo: back to how a first visit finds it */
  reset: () => { set({ open: roomy(), tab: 'chat', back: false, nav: false, free: false, talk: null }); try { localStorage.removeItem(KEY); } catch { /* private mode */ } },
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
