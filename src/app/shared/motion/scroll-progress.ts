import { DestroyRef, Directive, ElementRef, afterNextRender, inject } from '@angular/core';
import { Motion } from './motion.service';
import { scrollRatio } from './motion.math';

/**
 * Fallback for browsers without `animation-timeline: scroll()`: publishes the page scroll as `--sp` (0..1) and a
 * `data-scrolled` attribute on the host. Where native scroll-driven animations exist the CSS does the work and this
 * directive attaches nothing.
 */
@Directive({ selector: '[appScrollProgress]' })
export class ScrollProgress {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const motion = inject(Motion);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (motion.supportsScrollTimeline) return;
      let raf = 0;
      const update = () => {
        raf = 0;
        const d = document.documentElement;
        el.style.setProperty('--sp', String(scrollRatio(d.scrollTop, d.scrollHeight, d.clientHeight)));
        el.toggleAttribute('data-scrolled', d.scrollTop > 24);
      };
      const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll, { passive: true });
      update();
      destroyRef.onDestroy(() => { cancelAnimationFrame(raf); removeEventListener('scroll', onScroll); removeEventListener('resize', onScroll); });
    });
  }
}
