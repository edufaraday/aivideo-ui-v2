/* FlowTimeline: a registry of Web Animations on one clock.

   Every track is a real `Animation` (so opacity, transform and filter run on the compositor), created with
   `delay = at` and `fill: 'both'`, which makes each animation's own currentTime equal to the clock. Playing sets the
   same start time and rate on all of them; pausing and seeking set the same currentTime. Nothing here uses
   requestAnimationFrame for what is on screen, so the whole flow can be paused, slowed and scrubbed, and it holds
   still (correctly) when the tab's frame clock is frozen.

   Because every track fills both ways, two tracks on the SAME property of the SAME element do not chain: the one
   added later wins for the whole clock. Use one track with keyframe offsets, or animate a parent/child instead. */

export interface TrackOpts {
  /** when it starts on the clock, ms */
  at: number;
  duration: number;
  easing?: string;
  pseudoElement?: string;
}

type Frames = Keyframe[] | PropertyIndexedKeyframes;
type Cue = { at: number; dir: 1 | -1; fn: () => void; fired: boolean };

const FAR = 10_000_000;
/** a switch lands a hair before its instant, so seeking to exactly that instant is already past it */
const NUDGE = 1e-9;

export class FlowTimeline {
  private tracks: { el: Element; anim: Animation }[] = [];
  private clock: Animation;
  private cues: Cue[] = [];
  private timer = 0;
  private raf = 0;
  private playing = false;
  private held = 0;
  private speed = 1;
  private dead = false;
  /** the clock's last instant; grows as tracks are added unless set explicitly */
  private last = 0;
  private fixedEnd: number | null = null;
  /** switches are long tracks by construction: they do not make the clock longer */
  private quiet = false;

  constructor() {
    // the clock itself: an effect with no target, so it shares the document timeline with every track
    this.clock = new Animation(new KeyframeEffect(null, null, { duration: FAR, fill: 'both' }), document.timeline);
    this.clock.pause();
    this.clock.currentTime = 0;
  }

  /* ---------- tracks ---------- */

  /** Animate `el` between explicit keyframes, starting at `at` on the clock. Before it the first keyframe holds,
      after it the last one does. Returns the Animation (rarely needed). */
  add(el: Element, keyframes: Frames, o: TrackOpts): Animation {
    const anim = el.animate(keyframes, {
      delay: o.at, duration: Math.max(0.001, o.duration), easing: o.easing ?? 'linear', fill: 'both', pseudoElement: o.pseudoElement,
    });
    this.tracks.push({ el, anim });
    if (!this.quiet) this.last = Math.max(this.last, o.at + o.duration);
    this.sync(anim);
    return anim;
  }

  /** From the given values to wherever the element naturally is. For things arriving: the last frame IS the
      element's own style, so removing the track at settle changes nothing. */
  from(el: Element, props: Keyframe, o: TrackOpts): Animation {
    return this.add(el, [{ ...props, offset: 0 }], o);
  }

  /** From wherever the element naturally is to the given values. For things leaving. */
  to(el: Element, props: Keyframe, o: TrackOpts): Animation {
    return this.add(el, [{ ...props, offset: 1 }], o);
  }

  /** A property that switches from `a` to `b` exactly at `at` (a before it, b from it on).
      One long track with the switch on a keyframe offset: a 1ms animation ending at `at` is not exact in browsers. */
  step(el: Element, prop: string, a: string, b: string, at: number): Animation {
    this.last = Math.max(this.last, at);
    this.quiet = true;
    try {
      if (at <= 0) return this.add(el, { [prop]: [b, b] }, { at: 0, duration: 1 });
      return this.add(el, [
        { [prop]: a, offset: 0, easing: 'steps(1, end)' },
        { [prop]: b, offset: 0.5 - NUDGE },
        { [prop]: b, offset: 1 },
      ], { at: 0, duration: at * 2 });
    } finally { this.quiet = false; }
  }

  /** Visible only from `a` up to (not including) `b`; hidden before and after. One track, so it never fights
      itself the way a show() and a hide() on the same element would. */
  between(el: Element, a: number, b: number): Animation {
    if (a <= 0) return this.hide(el, b);
    this.last = Math.max(this.last, b);
    this.quiet = true;
    try {
      return this.add(el, [
        { visibility: 'hidden', offset: 0, easing: 'steps(1, end)' },
        { visibility: 'visible', offset: Math.max(0, a / (b * 2) - NUDGE), easing: 'steps(1, end)' },
        { visibility: 'hidden', offset: 0.5 - NUDGE },
        { visibility: 'hidden', offset: 1 },
      ], { at: 0, duration: b * 2 });
    } finally { this.quiet = false; }
  }

  /** Hidden (visibility) before `at`, visible from it. */
  show(el: Element, at: number): Animation { return this.step(el, 'visibility', 'hidden', 'visible', at); }
  /** Visible before `at`, hidden (visibility) from it. */
  hide(el: Element, at: number): Animation { return this.step(el, 'visibility', 'visible', 'hidden', at); }

  /** Drop every track on an element (to replace what shared code put there). */
  clear(el: Element) {
    this.tracks = this.tracks.filter((t) => {
      if (t.el !== el) return true;
      t.anim.cancel();
      return false;
    });
  }

  /* ---------- the clock ---------- */

  get now(): number {
    if (!this.playing) return this.held;
    const t = Number(this.clock.currentTime ?? this.held);
    return Math.max(0, Math.min(t, FAR));
  }

  /** the clock's last instant */
  get duration(): number { return this.fixedEnd ?? this.last; }
  set duration(ms: number) { this.fixedEnd = ms; }

  get rate(): number { return this.speed; }
  /** 1 is real time, 0.25 quarter speed, negative plays back toward 0 */
  set rate(r: number) {
    if (!r || r === this.speed) return;
    const t = this.now;
    this.speed = r;
    if (this.playing) { this.held = t; this.start(); }
  }

  get paused(): boolean { return !this.playing; }

  play() {
    if (this.dead) return;
    this.held = this.now;
    this.playing = true;
    this.start();
  }

  pause() {
    if (this.dead) return;
    const t = this.now;
    this.playing = false;
    this.held = t;
    this.all().forEach((a) => { a.pause(); a.currentTime = t; });
    this.disarm();
  }

  /** Show any instant. Keeps playing from there if it was playing. */
  seek(ms: number) {
    if (this.dead) return;
    const t = Math.max(0, ms);
    this.held = t;
    this.cues.forEach((c) => { c.fired = c.dir === 1 ? t >= c.at : t <= c.at; });
    if (this.playing) this.start();
    else this.all().forEach((a) => { a.currentTime = t; });
  }

  /** Run `fn` with the clock showing instant `ms` (to measure how things will be then), then put it back.
      Nothing is painted in between. Tracks added inside land on the real clock. */
  peek<R>(ms: number, fn: () => R): R {
    const was = this.playing;
    const t = this.now;
    this.all().forEach((a) => { a.pause(); a.currentTime = ms; });
    this.playing = false;
    this.held = ms;
    try { return fn(); } finally {
      this.held = t;
      this.all().forEach((a) => { a.currentTime = t; });
      if (was) { this.playing = true; this.start(); }
    }
  }

  /** Call `fn` once when the clock passes `at` (playing forward by default; dir -1 for playing back). */
  cue(at: number, fn: () => void, dir: 1 | -1 = 1) {
    this.cues.push({ at, dir, fn, fired: false });
    if (this.playing) this.arm();
  }

  /** Resolves when the clock reaches its last instant playing forward. */
  get finished(): Promise<void> {
    return new Promise((resolve) => this.cue(this.duration, resolve));
  }

  /** Remove every track and stop the clock. Elements go back to their own styles. */
  cancel() {
    this.dead = true;
    this.playing = false;
    this.disarm();
    this.tracks.forEach((t) => t.anim.cancel());
    this.tracks = [];
    this.cues = [];
    this.clock.cancel();
  }

  get size(): number { return this.tracks.length; }

  /* ---------- inside ---------- */

  private all(): Animation[] { return [this.clock, ...this.tracks.map((t) => t.anim)]; }

  /** a new track joins the clock where it is */
  private sync(anim: Animation) {
    if (this.playing && this.clock.startTime !== null) {
      anim.playbackRate = this.speed;
      anim.startTime = this.clock.startTime;
    } else {
      anim.pause();
      anim.currentTime = this.held;
    }
  }

  private start() {
    const t0 = Number(document.timeline.currentTime ?? 0);
    const startTime = t0 - this.held / this.speed;
    this.all().forEach((a) => {
      a.playbackRate = this.speed;
      a.startTime = startTime;
    });
    this.arm();
  }

  private disarm() {
    window.clearTimeout(this.timer);
    cancelAnimationFrame(this.raf);
    this.timer = 0;
    this.raf = 0;
  }

  /** cues are checked on frames, and on a timer so they still fire when the tab draws no frames */
  private arm() {
    this.disarm();
    if (!this.playing) return;
    const tick = () => {
      if (!this.playing || this.dead) return;
      const t = this.now;
      const fwd = this.speed > 0;
      const due = this.cues.filter((c) => !c.fired && (c.dir === 1) === fwd && (fwd ? t >= c.at : t <= c.at));
      due.forEach((c) => { c.fired = true; });
      due.forEach((c) => { if (!this.dead) c.fn(); });
      if (!this.playing || this.dead) return;
      const next = this.cues.filter((c) => !c.fired && (c.dir === 1) === fwd).map((c) => Math.abs(c.at - this.now) / Math.abs(this.speed));
      if (!next.length) return;
      window.clearTimeout(this.timer);
      cancelAnimationFrame(this.raf);
      this.timer = window.setTimeout(tick, Math.max(4, Math.min(...next)));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
}
