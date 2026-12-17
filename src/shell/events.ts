/* App-wide events that don't belong in the store. */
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
export type DocAdd = { id: string; kind: 'video' | 'image' | 'audio'; src: string; poster?: string; name: string; duration?: number; aspect?: '9:16' | '16:9' | '1:1' | '4:5' };
export const addToDoc = (items: DocAdd[]) => window.dispatchEvent(new CustomEvent<DocAdd[]>(DOC_ADD, { detail: items }));
