import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject, signal, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import type { DoorFamily } from '../../../domain/catalog/product';
import { Motion } from '../../../shared/motion';
import { TPipe } from '../../../shared/pipes/t.pipe';
import type { DoorStoryEngine, ScreenBox } from '../../../shared/three/door-story-engine';
import { ScrollConductor } from '../../../shared/three/scroll-conductor';
import { THREE_MESSAGES } from '../../../shared/three/three.i18n';
import { Media } from '../ui/media';

const webgl = (): boolean => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

/** resolves once the window has loaded and the main thread is idle (setTimeout fallback for Safari) */
const afterLoadAndIdle = (): Promise<void> => new Promise((resolve) => {
  const idle = (): void => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 1500 });
    else setTimeout(resolve, 200);
  };
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
});

/** resolves on the visitor's first scroll / touch / key (or at once if the page is already scrolled) */
const firstInteraction = (): Promise<void> => new Promise((resolve) => {
  if (window.scrollY > 0) { resolve(); return; }
  const evs = ['scroll', 'wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const go = (): void => { evs.forEach((e) => window.removeEventListener(e, go)); resolve(); };
  evs.forEach((e) => window.addEventListener(e, go, { passive: true, once: true }));
});

/** weak / touch device (copy of scene-kit's detectLowEnd: importing scene-kit would pull three.js into this chunk) */
const constrained = (): boolean => {
  const n = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4 || coarse;
};

const loadEngine = () => import('../../../shared/three/door-story-engine');

/**
 * The fixed 3D stage behind the whole home page. Every element marked `data-beat` in the page (in document order)
 * is one beat of the engine's ledger; native scroll drives the world through the ScrollConductor.
 * One WebGL context for the page; the DOM keeps all the meaning (works without WebGL).
 */
@Component({
  selector: 'app-home-world',
  imports: [TPipe, Media],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home-world.html',
  styleUrl: './home-world.scss',
  host: { '[class.live]': 'live()', '[class.fallback]': 'fallback()', '[class.away]': 'away()', 'aria-hidden': 'true' },
})
export class HomeWorld {
  private readonly i18n = inject(I18n);
  private readonly motion = inject(Motion);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly dims = viewChild<ElementRef<HTMLElement>>('dims');

  /** index of the beat that owns the screen (exact scroll state, for DOM highlights) */
  readonly active = signal(0);
  readonly family = signal<DoorFamily>('modern');
  protected readonly live = signal(false);
  protected readonly fallback = signal(false);
  /** the footer has taken over: fade the stage and stop rendering */
  protected readonly away = signal(false);
  protected readonly progress = signal(0);

  private engine: DoorStoryEngine | null = null;
  private conductor: ScrollConductor | null = null;
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;

  constructor() {
    this.i18n.add(THREE_MESSAGES);
    afterNextRender(() => void this.init());
    effect(() => {
      const l = { unit: this.i18n.t('three.unit.cm'), opening: this.i18n.t('three.dim.opening'), swing: this.i18n.t('three.dim.swing'), person: this.i18n.t('three.dim.person') };
      this.engine?.setDimLabels(l);
      this.live();
    });
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  /** hover / focus preview from the page (families, moods); null restores the scroll-driven look */
  preview(family: DoorFamily | null, color?: string): void { this.engine?.setPreview(family ? { family, color } : null); }

  private async init(): Promise<void> {
    const page = this.host.nativeElement.parentElement!;
    const beats = Array.from(page.querySelectorAll<HTMLElement>('[data-beat]'));
    this.conductor = new ScrollConductor({
      sections: beats,
      reducedMotion: () => this.motion.reduced(),
      onUpdate: (s) => { this.engine?.setProgress(s.smooth); this.progress.set(s.exact / Math.max(1, beats.length - 1)); },
      onChapterChange: (i) => this.active.set(i),
    });
    this.conductor.start();

    // pause under the footer
    const foot = document.querySelector('.site-foot');
    if (foot) {
      this.io = new IntersectionObserver(([e]) => { const off = e.isIntersecting && e.intersectionRatio > 0.35; this.away.set(off); this.engine?.setVisible(!off); }, { threshold: [0, 0.35, 0.6] });
      this.io.observe(foot);
    }

    const canvas = this.canvas()?.nativeElement;
    if (!canvas || !webgl()) { this.fallback.set(true); return; }
    try {
      // first paint (poster) comes first.
      // Desktop: the world starts once the page has loaded and the main thread is idle, or on the first scroll.
      // Phones / weak devices: building the world (renderer, shaders, textures) costs seconds of main thread, so
      // it waits for the first touch / scroll — but the code is downloaded on idle, so the start is instant
      // (waiting to DOWNLOAD on the first touch made the door look frozen while three.js was still loading).
      const interaction = firstInteraction();
      if (constrained()) {
        void afterLoadAndIdle().then(() => { if (!this.tornDown) loadEngine().catch(() => undefined); });
        await interaction;
      } else {
        await Promise.race([afterLoadAndIdle(), interaction]);
      }
      if (this.tornDown) return;
      const mod = await loadEngine();
      if (this.tornDown) return;
      if (beats.length !== mod.BEATS.length) console.warn(`[home-world] ${beats.length} beats in the page, ${mod.BEATS.length} in the ledger`);
      this.engine = new mod.DoorStoryEngine(canvas, () => this.motion.reduced(), {
        onFamily: (f) => this.family.set(f),
        onBounds: (b) => this.placeDims(b),
        onContextLost: () => { this.fallback.set(true); this.live.set(false); },
      });
      const stage = canvas.parentElement!;
      this.ro = new ResizeObserver(() => this.engine?.resize(stage.clientWidth, stage.clientHeight));
      this.ro.observe(stage);
      this.engine.resize(stage.clientWidth, stage.clientHeight);
      // jump straight to where the visitor already is (they may have scrolled while the world was loading)
      this.conductor.refresh();
      this.live.set(true);
    } catch (e) {
      console.warn('[home-world] 3D unavailable, showing the poster', e);
      this.fallback.set(true);
    }
  }

  /** hero dimension lines follow the real door on screen (CSS vars, no change detection per frame) */
  private placeDims(b: ScreenBox | null): void {
    const el = this.dims()?.nativeElement;
    if (!el) return;
    if (!b) { el.style.opacity = '0'; return; }
    el.style.opacity = String(b.fade);
    el.style.setProperty('--dx', b.x + 'px'); el.style.setProperty('--dy', b.y + 'px');
    el.style.setProperty('--dw', b.w + 'px'); el.style.setProperty('--dh', b.h + 'px');
  }

  private tornDown = false;
  private teardown(): void {
    this.tornDown = true;
    this.conductor?.stop(); this.io?.disconnect(); this.ro?.disconnect();
    this.engine?.dispose(); this.engine = null;
  }
}
