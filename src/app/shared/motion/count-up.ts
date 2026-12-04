import { DOCUMENT } from '@angular/common';
import { DestroyRef, Directive, ElementRef, effect, inject, input, untracked } from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { Motion } from './motion.service';
import { countAt } from './motion.math';

export type CountFormat = 'int' | 'money' | 'dec1';

/**
 * Number tween. First value counts up from 0 when the element enters the viewport (`countOnView`, default true);
 * later changes tween from the shown value in ~400ms. Reduced motion jumps straight to the final value.
 * The host must be empty: the directive renders a width-reserving ghost (no layout shift), the animated text
 * (aria-hidden) and a screen-reader span that always holds the FINAL value.
 */
@Directive({ selector: '[appCountUp]', host: { class: 'cu' } })
export class CountUp {
  private readonly i18n = inject(I18n);
  private readonly motion = inject(Motion);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly value = input.required<number>({ alias: 'appCountUp' });
  readonly format = input<CountFormat>('int', { alias: 'countFormat' });
  /** custom text for a number, e.g. "5 working days" */
  readonly countWith = input<((n: number) => string) | undefined>(undefined);
  readonly onView = input(true, { alias: 'countOnView' });
  readonly duration = input(1100, { alias: 'countDuration' });
  readonly changeDuration = input(400, { alias: 'countChangeDuration' });

  private readonly doc = inject(DOCUMENT);
  private readonly ghost = this.doc.createElement('span');
  private readonly vis = this.doc.createElement('span');
  private readonly sr = this.doc.createElement('span');
  private shown = 0;
  private raf = 0;
  private initialised = false;
  private waitingForView = false;
  private pending = 0;
  private io?: IntersectionObserver;

  constructor() {
    this.ghost.className = 'cu-ghost'; this.vis.className = 'cu-vis'; this.sr.className = 'sr-only';
    this.ghost.setAttribute('aria-hidden', 'true'); this.vis.setAttribute('aria-hidden', 'true');
    while (this.host.firstChild) this.host.removeChild(this.host.firstChild); // (no replaceChildren: the server DOM lacks it)
    for (const n of [this.ghost, this.vis, this.sr]) this.host.appendChild(n);
    effect(() => {
      const target = this.value();
      this.i18n.lang(); this.format(); this.countWith();
      untracked(() => this.update(target));
    });
    inject(DestroyRef).onDestroy(() => { this.cancelRaf(); this.io?.disconnect(); });
  }

  private cancelRaf(): void { if (this.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.raf); this.raf = 0; }

  private label(n: number): string {
    const fmt = this.format();
    const v = fmt === 'int' ? Math.round(n) : n;
    const custom = this.countWith();
    if (custom) return custom(v);
    return fmt === 'money' ? this.i18n.money(v) : fmt === 'dec1' ? this.i18n.number(v, 1) : this.i18n.number(v);
  }
  private set(n: number): void { this.shown = n; this.vis.textContent = this.label(n); }

  private update(target: number): void {
    const final = this.label(target);
    this.ghost.textContent = final; this.sr.textContent = final;
    this.host.setAttribute('aria-label', final);
    this.cancelRaf();

    if (!this.initialised) {
      this.initialised = true;
      if (this.motion.reduced() || !this.onView() || typeof IntersectionObserver === 'undefined') { this.set(target); return; }
      this.waitingForView = true; this.pending = target; this.set(0);
      this.io = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting || e.boundingClientRect.top < 0)) return;
        this.io?.disconnect(); this.waitingForView = false;
        this.tween(0, this.pending, this.duration());
      }, { threshold: 0, rootMargin: '0px 0px -8% 0px' });
      this.io.observe(this.host);
      return;
    }
    if (this.waitingForView) { this.pending = target; return; }
    if (this.motion.reduced()) { this.set(target); return; }
    this.tween(this.shown, target, this.changeDuration());
  }

  private tween(from: number, to: number, ms: number): void {
    if (from === to || this.motion.reduced()) { this.set(to); return; }
    const t0 = performance.now();
    const tick = (now: number) => {
      const v = countAt(from, to, now - t0, ms);
      this.set(now - t0 >= ms ? to : v);
      if (now - t0 < ms) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
}
