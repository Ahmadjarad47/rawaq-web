/** Tiny tween/timeline toolkit — pure, no DOM, no three. Times are milliseconds. */

export type Easing = (t: number) => number;

export const clamp01 = (t: number): number => (Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export const EASE = {
  linear: (t: number): number => t,
  inQuad: (t: number): number => t * t,
  outQuad: (t: number): number => 1 - (1 - t) * (1 - t),
  inOutQuad: (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  outCubic: (t: number): number => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inOutSine: (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2,
  outExpo: (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  outBack: (t: number): number => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  smooth: (t: number): number => t * t * (3 - 2 * t),
} as const satisfies Record<string, Easing>;
export type EaseName = keyof typeof EASE;

/** progress of `t` inside [start, end], eased, clamped to 0..1 (0 before, 1 after). */
export const seg = (t: number, start: number, end: number, ease: Easing = EASE.linear): number => {
  if (end <= start) return t >= end ? 1 : 0;
  return ease(clamp01((t - start) / (end - start)));
};

/** A scrubbable master clock: play / pause / seek / speed. */
export class Timeline {
  time = 0;
  speed = 1;
  playing = false;

  constructor(readonly duration: number) {}

  get progress(): number { return this.duration > 0 ? this.time / this.duration : 1; }
  get atEnd(): boolean { return this.time >= this.duration; }

  play(): void { if (this.atEnd) this.time = 0; this.playing = true; }
  pause(): void { this.playing = false; }
  toggle(): void { if (this.playing) this.pause(); else this.play(); }
  seek(ms: number): void { this.time = Math.min(this.duration, Math.max(0, Number.isFinite(ms) ? ms : 0)); }
  seekProgress(p: number): void { this.seek(clamp01(p) * this.duration); }
  setSpeed(s: number): void { this.speed = s > 0 && Number.isFinite(s) ? s : 1; }

  /** advance by a real-time delta; returns true when the time changed. Pauses itself at the end. */
  update(dtMs: number): boolean {
    if (!this.playing || !(dtMs > 0)) return false;
    const before = this.time;
    this.time = Math.min(this.duration, this.time + dtMs * this.speed);
    if (this.time >= this.duration) this.playing = false;
    return this.time !== before;
  }
}

/** One animated number. `jump()` finishes instantly (reduced motion). */
export class Tween {
  private from: number;
  private target: number;
  private elapsed = 0;
  private dur = 0;
  private ease: Easing = EASE.outCubic;

  constructor(public value: number) { this.from = value; this.target = value; }

  get to(): number { return this.target; }
  get active(): boolean { return this.elapsed < this.dur; }

  go(target: number, durMs: number, ease: Easing = EASE.outCubic): void {
    this.from = this.value; this.target = target; this.elapsed = 0; this.dur = Math.max(0, durMs); this.ease = ease;
    if (this.dur === 0) { this.value = target; }
  }
  jump(target: number = this.target): void { this.from = this.value = this.target = target; this.elapsed = this.dur = 0; }

  /** returns true while still animating (after this update) */
  update(dtMs: number): boolean {
    if (!this.active) return false;
    this.elapsed = Math.min(this.dur, this.elapsed + Math.max(0, dtMs));
    const k = this.dur > 0 ? this.elapsed / this.dur : 1;
    this.value = this.elapsed >= this.dur ? this.target : lerp(this.from, this.target, this.ease(k));
    return this.active;
  }
}
