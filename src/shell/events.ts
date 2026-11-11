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
