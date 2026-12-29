/* The Flow's numbers. One global clock starts at Enter; every time here is milliseconds on that clock at 1×.
   MOTION.md is the choreography these implement: change one, change the other. */

export const EASE = {
  /** things leaving: slow to start, gone quickly */
  EXIT: 'cubic-bezier(.3, 0, .8, .15)',
  /** things arriving: there almost at once, then a long settle */
  ENTER: 'cubic-bezier(.05, .7, .1, 1)',
  /** the travelers: a confident start and a soft landing */
  TRAVEL: 'cubic-bezier(.32, .72, 0, 1)',
  /** the axis that follows on a traveler's arc: holds back, then lands with the other */
  FOLLOW: 'cubic-bezier(.5, .04, .12, 1)',
  SOFT: 'cubic-bezier(.4, 0, .2, 1)',
  /** the input's arc: x + width ease out of rest and lead; y + height hold back, then land (one speed peak) */
  ARC_X: 'cubic-bezier(.3, 0, .15, 1)',
  ARC_Y: 'cubic-bezier(.45, 0, .15, 1)',
  LINEAR: 'linear',
} as const;

export const T = {
  /** real milliseconds after Enter at which the project is created and mounted, invisible */
  mount: 80,

  /* ---------- Phase A: let go (the user is still on the dashboard) ---------- */
  lock: { at: 0, duration: 160 },
  lead: { at: 0, duration: 200 },
  headline: { at: 40, duration: 280 },
  /** the sections under the hero and the left menu's contents do not leave in Phase A: they go quiet (this
      opacity, the sections a few px lower) and hold there, the ghost of the dashboard, until the workspace is
      arriving through them (`ghost`) */
  below: { at: 60, duration: 320, stagger: 30, quiet: 0.3, drop: 6 },
  sidebar: { at: 0, duration: 300, quiet: 0.3 },
  underline: { at: 140, duration: 320, stagger: 40 },
  chipIn: { at: 240, duration: 200 },
  /** the logo steps aside before the project's title arrives in its place (from 520) */
  logo: { at: 400, duration: 120 },

  /** the point of no return: Esc works before it; the travelers leave at it */
  commit: 520,

  /* ---------- Phase B: assemble ---------- */
  /** the quiet dashboard dissolves while the workspace is already coming up under it: a cross-dissolve, never a
      dip. It must stay >= .25 until the stage or the header is >= .4 (the lab checks this every 40ms). */
  ghost: { at: 600, duration: 300 },
  /** y + height take the whole duration; x + width lead and are done after `x` */
  input: { at: 520, duration: 720, x: 600 },
  /** the pill's own content (the words, the +) fades inside the traveler */
  words: { at: 560, duration: 320 },
  /** the decision lifts once the pill has started to clear its column, slowly enough to follow: both axes land together */
  chip: { at: 580, duration: 600 },
  edge: { at: 520, duration: 480 },
  /** the edge's top end retracts under the header's line, so it never crosses the title */
  edgeTop: { at: 520, duration: 80 },
  dots: { at: 520, duration: 380 },
  /** header hairline; back + title: `duration` is the position, `fade` the opacity (SOFT) */
  header: { at: 520, duration: 400, fade: 340 },
  /** the other two tabs, once the chip is within a few px of its slot (it lands at 1180) */
  tabs: { at: 960, duration: 300, stagger: 40 },
  /** More, Share, AVA on the right of the header */
  controls: { at: 640, duration: 300, stagger: 40 },
  /** the view's stage: `duration` is the position (ENTER), `fade` the opacity (SOFT) */
  stage: { at: 540, duration: 500, stagger: 60, fade: 300 },
  dockLine: { at: 540, duration: 420 },
  dockHead: { at: 560, duration: 280 },
  /** the prompt as the first message in AVA: it crosses with the words fading in the pill */
  bubble: { at: 580, duration: 340 },
  /** the destination input's own content fades into the traveler as the pill's goes */
  inputIn: { at: 700, duration: 300 },
  /** the real destination input shows and the traveler goes (pixel-identical) */
  swap: 1240,

  /** the clock's last instant; after it the flow settles and the view responds */
  end: 1300,

  /* ---------- the simple variants ---------- */
  reduced: { duration: 200 },
  /** the room (December): the dashboard fades, the project fades in under it, and the Line glides from the middle
      of the page to the foot of the screen */
  room: { duration: 620, out: 220, inAt: 120, in: 380 },
  phone: { duration: 240, rise: 8 },
} as const;

export type Timing = typeof T;
