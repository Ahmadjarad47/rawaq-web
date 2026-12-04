import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input, numberAttribute } from '@angular/core';
import { Motion } from './motion.service';
import { tiltAngles } from './motion.math';

/**
 * Subtle pointer-driven 3D tilt with a soft glare. Only attaches for a real mouse/trackpad
 * (`hover:hover and pointer:fine`) and when reduced motion is off — touch devices never see it.
 */
@Directive({ selector: '[appTilt]' })
export class Tilt {
  /** max angle in degrees */
  readonly max = input(5, { alias: 'appTilt', transform: (v: unknown) => (v === '' || v == null ? 5 : numberAttribute(v, 5)) });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const motion = inject(Motion);
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (!motion.finePointer() || motion.reduced()) return;
      el.classList.add('tilt');
      let raf = 0, off = 0;
      const move = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse' || motion.reduced()) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          const { rx, ry } = tiltAngles(px, py, this.max());
          el.style.setProperty('--tilt-x', rx + 'deg'); el.style.setProperty('--tilt-y', ry + 'deg');
          el.style.setProperty('--gx', (px * 100).toFixed(1) + '%'); el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
          el.style.setProperty('--glare', '1');
          clearTimeout(off); el.classList.add('tilt-on');
        });
      };
      const leave = () => {
        cancelAnimationFrame(raf);
        el.style.setProperty('--tilt-x', '0deg'); el.style.setProperty('--tilt-y', '0deg'); el.style.setProperty('--glare', '0');
        off = window.setTimeout(() => el.classList.remove('tilt-on'), 450); // drop will-change after the settle
      };
      el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
      destroyRef.onDestroy(() => { cancelAnimationFrame(raf); clearTimeout(off); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); });
    });
  }
}
