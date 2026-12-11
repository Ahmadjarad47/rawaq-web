import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { MATERIAL_UI, TPipe } from '../../../shared/ui';
import { MarginWatchFacade } from './margin-watch.facade';
import { MESSAGES } from './margin.i18n';

/** "Low margin" beside a quote or an order that has a line under the margin limit (part 23). It reads the one shared list, so no request is made per document; it links to the margin watch tab. */
@Component({
  selector: 'app-margin-badge',
  imports: [TPipe, RouterLink, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: inline-flex; vertical-align: middle; }
    a { display: inline-flex; align-items: center; gap: .25rem; padding: .1rem .5rem; border-radius: 999px; font-size: .78rem; font-weight: 600; text-decoration: none; color: var(--warn); background: color-mix(in srgb, var(--warn) 14%, transparent); }
    a:hover { background: color-mix(in srgb, var(--warn) 24%, transparent); }
    mat-icon { inline-size: 1rem; block-size: 1rem; font-size: 1rem; }
  `,
  template: `
    @if (low(); as l) {
      <a routerLink="/admin/accounting" [queryParams]="{ tab: 'margin' }" [matTooltip]="'margin.badge.tip' | t: { p: i18n.number(l.margin, 2) }">
        <mat-icon svgIcon="warn" />{{ 'margin.badge' | t }}
      </a>
    }`,
})
export class MarginBadge {
  protected readonly i18n = inject(I18n);
  private readonly watch = inject(MarginWatchFacade);
  /** the id of the quote or the order */
  readonly docId = input.required<string>();
  protected readonly low = computed(() => (this.watch.available() && this.watch.loaded() ? this.watch.lowest(this.docId()) : null));

  constructor() {
    this.i18n.add(MESSAGES);
    void this.watch.ensure();
  }
}
