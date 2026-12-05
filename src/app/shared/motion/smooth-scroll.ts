import { DestroyRef, Directive, NgZone, PLATFORM_ID, afterNextRender, effect, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';
import type Lenis from 'lenis';
import { Motion } from './motion.service';

/**
 * Smooth (eased) wheel scrolling for the page, via Lenis. Lenis drives the browser's own scroll, so window.scrollY,
 * position: sticky, scroll-driven CSS animations, the 3D ScrollConductor and anchor links keep working unchanged.
 * Off when the user prefers reduced motion or on touch / coarse-pointer devices (native momentum); the library is
 * loaded on demand, so it never weighs on the initial bundle of visitors who don't get it.
 * Nested scrollers (dialogs, tables, chips) scroll natively: add `data-lenis-prevent` to any other one.
 */
@Directive({ selector: '[appSmoothScroll]' })
export class SmoothScroll {
  constructor() {
    const motion = inject(Motion);
    const zone = inject(NgZone);
    const destroyRef = inject(DestroyRef);
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return; // server / prerender: nothing to smooth
    let lenis: Lenis | null = null;
    let raf = 0;
    let gen = 0; // bumped on every start/stop so a load that resolves late can tell it is stale

    const stop = () => { gen++; cancelAnimationFrame(raf); raf = 0; lenis?.destroy(); lenis = null; };
    const start = () => {
      if (lenis) return;
      const my = ++gen;
      void import('lenis').then(({ default: LenisCtor }) => {
        if (my !== gen || lenis) return; // stopped / destroyed / restarted while loading
        zone.runOutsideAngular(() => {
          lenis = new LenisCtor({
            lerp: 0.1,              // glide amount: lower = longer, softer glide
            wheelMultiplier: 1,
            anchors: true,          // in-page #links glide too
            autoToggle: true,       // pauses itself when <html> gets overflow: hidden (open dialog)
            stopInertiaOnNavigate: true,
            prevent: (node) => !!node.closest?.('.modal-body, .cdk-overlay-container, .tbl, .board-wrap, .chips, .side, .uswl, .log, textarea, select, [data-lenis-prevent]'),
          });
          const loop = (t: number) => { lenis?.raf(t); raf = requestAnimationFrame(loop); };
          raf = requestAnimationFrame(loop);
        });
      });
    };
    /** touch / coarse-pointer devices keep native scrolling: don't even download the library */
    const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

    let ready = false;
    const apply = () => (motion.reduced() || coarse() ? stop() : start());
    afterNextRender(() => { ready = true; apply(); });
    effect(() => { motion.reduced(); if (ready) apply(); });
    // route change: drop any glide in flight so the router's scroll restoration lands exactly, then resync
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) lenis?.stop();
      else if (e instanceof NavigationEnd) requestAnimationFrame(() => { lenis?.resize(); lenis?.start(); });
    });
    destroyRef.onDestroy(stop);
  }
}
