import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { IsoDate, newId, today } from '../../../domain/shared/dates';
import { Voucher, VoucherLine } from '../../../domain/vouchers/voucher';
import { normalizeLines, voucherShortages } from '../../../domain/vouchers/voucher-rules';
import { Icon, Modal, TPipe } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { StockFacade } from '../stock/stock.facade';
import { VouchersFacade } from './vouchers.facade';

export interface VoucherDraft { voucher: Voucher; issue: boolean; }

@Component({
  selector: 'app-voucher-form',
  imports: [Modal, Icon, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .line { display: grid; grid-template-columns: 1fr 130px auto; gap: .6rem; align-items: start; }
    .line .hint { font-size: .8rem; color: var(--mut); margin-block-start: .2rem; }
    .line .hint.bad { color: var(--bad); }
    .lines { display: grid; gap: .8rem; }`,
  template: `
    <app-modal [wide]="true" [heading]="(voucher() ? 'vouchers.edit' : 'vouchers.new') | t" (closed)="cancel.emit()">
      <form class="grid2" id="voucher-form" (submit)="$event.preventDefault()">
        <label class="field">{{ 'vouchers.no' | t }}<input [value]="no()" readonly dir="ltr" /></label>
        <label class="field">{{ 'common.date' | t }}
          <input type="date" [value]="date()" (input)="date.set($any($event.target).value)" /></label>
        <label class="field span2">{{ 'vouchers.order' | t }}
          <select [value]="orderId()" (change)="orderId.set($any($event.target).value)">
            <option value="" [selected]="!orderId()">{{ 'vouchers.noOrder' | t }}</option>
            @for (o of orderOpts(); track o.id) { <option [value]="o.id" [selected]="o.id === orderId()">{{ o.id }} — {{ o.site }}</option> }
          </select></label>
        <div class="field span2"><span>{{ 'vouchers.lines' | t }}</span>
          <div class="lines">
            @for (l of lines(); track l.key; let i = $index) {
              <div class="line">
                <div>
                  <select [attr.aria-label]="'vouchers.item' | t" (change)="setItem(i, $any($event.target).value)">
                    <option value="" [selected]="!l.itemId">{{ 'vouchers.pickItem' | t }}</option>
                    @for (k of stockOpts(); track k.id) { <option [value]="k.id" [selected]="k.id === l.itemId">{{ k.name }}</option> }
                  </select>
                  @if (avail(l.itemId); as a) {
                    <div class="hint" [class.bad]="l.qty > a.qty">{{ 'vouchers.available' | t: { n: i18n.number(a.qty), unit: a.unit } }}</div>
                  }
                </div>
                <input type="number" min="0" step="any" [attr.aria-label]="'common.qty' | t" [value]="l.qty" (input)="setQty(i, +$any($event.target).value)" />
                <button class="icon-btn" type="button" [attr.aria-label]="'vouchers.removeLine' | t" (click)="removeLine(i)"><app-icon name="close" [size]="18" /></button>
              </div>
            }
            <div><button class="btn sm" type="button" (click)="addLine()"><app-icon name="plus" [size]="16" /> {{ 'vouchers.addLine' | t }}</button></div>
          </div></div>
        <label class="field span2">{{ 'common.notes' | t }}
          <input [value]="note()" (input)="note.set($any($event.target).value)" /></label>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
        @for (s of shortLines(); track s) { <p class="alert bad span2">{{ s }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn" type="button" (click)="submit(false)">{{ 'vouchers.saveDraft' | t }}</button>
        <button class="btn primary" type="button" (click)="submit(true)">{{ 'vouchers.saveIssue' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class VoucherForm implements OnInit {
  protected readonly i18n = inject(I18n);
  private readonly stock = inject(StockFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly vouchers = inject(VouchersFacade);
  readonly voucher = input<Voucher | null>(null);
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
    this.no.set(v?.no ?? this.vouchers.nextNo());
    if (v) {
      this.date.set(v.date); this.orderId.set(v.orderId ?? ''); this.note.set(v.note ?? '');
      this.lines.set(v.lines.map((l) => ({ ...l, key: newId('l') })));
    } else this.addLine();
  }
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
      voucher: { id: v?.id ?? newId('v'), no: this.no(), orderId: this.orderId() || undefined, date: this.date(), lines, status: 'draft', note: this.note().trim() || undefined },
    });
  }
}
