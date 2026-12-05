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

/** longest the page stays locked while the world loads; after that the poster stays and the page is free */
const GATE_MAX_MS = 12000;

/**
 * Holds the page still while the 3D world is being built, so the first scroll already moves the door:
 * a full-screen layer (blocks taps) with a small loader, and wheel / touch / keyboard scrolling swallowed.
 * Created on the client only (the prerendered page never ships locked).
 */
class WorldGate {
  private readonly el: HTMLDivElement;
  private readonly keys = new Set([' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End']);
  private readonly stop = (e: Event): void => {
    if (e instanceof KeyboardEvent && !this.keys.has(e.key)) return;
    e.preventDefault(); e.stopPropagation();
  };
  private open = true;
  constructor(label: string) {
    this.el = document.createElement('div');
    this.el.className = 'world-gate';
    this.el.setAttribute('role', 'status');
    this.el.innerHTML = '<div class="wg-pill"><span class="wg-spin"></span><span class="wg-txt"></span><i class="wg-bar"></i></div>';
    this.el.querySelector('.wg-txt')!.textContent = label;
    document.body.appendChild(this.el);
    document.documentElement.classList.add('world-loading');
    window.scrollTo(0, 0);
    for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.addEventListener(t, this.stop, { capture: true, passive: false });
  }
  release(): void {
    if (!this.open) return;
    this.open = false;
    document.documentElement.classList.remove('world-loading');
    for (const t of ['wheel', 'touchmove', 'keydown'] as const) window.removeEventListener(t, this.stop, { capture: true });
    this.el.classList.add('wg-out');
    setTimeout(() => this.el.remove(), 500);
  }
}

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
    // the world loads at once and the page is held still until it is live (owner's choice: the first scroll
    // must already drive the 3D story, on every device). Safety: released after GATE_MAX_MS whatever happens.
    this.gate = new WorldGate(this.i18n.t('three.loading'));
    const safety = setTimeout(() => this.gate?.release(), GATE_MAX_MS);
    try {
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
      // free the page once the first frames are on screen (the canvas fades in over the poster)
      requestAnimationFrame(() => requestAnimationFrame(() => this.gate?.release()));
    } catch (e) {
      console.warn('[home-world] 3D unavailable, showing the poster', e);
      this.fallback.set(true);
      this.gate?.release();
    } finally {
      clearTimeout(safety);
      if (this.tornDown) this.gate?.release();
    }
  }

  private gate: WorldGate | null = null;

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
    this.gate?.release();
    this.conductor?.stop(); this.io?.disconnect(); this.ro?.disconnect();
    this.engine?.dispose(); this.engine = null;
  }
}
