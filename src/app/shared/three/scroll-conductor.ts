/**
 * Native-scroll conductor (TS port of the build-threejs-scroll-worlds reference, MIT, Meng To).
 * Maps window scroll to a fractional chapter value: `exact` (reproducible story state) and `smooth`
 * (exponentially damped render state). Native scroll stays the single source of truth.
 */
export interface ConductorState {
  exact: number;
  smooth: number;
  /** chapter index from exact progress (use for DOM / a11y) */
  index: number;
  direction: -1 | 0 | 1;
}

export interface ConductorOptions {
  sections: readonly HTMLElement[];
  damping?: number;
  reducedMotion?: () => boolean;
  onUpdate: (s: ConductorState) => void;
  onChapterChange?: (index: number) => void;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const damp = (cur: number, target: number, lambda: number, dt: number): number => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

/** pure: anchors are page-Y values where each chapter is centred in the viewport */
export const progressAt = (y: number, anchors: readonly number[]): number => {
  if (!anchors.length) return 0;
  if (y <= anchors[0]) return 0;
  for (let i = 0; i < anchors.length - 1; i++) {
    if (y <= anchors[i + 1]) return i + clamp((y - anchors[i]) / Math.max(1, anchors[i + 1] - anchors[i]), 0, 1);
  }
  return anchors.length - 1;
};

export class ScrollConductor {
  private anchors: number[] = [];
  private exact = 0;
  private smooth = 0;
  private dir: -1 | 0 | 1 = 0;
  private prevY = 0;
  private active = -1;
  private raf = 0;
  private last = 0;
  private running = false;
  private dirty = true;
  private width = 0;
  private ro: ResizeObserver | null = null;
  private readonly lambda: number;
  private readonly reduced: () => boolean;

  constructor(private readonly opts: ConductorOptions) {
    this.lambda = opts.damping ?? 5.2;
    this.reduced = opts.reducedMotion ?? (() => false);
  }

  measure(): void {
    const vh = window.innerHeight;
    this.width = window.innerWidth;
    this.anchors = this.opts.sections.map((el) => {
      const r = el.getBoundingClientRect();
      return r.top + window.scrollY + r.height / 2 - vh / 2;
    });
    for (let i = 1; i < this.anchors.length; i++) this.anchors[i] = Math.max(this.anchors[i], this.anchors[i - 1] + 1);
    this.dirty = true;
  }

  private read = (): void => {
    const y = window.scrollY;
    const d = y - this.prevY;
    if (Math.abs(d) > 0.25) this.dir = d > 0 ? 1 : -1;
    this.prevY = y;
    this.exact = progressAt(y, this.anchors);
    this.dirty = true;
    if (!this.raf && this.running && !document.hidden) this.raf = requestAnimationFrame(this.tick);
  };

  private onResize = (): void => {
    const coarse = matchMedia('(pointer: coarse)').matches;
    if (coarse && window.innerWidth === this.width) return; // ignore URL-bar height noise
    this.measure(); this.read();
  };

  private onVisibility = (): void => {
    if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0; this.last = 0; } else this.read();
  };

  private tick = (now: number): void => {
    this.raf = 0;
    if (!this.running) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 1 / 30) : 1 / 60;
    this.last = now;
    const before = this.smooth;
    // reduced motion: snap to the nearest composed chapter instead of travelling
    if (this.reduced()) this.smooth = Math.round(this.exact);
    else { this.smooth = damp(this.smooth, this.exact, this.lambda, dt); if (Math.abs(this.smooth - this.exact) < 1e-4) this.smooth = this.exact; }
    const index = clamp(Math.round(this.exact), 0, this.anchors.length - 1);
    if (index !== this.active) { this.active = index; this.opts.onChapterChange?.(index); }
    if (this.dirty || this.smooth !== before) {
      this.dirty = false;
      this.opts.onUpdate({ exact: this.exact, smooth: this.smooth, index, direction: this.dir });
    }
    if (this.smooth !== this.exact) this.raf = requestAnimationFrame(this.tick); else this.last = 0;
  };

  /** re-measure and re-emit the current state now (e.g. when a late subscriber like the 3D engine appears) */
  refresh(): void { this.measure(); this.read(); }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.measure();
    this.prevY = window.scrollY;
    this.exact = this.smooth = progressAt(this.prevY, this.anchors);
    window.addEventListener('scroll', this.read, { passive: true });
    window.addEventListener('resize', this.onResize, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => { this.measure(); this.read(); });
      this.ro.observe(document.body);
    }
    this.read();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf); this.raf = 0;
    window.removeEventListener('scroll', this.read);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.ro?.disconnect(); this.ro = null;
  }
}
