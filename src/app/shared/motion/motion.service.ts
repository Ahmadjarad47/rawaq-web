import { Injectable, signal } from '@angular/core';

/** Motion preferences and feature detection, shared by all motion directives. */
@Injectable({ providedIn: 'root' })
export class Motion {
  /** `prefers-reduced-motion: reduce` — kept live, directives re-check it on every use. */
  readonly reduced = signal(false);
  readonly supportsScrollTimeline = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('animation-timeline: scroll()');
  readonly supportsViewTransition = typeof document !== 'undefined' && typeof (document as { startViewTransition?: unknown }).startViewTransition === 'function';

  constructor() {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    this.reduced.set(mq.matches);
    mq.addEventListener?.('change', (e) => this.reduced.set(e.matches));
  }

  /** hover-capable mouse/trackpad (never true on touch) */
  finePointer(): boolean { return typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches; }
}
