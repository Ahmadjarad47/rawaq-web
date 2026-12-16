import { ChangeDetectionStrategy, Component, inject, input, model } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../shared/pipes/t.pipe';

/** how a door is shown: real photos, drawn on a wall (no WebGL), or the three.js viewer */
export type PreviewKind = 'photos' | 'wall' | '3d';

/** photos lead when the colour has them (the most real), then the wall view; 3D is always the last, on request */
export const previewKinds = (hasPhotos: boolean): PreviewKind[] => (hasPhotos ? ['photos', 'wall', '3d'] : ['wall', '3d']);

/** the customer's pick while it is still offered (another colour may have no photos), else the first kind */
export const resolveView = (picked: PreviewKind | null, kinds: readonly PreviewKind[]): PreviewKind =>
  picked && kinds.includes(picked) ? picked : kinds[0];

/** one obvious segmented switch above a door preview: «الصور | على الجدار | عرض 3D» */
@Component({
  selector: 'app-preview-switch',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-label]': 'i18n.t("site.wall.view")', '[style.--n]': 'kinds().length' },
  template: `
    @for (k of kinds(); track k) {
      <button type="button" [class.on]="value() === k" [attr.aria-pressed]="value() === k" (click)="value.set(k)">
        @switch (k) {
          @case ('photos') { <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m21 16-5-5-8 8" /></svg> }
          @case ('wall') { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21h18M6 21V4h12v17" /><circle cx="15" cy="12.5" r=".9" /></svg> }
          @default { <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></svg> }
        }
        {{ 'site.wall.view.' + k | t }}
      </button>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr)); padding: 4px; gap: 4px; border-radius: 999px; background: var(--line-soft); border: 1px solid var(--line); }
    button {
      display: inline-flex; align-items: center; justify-content: center; gap: .4rem; min-block-size: 40px; padding: .35rem .7rem; min-inline-size: 0;
      font: inherit; font-size: .9rem; font-weight: 600; color: var(--ink2); background: none; border: 0; border-radius: 999px; cursor: pointer; white-space: nowrap;
      transition: background-color var(--d-fast) var(--ease-out), color var(--d-fast) var(--ease-out), box-shadow var(--d-fast) var(--ease-out);
    }
    button.on { background: var(--card); color: var(--ink); box-shadow: 0 2px 8px rgba(0, 0, 0, .12); }
    button:focus-visible { outline: 2px solid var(--brass); outline-offset: 1px; }
    svg { inline-size: 18px; block-size: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    @media (max-width: 520px) { button { min-block-size: 38px; font-size: .84rem; padding-inline: .5rem; gap: .3rem; } }
  `,
})
export class PreviewSwitch {
  readonly kinds = input.required<readonly PreviewKind[]>();
  readonly value = model.required<PreviewKind>();
  protected readonly i18n = inject(I18n);
}
