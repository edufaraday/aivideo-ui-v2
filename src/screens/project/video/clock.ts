/* The clock of a composition: where the playhead is, and whether it runs. The frame, the transport and the
   timeline all read it, so pressing Play moves one thing and everything follows. It lives outside React because
   it changes on every frame: a component subscribes to the one value it draws. */
import { useSyncExternalStore } from 'react';

export class Clock {
  t = 0;
  playing = false;
  rate = 1;
  muted = false;
  len = 0;
  private subs = new Set<() => void>();
  private raf = 0;
  private last = 0;

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  private emit() { this.subs.forEach((f) => f()); }

  setLen(len: number) {
    if (len === this.len) return;
    this.len = len;
    if (this.t > len) this.t = len;
    this.emit();
  }
  seek(t: number) {
    const x = Math.min(this.len, Math.max(0, t));
    if (x === this.t) return;
    this.t = x;
    this.emit();
  }
  set(patch: { rate?: number; muted?: boolean }) {
    if (patch.rate !== undefined) this.rate = patch.rate;
    if (patch.muted !== undefined) this.muted = patch.muted;
    this.emit();
  }
  play() {
    if (this.playing || this.len <= 0) return;
    if (this.t >= this.len - 0.03) this.t = 0;
    this.playing = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
    this.emit();
  }
  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.emit();
  }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  private tick = (now: number) => {
    if (!this.playing) return;
    // a tab that was in the background comes back with one long frame: never jump more than a quarter second
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    this.t = Math.min(this.len, this.t + dt * this.rate);
    if (this.t >= this.len) { this.playing = false; this.emit(); return; }
    this.emit();
    this.raf = requestAnimationFrame(this.tick);
  };
}

/** Read one value of a clock; the component redraws when that value changes. */
export function useClock<T>(clock: Clock, pick: (c: Clock) => T): T {
  return useSyncExternalStore(clock.subscribe, () => pick(clock), () => pick(clock));
}

/** The clock of the Editor on screen, for the Media Panel (which adds at the playhead). */
export const editor: { clock: Clock | null } = { clock: null };
