import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { MarginWatchRow, marginDrop, marginTone } from '../../../domain/accounting/margin-watch';
import { FDatePipe, KwdPipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';

/** The side panel of one margin watch line: its numbers, the materials that pulled the margin down (price before and after, date, source) and a link to the quote or the order. */
@Component({
  selector: 'app-margin-detail-modal',
  imports: [...MATERIAL_UI, Modal, Pill, TPipe, KwdPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .head-pills { display: flex; flex-wrap: wrap; gap: .4rem; }
    .drivers h3 { margin: 0 0 .5rem; }
    .mono { font-variant-numeric: tabular-nums; }
    .arrow { opacity: .6; padding-inline: .25rem; }
    .none { color: var(--mut); margin: 0; }
  `,
  template: `
    <app-modal [heading]="'margin.detail.title' | t: { no: row().docNo }" [wide]="true" (closed)="closed.emit()">
      <div sub class="head-pills">
        <app-pill [kind]="row().kind === 'quote' ? 'info' : 'neutral'">{{ 'margin.docKind.' + row().kind | t }}</app-pill>
        <app-pill [kind]="tone()">{{ pct(row().margin) }}</app-pill>
        <app-pill [kind]="row().reason === 'materials' ? 'warn' : 'neutral'">{{ 'margin.reason.' + row().reason | t }}</app-pill>
      </div>
      <div class="stack">
        <dl class="kv">
          <dt>{{ 'margin.col.customer' | t }}</dt><dd>{{ row().customerName }}</dd>
          <dt>{{ 'margin.col.product' | t }}</dt><dd>{{ row().productName }}@if (row().color) { · {{ 'color.' + row().color | t }} }@if (size(); as s) { · <span dir="ltr">{{ s }}</span> }</dd>
          <dt>{{ 'margin.detail.qty' | t }}</dt><dd>{{ row().qty }}</dd>
          @if (row().stage !== null) { <dt>{{ 'margin.detail.stage' | t }}</dt><dd>{{ 'stage.' + stageKey() | t }}</dd> }
          <dt>{{ 'margin.detail.price' | t }}</dt><dd class="mono">{{ row().price | kwd }}</dd>
          <dt>{{ 'margin.detail.cost' | t }}</dt><dd class="mono">{{ row().unitCost | kwd }}</dd>
          <dt>{{ 'margin.detail.margin' | t }}</dt><dd><app-pill [kind]="tone()">{{ pct(row().margin) }}</app-pill> <small class="muted">{{ 'margin.limit' | t: { p: i18n.number(row().minMargin, 2) } }}</small></dd>
          @if (drop() > 0) { <dt>{{ 'margin.detail.before' | t }}</dt><dd><app-pill [kind]="beforeTone()">{{ pct(row().marginBefore) }}</app-pill> <span class="arrow" aria-hidden="true">→</span> {{ pct(row().margin) }}</dd> }
          <dt>{{ 'margin.detail.loss' | t }}</dt><dd class="mono">{{ row().lossKwd | kwd }}</dd>
        </dl>

        <section class="drivers">
          <h3>{{ 'margin.detail.drivers' | t }}</h3>
          @if (!row().drivers.length) {
            <p class="none">{{ 'margin.detail.noDrivers' | t: { d: lookback() } }}</p>
          } @else {
            <div class="tbl"><table mat-table [dataSource]="row().drivers">
              <ng-container matColumnDef="item"><th mat-header-cell *matHeaderCellDef>{{ 'margin.driver.item' | t }}</th><td mat-cell *matCellDef="let d"><b>{{ d.name }}</b><br /><small class="muted">{{ d.unit }}</small></td></ng-container>
              <ng-container matColumnDef="price"><th mat-header-cell *matHeaderCellDef class="num">{{ 'margin.driver.price' | t }}</th>
                <td mat-cell *matCellDef="let d" class="num mono">{{ d.oldCost | kwd }}<span class="arrow" aria-hidden="true">→</span>{{ d.newCost | kwd }}</td></ng-container>
              <ng-container matColumnDef="when"><th mat-header-cell *matHeaderCellDef>{{ 'margin.driver.when' | t }}</th><td mat-cell *matCellDef="let d">{{ d.changedAt | fdate }}</td></ng-container>
              <ng-container matColumnDef="source"><th mat-header-cell *matHeaderCellDef>{{ 'margin.driver.source' | t }}</th>
                <td mat-cell *matCellDef="let d">{{ 'margin.source.' + d.source | t }}@if (d.sourceRef) { <small class="mono muted"> · {{ d.sourceRef }}</small> }</td></ng-container>
              <ng-container matColumnDef="impact"><th mat-header-cell *matHeaderCellDef class="num">{{ 'margin.driver.impact' | t }}</th><td mat-cell *matCellDef="let d" class="num mono">+{{ d.impactPerDoor | kwd }}</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let r; columns: cols"></tr>
            </table></div>
          }
        </section>
      </div>
      <ng-container foot>
        <button matButton="filled" type="button" (click)="openDoc()"><mat-icon svgIcon="external" />{{ 'margin.detail.open' | t }}</button>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class MarginDetailModal {
  protected readonly i18n = inject(I18n);
  private readonly router = inject(Router);
  readonly row = input.required<MarginWatchRow>();
  /** the look-back window the server used, for the "nothing changed" text */
  readonly lookbackDays = input(30);
  readonly closed = output<void>();
  protected readonly cols = ['item', 'price', 'when', 'source', 'impact'];
  protected readonly lookback = computed(() => this.lookbackDays());
  protected readonly drop = computed(() => marginDrop(this.row()));
  protected readonly tone = computed(() => marginTone(this.row()));
  protected readonly beforeTone = computed(() => (this.row().marginBefore >= this.row().minMargin ? 'ok' as const : 'warn' as const));
  protected readonly size = computed(() => (this.row().width && this.row().height ? `${this.row().width}×${this.row().height}` : ''));
  protected readonly stageKey = computed(() => (['measure', 'production', 'quality', 'ready', 'delivered', 'installed'] as const)[this.row().stage ?? 0]);
  protected pct(n: number): string { return this.i18n.number(n, 2) + '%'; }
  protected openDoc(): void {
    const r = this.row();
    this.closed.emit();
    void this.router.navigate([r.kind === 'quote' ? '/admin/quotes' : '/admin/orders'], { queryParams: { open: r.docId } });
  }
}
