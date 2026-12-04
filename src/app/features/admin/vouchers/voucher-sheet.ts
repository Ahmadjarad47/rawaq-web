import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Voucher } from '../../../domain/vouchers/voucher';
import { voucherQty } from '../../../domain/vouchers/voucher-rules';
import { FDatePipe, Modal, TPipe } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';

@Component({
  selector: 'app-voucher-sheet',
  imports: [Modal, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styles: `
    .vsheet { display: grid; gap: 1rem; }
    .vsheet header { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; border-block-end: 2px solid var(--ink); padding-block-end: .8rem; }
    .vsheet .sign { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 2rem; margin-block-start: 2.5rem; text-align: center; }
    .vsheet .sign span { display: block; border-block-start: 1px solid var(--ink); padding-block-start: .3rem; font-size: .85rem; }
    @media print {
      body * { visibility: hidden !important; }
      .vsheet, .vsheet * { visibility: visible !important; }
      .vsheet { position: absolute; inset-block-start: 0; inset-inline: 0; padding: 1rem; background: #fff; color: #000; }
      :host ::ng-deep app-modal, :host ::ng-deep .modal-body { position: static !important; overflow: visible !important; max-block-size: none !important; }
    }`,
  template: `
    <app-modal [wide]="true" [heading]="'vouchers.sheet' | t" (closed)="closed.emit()">
      <div class="vsheet">
        <header>
          <div><h1>{{ 'brand.name' | t }}</h1><p class="muted">{{ 'vouchers.sheet' | t }}</p></div>
          <div class="mono" dir="ltr"><b>{{ voucher().no }}</b><br>{{ voucher().date | fdate }}</div>
        </header>
        <dl class="kv">
          <dt>{{ 'vouchers.order' | t }}</dt><dd>{{ orderLabel() }}</dd>
          <dt>{{ 'common.status' | t }}</dt><dd>{{ 'vouchers.status.' + voucher().status | t }}</dd>
          <dt>{{ 'vouchers.issuedBy' | t }}</dt><dd>{{ voucher().issuedBy || '—' }}</dd>
          @if (voucher().note) { <dt>{{ 'common.notes' | t }}</dt><dd>{{ voucher().note }}</dd> }
        </dl>
        <div class="tbl"><table>
          <thead><tr><th>#</th><th>{{ 'vouchers.item' | t }}</th><th class="num">{{ 'common.qty' | t }}</th></tr></thead>
          <tbody>
            @for (l of voucher().lines; track l.itemId; let i = $index) {
              <tr><td>{{ i + 1 }}</td><td>{{ itemName(l.itemId) }}</td><td class="num mono">{{ l.qty }} {{ itemUnit(l.itemId) }}</td></tr>
            }
          </tbody>
          <tfoot><tr><th colspan="2">{{ 'vouchers.totalQty' | t }}</th><th class="num mono">{{ total() }}</th></tr></tfoot>
        </table></div>
        <div class="sign"><span>{{ 'vouchers.storekeeper' | t }}</span><span>{{ 'vouchers.receiver' | t }}</span><span>{{ 'vouchers.signature' | t }}</span></div>
      </div>
      <ng-container foot>
        <button class="btn ghost no-print" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
        <button class="btn primary no-print" type="button" (click)="print()">{{ 'common.print' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class VoucherSheet {
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  protected readonly i18n = inject(I18n);
  readonly voucher = input.required<Voucher>();
  readonly closed = output<void>();
  protected readonly total = computed(() => voucherQty(this.voucher()));
  protected readonly orderLabel = computed(() => {
    const o = this.orders.byId(this.voucher().orderId);
    return o ? `${o.id} — ${o.site}` : this.voucher().orderId ?? '—';
  });
  protected itemName(id: string): string { return this.stock.byId(id)?.name ?? id; }
  protected itemUnit(id: string): string { return this.stock.byId(id)?.unit ?? ''; }
  protected print(): void { window.print(); }
}
