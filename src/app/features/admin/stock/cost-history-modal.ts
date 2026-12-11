import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { MarginApi } from '../../../data/http/margin.api';
import { CostHistoryRow, sparkPoints } from '../../../domain/accounting/margin-watch';
import { StockItem } from '../../../domain/stock/stock';
import { Empty, FDatePipe, KwdPipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { MESSAGES } from '../accounting/margin.i18n';

const PAGE = 20;

/** The price history of a stock item (part 23, accounting.view): a small line of the cost over time and the table of changes, newest first. */
@Component({
  selector: 'app-stock-cost-history-modal',
  imports: [...MATERIAL_UI, Modal, Empty, Pill, TPipe, FDatePipe, KwdPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .now { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem 1.5rem; margin-block-end: .75rem; }
    .spark { color: var(--brass); inline-size: 10rem; block-size: 2.5rem; }
    .arrow { opacity: .6; padding-inline: .25rem; }
  `,
  template: `
    <app-modal [wide]="true" [heading]="'margin.history.title' | t: { name: item().name }" (closed)="closed.emit()">
      @if (failed()) {
        <p class="muted" role="status">{{ 'margin.history.failed' | t }}</p>
      } @else if (!rows().length && loading()) {
        <p class="muted" role="status">{{ 'margin.history.loading' | t }}</p>
      } @else if (!rows().length) {
        <app-empty icon="accounting" [title]="'margin.history.empty' | t" [text]="'margin.history.emptyText' | t" />
      } @else {
        <div class="now">
          <span>{{ 'margin.history.now' | t }}: <b class="mono">{{ item().cost | kwd }}</b></span>
          @if (points()) {
            <svg class="spark" viewBox="0 0 160 40" preserveAspectRatio="none" role="img" [attr.aria-label]="'margin.history.chart' | t">
              <polyline [attr.points]="points()" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
            </svg>
          }
        </div>
        <div class="tbl"><table mat-table [dataSource]="rows()">
          <ng-container matColumnDef="when"><th mat-header-cell *matHeaderCellDef>{{ 'margin.history.col.when' | t }}</th><td mat-cell *matCellDef="let r">{{ r.changedAt | fdate }}</td></ng-container>
          <ng-container matColumnDef="change"><th mat-header-cell *matHeaderCellDef class="num">{{ 'margin.history.col.change' | t }}</th>
            <td mat-cell *matCellDef="let r" class="num mono">{{ r.oldCost | kwd }}<span class="arrow" aria-hidden="true">→</span>{{ r.newCost | kwd }}</td></ng-container>
          <ng-container matColumnDef="pct"><th mat-header-cell *matHeaderCellDef class="num">{{ 'margin.history.col.pct' | t }}</th>
            <td mat-cell *matCellDef="let r" class="num"><app-pill [kind]="r.changePct > 0 ? 'warn' : r.changePct < 0 ? 'ok' : 'neutral'">{{ r.changePct > 0 ? '+' : '' }}{{ i18n.number(r.changePct, 2) }}%</app-pill></td></ng-container>
          <ng-container matColumnDef="source"><th mat-header-cell *matHeaderCellDef>{{ 'margin.history.col.source' | t }}</th>
            <td mat-cell *matCellDef="let r">{{ 'margin.source.' + r.source | t }}@if (r.sourceRef) { <small class="mono muted"> · {{ r.sourceRef }}</small> }</td></ng-container>
          <ng-container matColumnDef="by"><th mat-header-cell *matHeaderCellDef>{{ 'margin.history.col.by' | t }}</th><td mat-cell *matCellDef="let r">{{ r.changedByName || '—' }}</td></ng-container>
          <tr mat-header-row *matHeaderRowDef="cols"></tr>
          <tr mat-row *matRowDef="let r; columns: cols"></tr>
        </table></div>
        @if (hasMore()) { <div class="center"><button matButton="outlined" type="button" [disabled]="loading()" (click)="more()">{{ 'margin.history.more' | t }}</button></div> }
      }
      <ng-container foot><button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button></ng-container>
    </app-modal>`,
})
export class StockCostHistoryModal implements OnInit {
  private readonly api = inject(MarginApi);
  protected readonly i18n = inject(I18n);
  readonly item = input.required<StockItem>();
  readonly closed = output<void>();
  protected readonly rows = signal<CostHistoryRow[]>([]);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly cols = ['when', 'change', 'pct', 'source', 'by'];
  private readonly total = signal(0);
  private page = 0;
  protected readonly hasMore = computed(() => this.rows().length < this.total());
  protected readonly points = computed(() => sparkPoints(this.rows()));

  constructor() { this.i18n.add(MESSAGES); }
  ngOnInit(): Promise<void> { return this.more(); }
  protected async more(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const r = await this.api.costHistory(this.item().id, this.page + 1, PAGE);
      this.page += 1;
      this.total.set(r.total);
      this.rows.update((cur) => [...cur, ...r.items]);
      this.failed.set(false);
    } catch { this.failed.set(this.rows().length === 0); } finally { this.loading.set(false); }
  }
}
