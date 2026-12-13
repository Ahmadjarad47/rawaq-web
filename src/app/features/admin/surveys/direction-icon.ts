import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { OpeningDirection } from '../../../domain/surveys/survey';

/**
 * The plan-view icon of an opening direction (the same drawing as the survey sheet PDF): the wall with its gap, the leaf drawn open and the arc it sweeps.
 * "left" is the hinge side seen from the room, "in" opens into the room (up in the icon); "out" is the icon flipped over the wall. Colours follow the text colour (light + dark).
 */
@Component({
  selector: 'app-direction-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" [attr.width]="size()" [attr.height]="size()">
      <g [attr.transform]="transform()">
        @switch (kind()) {
          @case ('swing') {
            <path d="M2 19H5M18 19H22" stroke="currentColor" stroke-width="2.4" />
            <path d="M5 19V6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            <path d="M5 6A13 13 0 0 1 18 19" stroke="currentColor" stroke-width="1" stroke-dasharray="1.6 1.6" opacity=".6" />
          }
          @case ('double') {
            <path d="M2 19H5M19 19H22" stroke="currentColor" stroke-width="2.4" />
            <path d="M5 19V12M19 19V12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            <path d="M5 12A7 7 0 0 1 12 19M19 12A7 7 0 0 0 12 19" stroke="currentColor" stroke-width="1" stroke-dasharray="1.6 1.6" opacity=".6" />
          }
          @default {
            <path d="M2 19H4M20 19H22" stroke="currentColor" stroke-width="2.4" />
            <rect x="4" y="14.4" width="10" height="2.2" rx=".6" fill="currentColor" />
            <rect x="10" y="18.2" width="10" height="2.2" rx=".6" fill="currentColor" opacity=".55" />
            <path d="M7 8H17M7 8l2.4-2.4M7 8l2.4 2.4M17 8l-2.4-2.4M17 8l-2.4 2.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
          }
        }
      </g>
    </svg>`,
  styles: `:host { display: inline-grid; place-items: center; flex: none; }`,
})
export class DirectionIcon {
  readonly direction = input.required<OpeningDirection>();
  readonly size = input(28);
  protected readonly kind = computed(() => (this.direction() === 'double' ? 'double' : this.direction() === 'sliding' ? 'sliding' : 'swing'));
  protected readonly transform = computed(() => {
    const d = this.direction();
    const right = d === 'right-in' || d === 'right-out';
    const out = d === 'left-out' || d === 'right-out';
    return [out ? 'translate(0 24) scale(1 -1)' : '', right ? 'translate(24 0) scale(-1 1)' : ''].filter(Boolean).join(' ') || null;
  });
}
