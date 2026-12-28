/* App-wide events that don't belong in the store. */
import type { Aspect } from '@/data/types';
export const OPEN_CMDK = 'aivideo:cmdk';
export const openCommandK = () => window.dispatchEvent(new CustomEvent(OPEN_CMDK));

/** Open the "Save as format" dialog for a project (mounted once in App). */
export const OPEN_SAVE_FORMAT = 'aivideo:save-format';
export const openSaveFormat = (projectId: string, timelineId?: string) =>
  window.dispatchEvent(new CustomEvent(OPEN_SAVE_FORMAT, { detail: { projectId, timelineId } }));

/** The media panel puts things on the timeline: text, captions, transitions, effects, clips, audio.
    The Timeline listens, opens itself if needed, and inserts at the playhead. */
export const TIMELINE_ADD = 'aivideo:timeline-add';
export type TimelineAdd =
  | { lane: 'video'; label: string; src?: string; poster?: string; duration?: number }
  | { lane: 'text'; label: string; style?: string; duration?: number }
  | { lane: 'captions'; style: string; label: string }
  | { lane: 'transition'; label: string }
  | { lane: 'effect'; label: string; src?: string }
  | { lane: 'voice' | 'music'; label: string; src?: string; duration?: number };
export const addToTimeline = (item: TimelineAdd) => window.dispatchEvent(new CustomEvent<TimelineAdd>(TIMELINE_ADD, { detail: item }));

/** The media panel, opened on the Doc, puts things in the page: the page listens and places them where the caret
    last was (or at its end). */
export const DOC_ADD = 'aivideo:doc-add';
export type DocAdd = { id: string; kind: 'video' | 'image' | 'audio'; src: string; poster?: string; name: string; duration?: number; aspect?: Aspect };
export const addToDoc = (items: DocAdd[]) => window.dispatchEvent(new CustomEvent<DocAdd[]>(DOC_ADD, { detail: items }));

/** Words put into the chat's field from somewhere else (a clip's menu, a starting point): the field takes them and
    the keys. With a thread, only that conversation's field takes them. */
export const AVA_WRITE = 'aivideo:ava-write';
export const writeToAva = (text: string, thread?: string) => window.dispatchEvent(new CustomEvent<{ text: string; thread?: string }>(AVA_WRITE, { detail: { text, thread } }));

/** The Media Panel's console is set up from somewhere else (a clip's "Continue this shot"): the panel opens on it. */
export const PROMPT_SEED = 'aivideo:prompt-seed';
export type PromptSeed = { kind: 'video' | 'image'; prompt?: string; first?: { id: string; name: string; thumb: string } };
export const seedPrompt = (seed: PromptSeed) => window.dispatchEvent(new CustomEvent<PromptSeed>(PROMPT_SEED, { detail: seed }));

/** AVA's field becomes the generation console (Console mode), set up with what the asker hands over: a frame to
    start on, references picked somewhere else. AVA's panel may still be opening, so the last request waits for it. */
export const AVA_CONSOLE = 'aivideo:ava-console';
export type ToConsole = { prefill?: import('@/screens/project/media/shared').PromptPrefill; refs?: import('@/screens/project/media/shared').PromptRef[] };
let waiting: ToConsole | null = null;
export const toConsole = (x: ToConsole = {}) => { waiting = x; window.dispatchEvent(new CustomEvent<ToConsole>(AVA_CONSOLE, { detail: x })); };
export const takeConsole = (): ToConsole | null => { const x = waiting; waiting = null; return x; };
