/* The timeline's own marks. One family, drawn by one hand: a 16 px grid, a 1.5 px line with round ends and round
   corners, two pixels of air around every mark. Tools are lines; what plays is solid. Nothing here comes from the
   app's general icon set, so the timeline reads as one instrument. */
import type { ReactNode } from 'react';

const MARKS = {
  /* ---- the bar ---- */
  /* the timeline itself: three clips on three tracks */
  timeline: <><path className="tki-a" d="M2.75 4.25h6" /><path className="tki-b" d="M6 8h7.25" /><path className="tki-c" d="M2.75 11.75h4.5" /></>,
  select: <path d="M3.25 3.25l3.9 9.75 1.6-4.25 4.25-1.6z" />,
  /* a clip, and the blade through it */
  split: <><path d="M8 2.25v11.5" /><path d="M5.5 4.25H4A1.25 1.25 0 0 0 2.75 5.5v5A1.25 1.25 0 0 0 4 11.75h1.5" /><path d="M10.5 4.25H12a1.25 1.25 0 0 1 1.25 1.25v5A1.25 1.25 0 0 1 12 11.75h-1.5" /></>,
  undo: <><path d="M5.75 3.75l-3 3 3 3" /><path d="M2.75 6.75h6.5a3.25 3.25 0 0 1 0 6.5H7.5" /></>,
  redo: <><path d="M10.25 3.75l3 3-3 3" /><path d="M13.25 6.75h-6.5a3.25 3.25 0 0 0 0 6.5H8.5" /></>,
  /* a magnet: its two poles, and the bow that joins them */
  snap: <><path d="M4.25 2.75v1.5M11.75 2.75v1.5" /><path d="M4.25 7v1.5a3.75 3.75 0 0 0 7.5 0V7" /></>,
  less: <path d="M4 8h8" />,
  more: <path d="M8 4v8M4 8h8" />,
  /* the whole cut, edge to edge */
  fit: <><path d="M2.75 3.75v8.5M13.25 3.75v8.5" /><path d="M5.5 8h5" /><path d="M7 6.25L5.25 8 7 9.75M9 6.25L10.75 8 9 9.75" /></>,
  /* ---- what plays ---- */
  play: <path className="tki-s" d="M5.25 3.75v8.5L12.25 8z" />,
  pause: <><rect className="tki-f" x="3.75" y="3.25" width="3" height="9.5" rx="1" /><rect className="tki-f" x="9.25" y="3.25" width="3" height="9.5" rx="1" /></>,
  prev: <><path d="M3.75 4.25v7.5" /><path className="tki-s" d="M12 4.75v6.5L7 8z" /></>,
  next: <><path d="M12.25 4.25v7.5" /><path className="tki-s" d="M4 4.75v6.5L9 8z" /></>,
  sound: <><path d="M2.75 6.25H5L8.25 3.5v9L5 9.75H2.75z" /><path d="M10.75 6.1a2.75 2.75 0 0 1 0 3.8" /><path d="M12.6 4.25a5.3 5.3 0 0 1 0 7.5" /></>,
  muted: <><path d="M2.75 6.25H5L8.25 3.5v9L5 9.75H2.75z" /><path d="M10.75 6.25l3.25 3.5M14 6.25l-3.25 3.5" /></>,
  /* ---- the heads of the tracks ---- */
  video: <><rect x="1.75" y="4.25" width="8.5" height="7.5" rx="1.75" /><path d="M10.25 7.1l4-2.1v6l-4-2.1" /></>,
  audio: <><path d="M2.75 6.25H5L8.25 3.5v9L5 9.75H2.75z" /><path d="M10.75 6.1a2.75 2.75 0 0 1 0 3.8" /></>,
  text: <><path d="M3.75 3.75h8.5" /><path d="M8 3.75v8.5" /></>,
  shown: <><path d="M1.75 8S4 3.75 8 3.75 14.25 8 14.25 8 12 12.25 8 12.25 1.75 8 1.75 8z" /><circle cx="8" cy="8" r="1.75" /></>,
  hidden: <><path d="M2.25 6.5c1.3 2 3.35 3.25 5.75 3.25s4.45-1.25 5.75-3.25" /><path d="M8 9.75v2M4.6 8.8l-1.1 1.7M11.4 8.8l1.1 1.7" /></>,
  locked: <><rect x="3.25" y="7.25" width="9.5" height="6" rx="1.75" /><path d="M5.5 7.25v-2a2.5 2.5 0 0 1 5 0v2" /></>,
  unlocked: <><rect x="3.25" y="7.25" width="9.5" height="6" rx="1.75" /><path d="M5.5 7.25v-2a2.5 2.5 0 0 1 4.8-1" /></>,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  /* two clips drawn together */
  gap: <><path d="M8 3.25v9.5" /><path d="M2.25 8h3.5M4 6.25L5.75 8 4 9.75" /><path d="M13.75 8h-3.5M12 6.25L10.25 8 12 9.75" /></>,
  /* ---- which timeline, and Render ---- */
  render: <><rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2.5" /><path className="tki-s" d="M6.9 6.1v3.8L10.1 8z" /></>,
  check: <path d="M3.25 8.5l3 3 6.5-7" />,
  caret: <path d="M4.75 6.5L8 9.75l3.25-3.25" />,
  caretUp: <path d="M4.75 9.5L8 6.25l3.25 3.25" />,
  chooser: <path d="M5.25 6.25L8 3.5l2.75 2.75M5.25 9.75L8 12.5l2.75-2.75" />,
  dots: <><circle className="tki-f" cx="3.5" cy="8" r="1.1" /><circle className="tki-f" cx="8" cy="8" r="1.1" /><circle className="tki-f" cx="12.5" cy="8" r="1.1" /></>,
} satisfies Record<string, ReactNode>;

export type TkName = keyof typeof MARKS;

export function TkIcon({ name, size = 16, className }: { name: TkName; size?: number; className?: string }) {
  return (
    <svg
      className={`tki${className ? ` ${className}` : ''}`} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" data-mark={name}
    >
      {MARKS[name]}
    </svg>
  );
}
