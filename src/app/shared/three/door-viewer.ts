import {
  ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, booleanAttribute, computed, effect, inject, input, model, output, signal, untracked, viewChild,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n.service';
import { DoorArt } from '../../features/site/ui/door-art';
import { Motion } from '../motion';
import { TPipe } from '../pipes/t.pipe';
import type { DoorEngine, InstallState, ViewPreset, ViewerMode } from './door-engine';
import { DoorSpec } from './door-spec';
import { INSTALL_STEPS, SPEEDS, totalDuration } from './install-sim';
import { THREE_MESSAGES } from './three.i18n';

/** how long the skeleton waits for the first uploaded model before the generated door shows (a model that lands later still swaps in) */
export const FIRST_MODEL_WAIT_MS = 10_000;

/** resolves when `p` settles (either way) or after `ms`, whichever comes first */
const settleWithin = (p: Promise<unknown>, ms: number): Promise<void> => new Promise((resolve) => {
  const timer = setTimeout(resolve, ms);
  const done = (): void => { clearTimeout(timer); resolve(); };
  p.then(done, done);
});

const hasWebgl = (): boolean => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
};

/**
 * Photoreal 3D door viewer + installation simulator. `three` lives in a lazy chunk (loaded with a dynamic
 * import on first render); when WebGL is missing or the context is lost the cheap SVG `<app-door-art>` is shown.
 * Only ONE instance should be mounted per view (one WebGL context).
 */
@Component({
  selector: 'app-door-viewer',
  imports: [DoorArt, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-viewer.html',
  styleUrl: './door-viewer.scss',
  host: {
    '[style.block-size]': 'heightCss()',
    '[class.fs]': 'fullscreen()',
    '[class.pseudo-fs]': 'pseudoFs()',
    '(document:keydown.escape)': 'pseudoFs() && toggleFullscreen()',
    '[class.is-install]': 'mode() === "install"',
    role: 'group',
    '[attr.aria-label]': 'ariaLabel()',
    '(document:fullscreenchange)': 'onFullscreenChange()',
    '(document:visibilitychange)': 'syncActive()',
  },
})
export class DoorViewer {
  /** the door to show (see `door-spec.ts`: specFromProduct / specFromQuoteLine / specFromOrderItem) */
  readonly spec = input.required<DoorSpec>();
  /** 'orbit' = free 3D view, 'install' = installation simulation (two-way bindable) */
  readonly mode = model<ViewerMode>('orbit');
  /** px number or any CSS length */
  readonly height = input<number | string>(420);
  readonly autoRotate = input(true, { transform: booleanAttribute });
  readonly showControls = input(true, { transform: booleanAttribute });
  /** build a wall around the door in the 3D view (the install simulation always has its room) */
  readonly wall = input(false, { transform: booleanAttribute });
  /** show the "watch how it's installed" button in the toolbar */
  readonly installButton = input(true, { transform: booleanAttribute });
  /** show the open/close button */
  readonly openButton = input(true, { transform: booleanAttribute });
  readonly label = input('');
  /** start with the size annotations on, and show the measuring tools in the toolbar */
  readonly dimensions = input(false, { transform: booleanAttribute });
  /**
   * the product's uploaded GLB (same origin or a local `blob:`); null = the generated door. A model that fails to load leaves the generated door; one still loading after
   * FIRST_MODEL_WAIT_MS lets the generated door show meanwhile and swaps in when it lands.
   */
  readonly modelUrl = input<string | null>(null);
  /** the model material recoloured with `spec.colorId`; null = the model keeps its own colours */
  readonly tintMaterial = input<string | null>(null);

  readonly ready = output<void>();
  readonly fellBack = output<void>();

  protected readonly i18n = inject(I18n);
  private readonly motion = inject(Motion);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly wrap = viewChild<ElementRef<HTMLElement>>('wrap');

  protected readonly status = signal<'loading' | 'ready' | 'fallback'>('loading');
  protected readonly opened = signal(false);
  protected readonly hint = signal(true);
  protected readonly fullscreen = signal(false);
  protected readonly pseudoFs = signal(false);
  protected readonly dimsOn = signal(false);
  protected readonly personOn = signal(false);
  /** the uploaded model is on screen: it is one static piece, so there is no open/close */
  protected readonly modelShown = signal(false);
  protected readonly view = signal<ViewPreset>('angle');
  protected readonly views: ViewPreset[] = ['front', 'angle', 'side'];
  protected readonly inst = signal<InstallState>({ time: 0, total: totalDuration(), playing: false, step: 0, speed: 1 });

  protected readonly steps = INSTALL_STEPS;
  protected readonly speeds = SPEEDS;
  protected readonly reduced = this.motion.reduced;
  protected readonly ariaLabel = computed(() => this.label() || this.i18n.t('three.label'));
  protected readonly dimLabels = computed(() => ({ unit: this.i18n.t('three.unit.cm'), opening: this.i18n.t('three.dim.opening'), swing: this.i18n.t('three.dim.swing'), person: this.i18n.t('three.dim.person') }));
  protected readonly heightCss = computed(() => { const h = this.height(); return typeof h === 'number' ? h + 'px' : h; });
  protected readonly step = computed(() => this.steps[this.inst().step]);
  protected readonly scrub = computed(() => Math.round((this.inst().time / this.inst().total) * 1000));
  protected readonly atEnd = computed(() => this.inst().time >= this.inst().total);
  /** step boundaries as % of the bar */
  protected readonly marks = computed(() => {
    const total = this.inst().total; let acc = 0;
    return this.steps.map((s) => { const left = (acc / total) * 100; acc += s.durationMs; return left; });
  });

  private engine: DoorEngine | null = null;
  private destroyed = false;
  private io: IntersectionObserver | null = null;
  private ro: ResizeObserver | null = null;
  private mo: MutationObserver | null = null;
  private inView = true;

  constructor() {
    this.i18n.add(THREE_MESSAGES);

    afterNextRender(() => void this.init());

    effect(() => { const s = this.spec(); untracked(() => this.engine?.setSpec(s)); });
    effect(() => { const m = this.mode(); untracked(() => { this.engine?.setMode(m); if (m === 'orbit') this.opened.set(false); }); });
    effect(() => { const w = this.wall(); untracked(() => this.engine?.setWall(w)); });
    effect(() => { const a = this.autoRotate(); untracked(() => this.engine?.setAutoRotate(a)); });
    effect(() => { const u = this.i18n.t('three.unit.cm'); untracked(() => this.engine?.setUnit(u)); });
    effect(() => { const l = this.dimLabels(); untracked(() => this.engine?.setLabels(l)); });
    effect(() => { const d = this.dimensions(); untracked(() => { this.dimsOn.set(d); this.engine?.setDimensions(d); }); });
    effect(() => { const url = this.modelUrl(), tint = this.tintMaterial(); untracked(() => void this.showModel(url, tint)); });

    this.destroyRef.onDestroy(() => this.cleanup());
  }

  private fallback(): void {
    if (this.status() === 'fallback') return;
    this.status.set('fallback');
    this.cleanup(false);
    this.fellBack.emit();
  }

  private async init(): Promise<void> {
    const canvas = this.canvas()?.nativeElement, wrap = this.wrap()?.nativeElement;
    if (!canvas || !wrap || this.destroyed) return;
    if (!hasWebgl()) { this.fallback(); return; }
    try {
      // the whole three bundle (engine, factory, scene kit, install scene) is lazy: wait until the viewer is
      // near the viewport and the page is idle so it never competes with first paint
      await this.whenNearViewport(wrap);
      if (this.destroyed) return;
      this.engine = await this.createEngine(canvas);
      if (!this.engine) return;
      if (this.mode() === 'install') this.engine.setMode('install');
      this.engine.setDimensions(this.dimsOn()); this.engine.setPerson(this.personOn());
    } catch (e) {
      console.warn('[door-viewer] 3D unavailable, using the SVG fallback', e);
      this.fallback();
      return;
    }
    this.ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r) this.engine?.resize(r.width, r.height);
    });
    this.ro.observe(wrap);
    this.engine.resize(wrap.clientWidth, wrap.clientHeight);

    this.io = new IntersectionObserver((e) => { this.inView = e[e.length - 1]?.isIntersecting ?? true; this.syncActive(); }, { threshold: 0.01 });
    this.io.observe(this.host.nativeElement);
    this.mo = new MutationObserver(() => this.engine?.applyTheme());
    this.mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    // the skeleton stays up while the first model loads, so the generated door never flashes before it; after FIRST_MODEL_WAIT_MS (a slow
    // network, a huge file) the generated door shows instead, and the model still swaps in when it lands (showModel goes on)
    await settleWithin(this.showModel(this.modelUrl(), this.tintMaterial()), FIRST_MODEL_WAIT_MS);
    if (this.destroyed || !this.engine) return;
    this.status.set('ready');
    this.ready.emit();
  }

  /** the engine on the canvas: `three` and the engine come in a lazy chunk; null when the viewer was destroyed meanwhile */
  protected async createEngine(canvas: HTMLCanvasElement): Promise<DoorEngine | null> {
    const { DoorEngine } = await import('./door-engine');
    if (this.destroyed) return null;
    return new DoorEngine(canvas, this.spec(), {
      reducedMotion: () => this.motion.reduced(),
      wall: this.wall(),
      autoRotate: this.autoRotate(),
      unit: this.i18n.t('three.unit.cm'),
      labels: this.dimLabels(),
    }, {
      onInstall: (s) => this.inst.set(s),
      onInteract: () => this.hint.set(false),
      onContextLost: () => this.fallback(),
      onOpen: (o) => this.opened.set(o),
    });
  }

  /** puts the uploaded model on screen; on any failure the engine keeps the generated door (and logs why) */
  private async showModel(url: string | null, tint: string | null): Promise<void> {
    const engine = this.engine;
    if (!engine) return;
    await engine.setModel(url, tint);
    if (this.engine === engine) this.modelShown.set(engine.hasModel);
  }

  private waitIo: IntersectionObserver | null = null;
  /** resolves when the element is within 200px of the viewport, then yields to an idle moment */
  private whenNearViewport(el: HTMLElement): Promise<void> {
    const idle = (): Promise<void> => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 1200 }) : setTimeout(r, 100)));
    if (typeof IntersectionObserver === 'undefined') return idle();
    return new Promise<void>((resolve) => {
      this.waitIo = new IntersectionObserver((e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        this.waitIo?.disconnect(); this.waitIo = null;
        void idle().then(resolve);
      }, { rootMargin: '200px' });
      this.waitIo.observe(el);
    });
  }

  protected syncActive(): void { this.engine?.setActive(this.inView && document.visibilityState === 'visible'); }

  private cleanup(markDestroyed = true): void {
    if (markDestroyed) this.destroyed = true;
    this.waitIo?.disconnect(); this.waitIo = null;
    this.io?.disconnect(); this.ro?.disconnect(); this.mo?.disconnect();
    this.io = this.ro = this.mo = null;
    this.engine?.dispose();
    this.engine = null;
  }

  // ------------------------------------------------------------------- actions (template)
  protected toggleOpen(): void { if (!this.modelShown()) this.engine?.toggleOpen(); }
  protected toggleDims(): void { this.dimsOn.update((d) => !d); this.engine?.setDimensions(this.dimsOn()); }
  protected togglePerson(): void { this.personOn.update((p) => !p); this.engine?.setPerson(this.personOn()); }
  protected setView(v: ViewPreset): void { this.view.set(v); this.hint.set(false); this.engine?.setView(v); }
  protected reset(): void { this.hint.set(true); this.engine?.resetView(); }
  /** real fullscreen when the browser allows it, otherwise fill the window with CSS (iframes, embedded panes) */
  protected async toggleFullscreen(): Promise<void> {
    const el = this.host.nativeElement;
    if (this.pseudoFs()) { this.pseudoFs.set(false); this.fullscreen.set(false); if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined); return; }
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => undefined); return; }
    try {
      if (!document.fullscreenEnabled || !el.requestFullscreen) throw new Error('unsupported');
      // some embedded webviews never settle the promise or silently ignore it: give it a moment
      await Promise.race([el.requestFullscreen(), new Promise((r) => setTimeout(r, 450))]);
      if (document.fullscreenElement !== el) throw new Error('ignored');
    } catch {
      this.pseudoFs.set(true); this.fullscreen.set(true);
    }
  }
  protected onFullscreenChange(): void { if (!this.pseudoFs()) this.fullscreen.set(document.fullscreenElement === this.host.nativeElement); }
  protected startInstall(): void { this.mode.set('install'); }
  protected exitInstall(): void { this.mode.set('orbit'); }

  protected play(): void { this.engine?.installToggle(); }
  protected restart(): void { this.engine?.installRestart(); }
  protected goStep(i: number): void { this.engine?.installGoStep(Math.min(this.steps.length - 1, Math.max(0, i))); }
  protected nextStep(): void { this.goStep(this.inst().step + 1); }
  protected prevStep(): void {
    const s = this.inst();
    this.goStep(this.reduced() ? s.step - 1 : (s.time > this.stepStartMs(s.step) + 800 ? s.step : s.step - 1));
  }
  private stepStartMs(i: number): number { return this.steps.slice(0, i).reduce((a, s) => a + s.durationMs, 0); }
  protected onScrub(ev: Event): void { this.engine?.installSeekProgress(+(ev.target as HTMLInputElement).value / 1000); }
  protected setSpeed(s: number): void { this.engine?.installSetSpeed(s); }

  protected onKey(ev: KeyboardEvent): void {
    const e = this.engine;
    if (!e) return;
    const inst = this.mode() === 'install';
    let handled = true;
    switch (ev.key) {
      case 'ArrowLeft': if (inst) this.prevStep(); else e.nudge(-0.12, 0); break;
      case 'ArrowRight': if (inst) this.nextStep(); else e.nudge(0.12, 0); break;
      case 'ArrowUp': e.nudge(0, -0.08); break;
      case 'ArrowDown': e.nudge(0, 0.08); break;
      case '+': case '=': e.nudge(0, 0, 0.88); break;
      case '-': case '_': e.nudge(0, 0, 1.14); break;
      case 'Home': this.reset(); break;
      case ' ': case 'Enter': if (inst) this.play(); else this.toggleOpen(); break;
      case 'Escape': if (inst) this.exitInstall(); else handled = false; break;
      default: handled = false;
    }
    if (handled) ev.preventDefault();
  }
}
