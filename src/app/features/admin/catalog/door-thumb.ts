import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DOOR_COLORS, DoorColorId, DoorFamily, shapeOf } from '../../../domain/catalog/product';

/** CSS-only door drawing: colored leaf + panel/engraving lines per family. */
@Component({
  selector: 'app-door-thumb',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="door" [class]="family()" [style.background]="hex()" [style.aspect-ratio]="ratio()">
      @switch (family()) {
        @case ('engraved') { <i class="p p1"></i><i class="p p2"></i> }
        @case ('modern') { <i class="g g1"></i><i class="g g2"></i><i class="g g3"></i> }
        @case ('decorative') { <i class="p q1"></i><i class="p q2"></i><i class="p q3"></i><i class="p q4"></i> }
        @case ('luxury') { <i class="p p1"></i><i class="p p2"></i><i class="p in1"></i><i class="p in2"></i> }
        @case ('glass') { <i class="glass"></i><i class="p p2"></i> }
        @case ('sliding') { <i class="rail"></i><i class="sl"></i> }
      }
      @if (family() !== 'concealed') { <b class="knob"></b> }
    </div>`,
  styles: `
    :host { display: grid; place-items: center; }
    .door { position: relative; block-size: 100%; max-inline-size: 100%; border-radius: 3px; box-shadow: inset 0 0 0 3px color-mix(in srgb, black 14%, transparent), 0 6px 14px -8px color-mix(in srgb, black 55%, transparent); overflow: hidden; }
    .door.concealed { box-shadow: inset 0 0 0 1px color-mix(in srgb, black 30%, transparent); }
    i { position: absolute; display: block; }
    .p { border: 2px solid color-mix(in srgb, black 20%, transparent); border-radius: 2px; }
    .g { inset-inline: 14%; block-size: 2px; background: color-mix(in srgb, black 22%, transparent); }
    .g1 { inset-block-start: 22%; } .g2 { inset-block-start: 50%; } .g3 { inset-block-start: 78%; }
    .p1 { inset: 9% 16% 54% 16%; } .p2 { inset: 52% 16% 9% 16%; }
    .q1 { inset: 9% 53% 54% 12%; } .q2 { inset: 9% 12% 54% 53%; } .q3 { inset: 52% 53% 9% 12%; } .q4 { inset: 52% 12% 9% 53%; }
    .in1 { inset: 14% 24% 59% 24%; opacity: .7; } .in2 { inset: 57% 24% 14% 24%; opacity: .7; }
    .glass { inset: 9% 16% 50% 16%; background: color-mix(in srgb, var(--info) 35%, transparent); border: 2px solid color-mix(in srgb, black 25%, transparent); border-radius: 2px; }
    .rail { inset-inline: 0; inset-block-start: 0; block-size: 5px; background: color-mix(in srgb, black 40%, transparent); }
    .sl { inset: 5% 8% 5% 40%; border: 2px solid color-mix(in srgb, black 22%, transparent); background: color-mix(in srgb, white 12%, transparent); }
    .knob { position: absolute; inset-inline-end: 9%; inset-block-start: 52%; inline-size: 7px; block-size: 7px; border-radius: 50%; background: color-mix(in srgb, white 70%, #888); box-shadow: 0 0 0 1px color-mix(in srgb, black 40%, transparent); }
    .sliding .knob { inset-inline-end: auto; inset-inline-start: 44%; }`,
})
export class DoorThumb {
  /** any family id; drawn with the shape it maps to */
  readonly familyId = input.required<string>({ alias: 'family' });
  protected readonly family = computed<DoorFamily>(() => shapeOf(this.familyId()));
  readonly colors = input<string[]>([]);
  readonly width = input(90);
  readonly height = input(210);
  protected readonly ratio = computed(() => `${this.width() || 90} / ${this.height() || 210}`);
  protected readonly hex = computed(() => DOOR_COLORS.find((c) => c.id === this.colors()[0])?.hex ?? DOOR_COLORS[0].hex);
}
