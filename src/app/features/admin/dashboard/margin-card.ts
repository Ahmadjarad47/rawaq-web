import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { MarginWatchFacade } from '../accounting/margin-watch.facade';
import { MESSAGES } from '../accounting/margin.i18n';

/** The dashboard card of the margin watch (part 23): how many lines are under the margin limit and the worst margin; opens the accounting tab. For who holds accounting.view, over the API only. */
@Component({
  selector: 'app-margin-card',
  imports: [TPipe, Pill, RouterLink, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host { display: block; }
    .card { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem 1.5rem; padding: .9rem 1.2rem; }
    .card.low { border-inline-start: 4px solid var(--warn); }
    .card.ok { border-inline-start: 4px solid var(--ok); }
    .txt { display: grid; gap: .2rem; }
    .txt strong { font-size: 1.15rem; }
    .row { display: inline-flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
  `,
  template: `
    @if (visible()) {
      <mat-card appearance="outlined" class="card" [class.low]="count() > 0" [class.ok]="loaded() && count() === 0" [attr.aria-label]="'margin.card.title' | t">
        <div class="txt">
          <small class="muted">{{ 'margin.card.title' | t }}</small>
          @if (!loaded()) {
            <span class="muted" role="status">{{ 'margin.loading' | t }}</span>
          } @else if (count() > 0) {
            <strong>{{ 'margin.card.count' | t: { n: count() } }}</strong>
            @if (worst(); as w) { <span class="row"><app-pill kind="warn">{{ i18n.number(w.margin, 2) }}%</app-pill><small class="muted mono">{{ w.docNo }}</small></span> }
          } @else {
            <strong>{{ 'margin.card.none' | t }}</strong>
          }
        </div>
        @if (loaded() && count() > 0) { <a matButton="outlined" routerLink="/admin/accounting" [queryParams]="{ tab: 'margin' }">{{ 'margin.card.open' | t }}</a> }
      </mat-card>
    }`,
})
export class MarginCard {
  protected readonly i18n = inject(I18n);
  private readonly watch = inject(MarginWatchFacade);
  protected readonly visible = this.watch.available;
  protected readonly loaded = this.watch.loaded;
  protected readonly count = computed(() => this.watch.summary()?.below ?? 0);
  protected readonly worst = computed(() => this.watch.summary()?.worst ?? null);

  constructor() {
    this.i18n.add(MESSAGES);
    void this.watch.ensure();
  }
}
