import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { permChecker } from '../../../core/auth/can';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { orderNo } from '../../../domain/orders/order';
import { IsoDate, newId, today } from '../../../domain/shared/dates';
import { Voucher, VoucherLine } from '../../../domain/vouchers/voucher';
import { normalizeLines, voucherShortages } from '../../../domain/vouchers/voucher-rules';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';
import { VouchersFacade } from './vouchers.facade';

export interface VoucherDraft { voucher: Voucher; issue: boolean; }

@Component({
  selector: 'app-voucher-form',
  imports: [...MATERIAL_UI, Alert, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .line { display: grid; grid-template-columns: 1fr 130px auto; gap: .6rem; align-items: start; }
    .lines { display: grid; gap: .4rem; }
    .lbl { font-weight: 600; }
    .bad-hint { color: var(--bad); }`,
  template: `
    <app-modal [wide]="true" [heading]="(voucher() ? 'vouchers.edit' : 'vouchers.new') | t" (closed)="cancel.emit()">
      <form class="grid2" id="voucher-form" (submit)="$event.preventDefault()">
        <mat-form-field><mat-label>{{ 'vouchers.no' | t }}</mat-label>
          <input matInput [value]="no()" readonly dir="ltr" [placeholder]="'vouchers.autoNo' | t" /></mat-form-field>
        <mat-form-field><mat-label>{{ 'common.date' | t }}</mat-label>
          <input matInput [matDatepicker]="dp" [value]="dateObj()" (dateChange)="setDate($event.value)" />
          <mat-datepicker-toggle matIconSuffix [for]="dp" /><mat-datepicker #dp /></mat-form-field>
        <mat-form-field class="span2"><mat-label>{{ 'vouchers.order' | t }}</mat-label>
          <mat-select [value]="orderId()" (selectionChange)="orderId.set($event.value)">
            <mat-option value="">{{ 'vouchers.noOrder' | t }}</mat-option>
            @for (o of orderOpts(); track o.id) { <mat-option [value]="o.id">{{ orderNo(o) }} — {{ o.site }}</mat-option> }
          </mat-select></mat-form-field>
        @if (!can('stock.view')) { <app-alert kind="info" class="span2">{{ 'vouchers.noStock' | t }}</app-alert> }
        <div class="field span2"><span class="lbl">{{ 'vouchers.lines' | t }}</span>
          <div class="lines">
            @for (l of lines(); track l.key; let i = $index) {
              <div class="line">
                <mat-form-field>
                  <mat-label>{{ 'vouchers.item' | t }}</mat-label>
                  <mat-select [value]="l.itemId" (selectionChange)="setItem(i, $event.value)">
                    <mat-option value="">{{ 'vouchers.pickItem' | t }}</mat-option>
                    @for (k of stockOpts(); track k.id) { <mat-option [value]="k.id">{{ k.name }}</mat-option> }
                  </mat-select>
                  @if (avail(l.itemId); as a) {
                    <mat-hint [class.bad-hint]="l.qty > a.qty">{{ 'vouchers.available' | t: { n: i18n.number(a.qty), unit: a.unit } }}</mat-hint>
                  }
                </mat-form-field>
                <mat-form-field><mat-label>{{ 'common.qty' | t }}</mat-label>
                  <input matInput type="number" min="0" step="any" [value]="l.qty" (input)="setQty(i, +$any($event.target).value)" /></mat-form-field>
                <button matIconButton type="button" [attr.aria-label]="'vouchers.removeLine' | t" (click)="removeLine(i)"><mat-icon svgIcon="close" /></button>
              </div>
            }
            <div><button matButton="outlined" type="button" (click)="addLine()"><mat-icon svgIcon="plus" /> {{ 'vouchers.addLine' | t }}</button></div>
          </div></div>
        <mat-form-field class="span2"><mat-label>{{ 'common.notes' | t }}</mat-label>
          <input matInput [value]="note()" (input)="note.set($any($event.target).value)" /></mat-form-field>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() }}</app-alert> }
        @for (s of shortLines(); track s) { <app-alert kind="bad" class="span2">{{ s }}</app-alert> }
        @for (s of serverShort(); track s) { <app-alert kind="bad" class="span2">{{ s }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="outlined" type="button" (click)="submit(false)">{{ 'vouchers.saveDraft' | t }}</button>
        <button matButton="filled" type="button" (click)="submit(true)">{{ 'vouchers.saveIssue' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class VoucherForm implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly stock = inject(StockFacade);
  protected readonly can = permChecker();
  private readonly orders = inject(OrdersFacade);
  private readonly vouchers = inject(VouchersFacade);
  readonly voucher = input<Voucher | null>(null);
  /** the server's short list of a refused save+issue (http) */
  readonly serverShort = input<string[]>([]);
  readonly saved = output<VoucherDraft>();
  readonly cancel = output<void>();

  protected readonly no = signal('');
  protected readonly date = signal<IsoDate>(today());
  protected readonly orderId = signal('');
  protected readonly note = signal('');
  protected readonly lines = signal<(VoucherLine & { key: string })[]>([]);
  protected readonly stockOpts = computed(() => this.stock.items().filter((k) => k.active));
  protected readonly orderOpts = computed(() => {
    const cur = this.voucher()?.orderId;
    return this.orders.items().filter((o) => this.orders.active().includes(o) || o.id === cur);
  });
  private readonly msg = signal('');
  private readonly short = signal<string[]>([]);
  protected readonly error = this.msg.asReadonly();
  protected readonly shortLines = this.short.asReadonly();

  ngOnInit(): void {
    const v = this.voucher();
    void this.orders.ensure([v?.orderId]); // http: the voucher's own order may be outside the loaded working set
    // http: the server numbers a new voucher (ISS-NNNN) when it is created
    this.no.set(v?.no ?? (DATA_MODE === 'http' ? '' : this.vouchers.nextNo()));
    if (v) {
      this.date.set(v.date); this.orderId.set(v.orderId ?? ''); this.note.set(v.note ?? '');
      this.lines.set(v.lines.map((l) => ({ ...l, key: newId('l') })));
    } else this.addLine();
  }
  protected readonly dateObj = computed(() => { const [y, m, d] = this.date().split('-').map(Number); return y && m && d ? new Date(y, m - 1, d) : null; });
  protected setDate(d: Date | null): void {
    this.date.set((d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '') as IsoDate);
  }
  protected readonly orderNo = orderNo;
  protected avail(id: string) { return this.stock.byId(id); }
  protected addLine(): void { this.lines.update((l) => [...l, { itemId: '', qty: 0, key: newId('l') }]); }
  protected removeLine(i: number): void { this.lines.update((l) => l.filter((_, x) => x !== i)); }
  protected setItem(i: number, itemId: string): void { this.lines.update((l) => l.map((x, n) => (n === i ? { ...x, itemId } : x))); }
  protected setQty(i: number, qty: number): void { this.lines.update((l) => l.map((x, n) => (n === i ? { ...x, qty } : x))); }

  protected submit(issue: boolean): void {
    this.msg.set(''); this.short.set([]);
    const lines = normalizeLines(this.lines());
    if (!this.date()) { this.msg.set(this.i18n.t('vouchers.err.date')); return; }
    if (!lines.length) { this.msg.set(this.i18n.t('vouchers.err.lines')); return; }
    if (issue) {
      const sh = voucherShortages(lines, this.stock.items());
      if (sh.length) {
        this.msg.set(this.i18n.t('vouchers.err.short'));
        this.short.set(sh.map((s) => this.i18n.t('vouchers.shortLine', { name: this.stock.byId(s.itemId)?.name ?? s.itemId, need: s.need, have: s.have, short: s.short })));
        return;
      }
    }
    const v = this.voucher();
    this.saved.emit({
      issue,
      voucher: { ...v, id: v?.id ?? newId('v'), no: this.no(), orderId: this.orderId() || undefined, date: this.date(), lines, status: 'draft', note: this.note().trim() || undefined },
    });
  }
}
