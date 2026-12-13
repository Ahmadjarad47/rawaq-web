import { ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, computed, inject, input, output, viewChild } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DEFAULT_COMPANY } from '../../../domain/company/company';
import { orderNo } from '../../../domain/orders/order';
import { CONTACT } from '../../../domain/site/site-content';
import { Voucher } from '../../../domain/vouchers/voucher';
import { voucherQty } from '../../../domain/vouchers/voucher-rules';
import { printHtml } from '../../../shared/print/print-frame';
import { FDatePipe, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { LOGO_MARK } from '../../../shared/ui/logo';
import { OrdersFacade } from '../orders/orders.facade';
import { SettingsFacade } from '../setup/setup.facade';
import { StockFacade } from '../stock/stock.facade';

/**
 * The issue voucher as a document (house style of the part 13 PDFs: ink header rule, cream boxes, dark table head).
 * Fixed paper colours on purpose: the dialog shows it as a sheet of paper in both themes, and printing sends the very
 * same markup and CSS to its own A4 page (shared/print), so the preview is what comes out of the printer.
 */
const DOC_CSS = `
.vdoc { --ink: #1c1c1a; --muted: #6b6a64; --line: #dedbd2; --cream: #f6f3ec; --head: #1c1c1a;
  background: #fff; color: var(--ink); font: 400 13px/1.6 'Tajawal', 'Segoe UI', Tahoma, sans-serif; display: flex; flex-direction: column; gap: 18px; }
.vdoc h1, .vdoc b, .vdoc strong { font-family: 'Noto Kufi Arabic', 'Tajawal', sans-serif; }
.vdoc .vd-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; padding-block-end: 14px; border-block-end: 3px solid var(--ink); }
.vdoc .vd-brand { display: flex; align-items: center; gap: 12px; }
.vdoc .vd-brand svg { block-size: 58px; inline-size: auto; flex: none; fill: var(--ink); }
.vdoc .vd-brand b { display: block; font-size: 20px; line-height: 1.3; }
.vdoc .vd-brand span { display: block; color: var(--muted); font-size: 12px; line-height: 1.5; }
.vdoc .vd-title { text-align: end; }
.vdoc .vd-title h1 { margin: 0 0 6px; font-size: 26px; line-height: 1.25; font-weight: 700; }
.vdoc .vd-meta { display: grid; grid-template-columns: auto auto; justify-content: end; gap: 2px 14px; margin: 0; font-size: 12.5px; }
.vdoc .vd-meta dt { color: var(--muted); }
.vdoc .vd-meta dd { margin: 0; font-weight: 700; unicode-bidi: plaintext; }
.vdoc .vd-info { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
.vdoc .vd-box { background: var(--cream); border: 1px solid var(--line); border-radius: 10px; padding: 10px 14px; min-inline-size: 0; }
.vdoc .vd-box small { display: block; color: var(--muted); font-size: 11.5px; }
.vdoc .vd-box strong { display: block; font-size: 14px; font-weight: 700; overflow-wrap: anywhere; unicode-bidi: plaintext; }
.vdoc .vd-box.wide { grid-column: 1 / -1; }
.vdoc .vd-status { display: inline-block; padding: 1px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #e6f0e8; color: #24613a; }
.vdoc .vd-status.draft { background: #eeeae0; color: #6b5b2e; }
.vdoc .vd-status.cancelled { background: #f6e3e0; color: #9b2c1f; }
.vdoc table { inline-size: 100%; border-collapse: collapse; table-layout: fixed; font-size: 13px; }
.vdoc thead th { background: var(--head); color: #fff; font-weight: 700; padding: 9px 12px; text-align: start; }
.vdoc thead th:first-child { border-start-start-radius: 8px; } .vdoc thead th:last-child { border-start-end-radius: 8px; }
.vdoc td { padding: 9px 12px; border-block-end: 1px solid var(--line); vertical-align: top; overflow-wrap: anywhere; }
.vdoc tbody tr:nth-child(even) td { background: #fbfaf7; }
.vdoc .c-no { inline-size: 44px; color: var(--muted); } .vdoc .c-unit { inline-size: 18%; } .vdoc .c-qty { inline-size: 18%; text-align: end; }
.vdoc .num { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }
.vdoc tfoot td { background: var(--cream); font-weight: 700; border-block-end: 0; }
.vdoc .vd-box em { display: block; font-style: normal; color: var(--muted); font-size: 12px; }
.vdoc .vd-sign { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-block-start: 8px; break-inside: avoid; }
.vdoc .vd-sign div { border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px 8px; min-block-size: 96px; display: flex; flex-direction: column; }
.vdoc .vd-sign b { font-size: 13px; }
.vdoc .vd-sign span { margin-block-start: auto; border-block-start: 1px dashed #b9b5aa; padding-block-start: 4px; color: var(--muted); font-size: 11px; }
.vdoc .vd-foot { display: flex; justify-content: space-between; gap: 16px; border-block-start: 1px solid var(--line); padding-block-start: 10px; color: var(--muted); font-size: 11px; }
.vdoc .vd-foot p { margin: 0; }
@media print {
  .vdoc { min-block-size: 297mm; padding: 15mm 14mm 12mm; }
  .vdoc .vd-foot { margin-block-start: auto; }
  .vdoc tr { break-inside: avoid; }
}`;

@Component({
  selector: 'app-voucher-sheet',
  imports: [...MATERIAL_UI, Modal, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styles: DOC_CSS + `
    .vpaper { background: #e9e6df; padding: 14px; border-radius: 12px; overflow: auto; }
    .vpaper .vdoc { padding: 28px 26px 18px; border-radius: 6px; box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 8px 24px rgb(0 0 0 / .08); min-inline-size: 640px; }`,
  template: `
    <app-modal [wide]="true" [heading]="'vouchers.sheet' | t" (closed)="closed.emit()">
      <div class="vpaper">
        <article #doc class="vdoc" [attr.dir]="i18n.dir()" [attr.lang]="i18n.lang()">
          <header class="vd-head">
            <div class="vd-brand">
              <svg viewBox="0 0 148 340" aria-hidden="true">
                @for (p of mark; track $index) { <path [attr.d]="p.d" [attr.fill-rule]="p.evenOdd ? 'evenodd' : null" /> }
              </svg>
              <div>
                <b>{{ companyName() }}</b>
                @if (companyAddress()) { <span>{{ companyAddress() }}</span> }
                @if (company().crNo) { <span>{{ 'vouchers.doc.cr' | t }}: {{ company().crNo }}</span> }
              </div>
            </div>
            <div class="vd-title">
              <h1>{{ 'vouchers.sheet' | t }}</h1>
              <dl class="vd-meta">
                <dt>{{ 'vouchers.no' | t }}</dt><dd>{{ voucher().no }}</dd>
                <dt>{{ 'vouchers.doc.date' | t }}</dt><dd>{{ voucher().date | fdate }}</dd>
              </dl>
            </div>
          </header>

          <section class="vd-info">
            <div class="vd-box"><small>{{ 'vouchers.order' | t }}</small><strong><span class="num">{{ order().no }}</span></strong>@if (order().site) { <em>{{ order().site }}</em> }</div>
            <div class="vd-box"><small>{{ 'vouchers.issuedBy' | t }}</small><strong>{{ voucher().issuedBy || '—' }}</strong></div>
            <div class="vd-box"><small>{{ 'common.status' | t }}</small>
              <strong><span class="vd-status" [class]="'vd-status ' + voucher().status">{{ 'vouchers.status.' + voucher().status | t }}</span></strong></div>
            @if (voucher().note) { <div class="vd-box wide"><small>{{ 'common.notes' | t }}</small><strong>{{ voucher().note }}</strong></div> }
          </section>

          <table>
            <thead><tr>
              <th class="c-no">#</th><th>{{ 'vouchers.item' | t }}</th><th class="c-unit">{{ 'vouchers.doc.unit' | t }}</th><th class="c-qty">{{ 'common.qty' | t }}</th>
            </tr></thead>
            <tbody>
              @for (l of voucher().lines; track l.itemId; let i = $index) {
                <tr>
                  <td class="c-no num">{{ i + 1 }}</td>
                  <td>{{ l.itemName || itemName(l.itemId) }}</td>
                  <td>{{ l.unit || itemUnit(l.itemId) }}</td>
                  <td class="c-qty num">{{ l.qty }}</td>
                </tr>
              }
            </tbody>
            <tfoot><tr>
              <td colspan="2">{{ 'vouchers.doc.lines' | t }}: <span class="num">{{ voucher().lines.length }}</span></td>
              <td>{{ 'vouchers.totalQty' | t }}</td>
              <td class="c-qty num">{{ total() }}</td>
            </tr></tfoot>
          </table>

          <section class="vd-sign">
            <div><b>{{ 'vouchers.storekeeper' | t }}</b><span>{{ 'vouchers.doc.nameDate' | t }}</span></div>
            <div><b>{{ 'vouchers.receiver' | t }}</b><span>{{ 'vouchers.doc.nameDate' | t }}</span></div>
            <div><b>{{ 'vouchers.signature' | t }}</b><span>{{ 'vouchers.doc.nameDate' | t }}</span></div>
          </section>

          <footer class="vd-foot">
            <div>
              <p>{{ 'vouchers.doc.page' | t }}</p>
              @if (companyNote()) { <p>{{ companyNote() }}</p> }
            </div>
            <div style="text-align: end; white-space: nowrap">
              <p class="num">{{ contact.phone }}</p>
              <p class="num">{{ contact.email }}</p>
            </div>
          </footer>
        </article>
      </div>
      <ng-container foot>
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
        <button matButton="filled" type="button" (click)="print()">{{ 'common.print' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class VoucherSheet {
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly settings = inject(SettingsFacade);
  protected readonly i18n = inject(I18n);
  private readonly doc = viewChild.required<ElementRef<HTMLElement>>('doc');
  readonly voucher = input.required<Voucher>();
  readonly closed = output<void>();
  protected readonly mark = LOGO_MARK;
  protected readonly contact = CONTACT;
  protected readonly total = computed(() => voucherQty(this.voucher()));
  protected readonly company = computed(() => this.settings.main()?.company ?? DEFAULT_COMPANY);
  protected readonly companyName = computed(() => this.i18n.pick(this.company().nameAr, this.company().nameEn));
  protected readonly companyAddress = computed(() => this.i18n.pick(this.company().addressAr, this.company().addressEn));
  protected readonly companyNote = computed(() => this.i18n.pick(this.company().noteAr, this.company().noteEn));
  /** the order number and its site on separate lines (mixed Arabic/Latin on one line reorders under bidi) */
  protected readonly order = computed(() => {
    const o = this.orders.byId(this.voucher().orderId);
    return o ? { no: orderNo(o), site: o.site } : { no: this.voucher().orderNo ?? this.voucher().orderId ?? '—', site: '' };
  });
  protected itemName(id: string): string { return this.stock.byId(id)?.name ?? id; }
  protected itemUnit(id: string): string { return this.stock.byId(id)?.unit ?? ''; }

  /** prints the sheet alone on an A4 page (not the app page behind the dialog) */
  protected print(): void {
    void printHtml(this.doc().nativeElement.outerHTML, {
      title: `${this.voucher().no} — ${this.i18n.t('vouchers.sheet')}`,
      dir: this.i18n.dir(),
      lang: this.i18n.lang(),
      css: DOC_CSS,
    });
  }
}
