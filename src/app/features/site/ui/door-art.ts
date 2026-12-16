import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { DOOR_COLORS, DoorFamily, shapeOf } from '../../../domain/catalog/product';
import { Motion } from '../../../shared/motion';

let nextId = 0;

/** 0 (black) .. 1 (white) from a #rrggbb colour; anything else counts as mid-grey */
export const lightness = (hex: string): number => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};

/** CSS/SVG door illustration. Aspect follows the real size; family decides the panel pattern. */
@Component({
  selector: 'app-door-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './door-art.html',
  styleUrl: './door-art.scss',
})
export class DoorArt {
  /** any family id; drawn with the shape it maps to */
  readonly familyId = input<string>('plain', { alias: 'family' });
  protected readonly family = computed<DoorFamily>(() => shapeOf(this.familyId()));
  readonly color = input<string>('white');
  /** door size in cm — only the ratio matters */
  readonly width = input(90);
  readonly height = input(210);
  readonly handle = input(true);
  readonly glassPanel = input(false);
  readonly frame = input(false);
  readonly label = input('');
  /** casing (frame) colour; null = the default dark casing */
  readonly frameColor = input<string | null>(null);
  /** subtle wood grain over the leaf (the "installed on a wall" view) */
  readonly grain = input(false);
  /** per-instance id: several drawings share one document */
  protected readonly uid = 'da' + nextId++;
  /** interactive previews: width/height changes tween (FLIP) and accessories fade/scale in when toggled */
  readonly animate = input(false);
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('svg');
  private readonly motion = inject(Motion);
  private prevVw = 0;

  constructor() {
    // size change: the viewBox width jumps, so play the inverse scale and let it settle to 1 (transform only)
    effect(() => {
      const vw = this.g().vw;
      untracked(() => {
        const prev = this.prevVw;
        this.prevVw = vw;
        const el = this.svg()?.nativeElement;
        if (!prev || prev === vw || !el || !this.animate() || this.motion.reduced() || typeof el.animate !== 'function') return;
        el.animate([{ transform: `scaleX(${prev / vw})` }, { transform: 'scaleX(1)' }], { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' });
      });
    });
  }

  protected readonly hex = computed(() => DOOR_COLORS.find((c) => c.id === this.color())?.hex ?? this.color());
  protected readonly dark = computed(() => ['walnut', 'black'].includes(this.color()));
  /** viewBox width for a 220-high drawing */
  protected readonly g = computed(() => {
    const ratio = Math.min(0.75, Math.max(0.32, this.width() / this.height()));
    const vw = Math.round(213 * ratio + 14);
    const lw = vw - 14, lh = 213, lx = 7, ly = 7;
    return { vw, lw, lh, lx, ly, cx: lx + lw / 2, hx: lx + lw - 11, hy: ly + lh * 0.52, mid: ly + lh * 0.46 };
  });
  /** wood grain reads on mid tones, barely on white and black */
  protected readonly grainOpacity = computed(() => { const l = lightness(this.hex()); return l > 0.85 ? 0.07 : l < 0.18 ? 0.1 : 0.26; });
  protected readonly isGlass = computed(() => this.family() === 'glass' || this.glassPanel());
}
