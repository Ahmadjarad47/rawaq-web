import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, model, signal, untracked, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DOOR_COLORS } from '../../../domain/catalog/product';
import { KwdPipe } from '../../../shared/pipes/kwd.pipe';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { DoorSpec } from '../../../shared/three/door-spec';
import type { RoomEngine, ScreenRect } from '../../../shared/three/room-engine';
import { THREE_MESSAGES } from '../../../shared/three/three.i18n';
import { Motion } from '../../../shared/motion';
import { DoorArt } from './door-art';

/** wall paints the customer can try behind the door (the first is the default) */
export const WALL_COLORS: readonly { id: string; hex: string }[] = [
  { id: 'linen', hex: '#e2d9ca' },
  { id: 'white', hex: '#f6f4f0' },
  { id: 'sage', hex: '#c8cdbd' },
  { id: 'sand', hex: '#d9c4a6' },
  { id: 'charcoal', hex: '#55534f' },
];

export interface WallLayout {
  /** scene size in cm: fixed for ordinary doors so a bigger door really looks bigger */
  sceneW: number; sceneH: number;
  /** visible floor depth in cm, below the wall line */
  floor: number;
  /** the drawing box (leaf + casing) in cm, same proportions as `<app-door-art>` */
  outerW: number; outerH: number;
  /** the leaf inside the casing, in cm (what the size lines measure) */
  leafW: number; leafH: number; inset: number;
}

/** centimetre layout of the scene; mirrors the viewBox maths of `DoorArt` so the size lines sit on the leaf */
export const wallLayout = (widthCm: number, heightCm: number): WallLayout => {
  const ratio = Math.min(0.75, Math.max(0.32, widthCm / heightCm));
  const vw = Math.round(213 * ratio + 14);
  const k = heightCm / 213;
  const outerW = vw * k, outerH = 220 * k, floor = 30;
  return {
    sceneW: Math.max(260, outerW + 120), sceneH: Math.max(355, floor + outerH + 75), floor,
    outerW, outerH, leafW: 213 * ratio * k, leafH: heightCm, inset: 7 * k,
  };
};

/** checked before the three chunk is downloaded (scene-kit would pull three into this bundle) */
const webglAvailable = (): boolean => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
};

/** #rrggbb scaled toward black (k < 1) */
const shade = (hex: string, k: number): string => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const c = (v: number): string => Math.round(v * k).toString(16).padStart(2, '0');
  return '#' + c((n >> 16) & 255) + c((n >> 8) & 255) + c(n & 255);
};

/**
 * The door as if it were already installed: a painted wall, skirting and floor, the door drawn at its real size,
 * size lines, an instant-price badge and wall paints to try. The picture is a three.js room (RoomEngine: plaster wall, parquet,
 * window light, the real door model) loaded lazily near the viewport; until it lands, and on devices without WebGL, the
 * HTML/CSS room with the SVG door art stands in.
 */
@Component({
  selector: 'app-door-wall',
  imports: [DoorArt, TPipe, KwdPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-wall.html',
  styleUrl: './door-wall.scss',
})
export class DoorWall {
  readonly spec = input.required<DoorSpec>();
  /** the instant price; null = no badge (nothing chosen yet) */
  readonly price = input<number | null>(null);
  /** the door colour's display name for the colour badge; empty = no badge */
  readonly colorName = input('');
  readonly label = input('');
  /** the chosen wall paint id (two-way bindable, so it survives a trip to the 3D view) */
  readonly wall = model(WALL_COLORS[0].id);

  protected readonly i18n = inject(I18n);
  protected readonly walls = WALL_COLORS;
  protected readonly wallHex = computed(() => WALL_COLORS.find((c) => c.id === this.wall())?.hex ?? WALL_COLORS[0].hex);
  protected readonly darkWall = computed(() => this.wall() === 'charcoal');

  protected readonly L = computed(() => wallLayout(this.spec().widthCm, this.spec().heightCm));
  protected readonly doorHex = computed(() => DOOR_COLORS.find((c) => c.id === this.spec().colorId)?.hex ?? '#c9c9c7');
  protected readonly casing = computed(() => shade(this.doorHex(), 0.9));
  protected readonly cm = (n: number): string => `${Math.round(n * 10) / 10} ${this.i18n.t('three.unit.cm')}`;
  protected readonly aria = computed(() =>
    this.i18n.t('site.wall.aria', { name: this.label() || this.i18n.t('site.cfg.preview'), w: this.spec().widthCm, h: this.spec().heightCm }));

  /** false = keep the drawn room (no WebGL even when available) */
  readonly realistic = input(true);

  private readonly cv = viewChild<ElementRef<HTMLCanvasElement>>('cv');
  private readonly sceneEl = viewChild<ElementRef<HTMLElement>>('scene');
  private readonly motion = inject(Motion);
  /** the 3D room has drawn its first frame */
  protected readonly real = signal(false);
  /** the leaf on the 3D picture (CSS px), for the size lines */
  protected readonly rect = signal<ScreenRect | null>(null);
  private engine: RoomEngine | null = null;
  private ro: ResizeObserver | null = null;
  private io: IntersectionObserver | null = null;
  private destroyed = false;

  constructor() {
    this.i18n.add(THREE_MESSAGES);
    afterNextRender(() => void this.init());
    effect(() => { const s = this.spec(); untracked(() => this.engine?.setSpec(s)); });
    effect(() => { const h = this.wallHex(); untracked(() => this.engine?.setWallColor(h)); });
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  /** three + the room come in a lazy chunk, once the picture is near the viewport and the page is idle */
  private async init(): Promise<void> {
    const cv = this.cv()?.nativeElement, el = this.sceneEl()?.nativeElement;
    if (!cv || !el || !this.realistic() || !webglAvailable()) return;
    await this.nearViewport(el);
    if (this.destroyed) return;
    try {
      const { RoomEngine } = await import('../../../shared/three/room-engine');
      if (this.destroyed) return;
      this.engine = new RoomEngine(cv, this.spec(), this.wallHex(), () => this.motion.reduced(), {
        onRect: (r) => { this.rect.set(r); this.real.set(true); },
        onContextLost: () => { this.real.set(false); this.teardown(); },
      });
      this.engine.resize(el.clientWidth, el.clientHeight);
      this.ro = new ResizeObserver((e) => { const r = e[0]?.contentRect; if (r) this.engine?.resize(r.width, r.height); });
      this.ro.observe(el);
    } catch (err) {
      console.warn('[door-wall] 3D room unavailable, keeping the drawn room', err);
      this.teardown();
    }
  }

  private nearViewport(el: HTMLElement): Promise<void> {
    const idle = (): Promise<void> => new Promise((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 900 }) : setTimeout(r, 60)));
    if (typeof IntersectionObserver === 'undefined') return idle();
    return new Promise((resolve) => {
      this.io = new IntersectionObserver((e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        this.io?.disconnect(); this.io = null;
        void idle().then(resolve);
      }, { rootMargin: '300px' });
      this.io.observe(el);
    });
  }

  private teardown(): void {
    this.destroyed = true;
    this.io?.disconnect(); this.ro?.disconnect(); this.io = this.ro = null;
    this.engine?.dispose(); this.engine = null;
  }

  protected pickWall(id: string): void { this.wall.set(id); }
}
