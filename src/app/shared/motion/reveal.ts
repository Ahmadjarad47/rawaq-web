import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { Motion } from './motion.service';
import { REVEAL_SETTLE_MS, REVEAL_STEP_MS, staggerDelay } from './motion.math';

export type RevealVariant = 'up' | 'fade' | 'scale' | 'slide' | 'wipe';

/** hide the element (CSS `.rv[data-rv]`), ready to be revealed */
function arm(el: HTMLElement, variant: RevealVariant): void {
  el.dataset['rv'] = variant;
  el.classList.add('rv');
}
/** play the reveal; after it settles the helper classes are removed so the element's own transitions take over */
function show(el: HTMLElement, delayMs: number): void {
  el.style.setProperty('--rv-delay', delayMs + 'ms');
  el.classList.add('rv-in');
  setTimeout(() => {
    el.classList.remove('rv', 'rv-in');
    delete el.dataset['rv'];
    el.style.removeProperty('--rv-delay');
  }, delayMs + REVEAL_SETTLE_MS);
}
const enters = (e: IntersectionObserverEntry) => e.isIntersecting || e.boundingClientRect.top < 0;
const IO_OPTS: IntersectionObserverInit = { threshold: 0, rootMargin: '0px 0px -8% 0px' };

/**
 * Reveals the host once when it scrolls into view. Variants: up | fade | scale | slide | wipe.
 * No-op (content simply visible) when reduced motion is on or IntersectionObserver is missing.
 */
@Directive({ selector: '[appReveal]' })
export class Reveal {
  readonly variant = input<RevealVariant | ''>('', { alias: 'appReveal' });
  readonly delay = input(0, { alias: 'revealDelay' });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const motion = inject(Motion);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (motion.reduced() || typeof IntersectionObserver === 'undefined') return;
      arm(el, this.variant() || 'up');
      const io = new IntersectionObserver((entries) => {
        if (entries.some(enters)) { io.disconnect(); show(el, motion.reduced() ? 0 : this.delay()); }
      }, IO_OPTS);
      io.observe(el);
      destroyRef.onDestroy(() => io.disconnect());
    });
  }
}

/**
 * Reveals the host's children one by one (auto-stagger by index within the batch that enters together, capped at 8 steps).
 * `groupDynamic` (default true) also picks up children added later (filtered lists).
 */
@Directive({ selector: '[appRevealGroup]' })
export class RevealGroup {
  readonly variant = input<RevealVariant | ''>('', { alias: 'appRevealGroup' });
  readonly step = input(REVEAL_STEP_MS, { alias: 'groupStep' });
  readonly dynamic = input(true, { alias: 'groupDynamic' });

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const motion = inject(Motion);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (motion.reduced() || typeof IntersectionObserver === 'undefined') return;
      const variant = this.variant() || 'up';
      const seen = new WeakSet<Element>();
      const io = new IntersectionObserver((entries) => {
        const hits = entries.filter(enters).sort((a, b) => (a.target.compareDocumentPosition(b.target) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
        hits.forEach((e, i) => {
          io.unobserve(e.target);
          show(e.target as HTMLElement, motion.reduced() || e.boundingClientRect.top < 0 ? 0 : staggerDelay(i, this.step()));
        });
      }, IO_OPTS);
      const adopt = (n: Node) => {
        if (!(n instanceof HTMLElement) || seen.has(n)) return;
        seen.add(n); arm(n, variant); io.observe(n);
      };
      Array.from(host.children).forEach(adopt);
      let mo: MutationObserver | undefined;
      if (this.dynamic()) {
        mo = new MutationObserver((muts) => muts.forEach((m) => m.addedNodes.forEach(adopt)));
        mo.observe(host, { childList: true });
      }
      destroyRef.onDestroy(() => { io.disconnect(); mo?.disconnect(); });
    });
  }
}
