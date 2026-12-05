import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { DOOR_COLORS, DoorFamily, shapeOf } from '../../../domain/catalog/product';
import { Motion } from '../../../shared/motion';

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
  protected readonly isGlass = computed(() => this.family() === 'glass' || this.glassPanel());
}
