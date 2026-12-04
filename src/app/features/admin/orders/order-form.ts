import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { Icon, KwdPipe, Modal, TPipe } from '../../../shared/ui';
import { Order, OrderItem, applyDraft, buildOrder, draftTotal, validateDraft, DraftError } from '../../../domain/orders/order';
import { addDays, today } from '../../../domain/shared/dates';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { OrdersFacade } from './orders.facade';
import { OrderLookup, msg } from './order-ui';

const blank = (): OrderItem => ({ productId: '', qty: 1, unitPrice: 0 });

/** New / edit order modal. Pure rules live in domain/orders/order.ts. */
@Component({
  selector: 'app-order-form',
  imports: [Modal, TPipe, KwdPipe, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="(order() ? 'orders.form.editTitle' : 'orders.form.newTitle') | t" [wide]="true" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); submit()" id="order-form">
        <div class="grid2">
          <label class="field">{{ 'orders.form.customer' | t }}
            <select [value]="customerId()" (change)="customerId.set(val($event))">
              <option value="">{{ 'orders.form.pickCustomer' | t }}</option>
              @for (c of customers.items(); track c.id) { @if (c.status === 'active' || c.id === customerId()) { <option [value]="c.id" [selected]="c.id === customerId()">{{ c.name }}</option> } }
            </select>
          </label>
          <label class="field">{{ 'orders.form.site' | t }}
            <input type="text" [value]="site()" (input)="site.set(val($event))" />
          </label>
          <label class="field">{{ 'orders.form.due' | t }}
            <input type="date" [value]="dueDate()" (input)="dueDate.set(val($event))" />
          </label>
          <label class="field">{{ 'orders.form.notes' | t }}
            <input type="text" [value]="notes()" (input)="notes.set(val($event))" />
          </label>
        </div>

        <div>
          <h3>{{ 'orders.form.items' | t }}</h3>
          <div class="tbl">
            <table>
              <thead><tr>
                <th>{{ 'orders.form.product' | t }}</th><th>{{ 'orders.form.color' | t }}</th><th>{{ 'common.qty' | t }}</th>
                <th>{{ 'orders.form.unit' | t }}</th><th class="num">{{ 'orders.form.line' | t }}</th><th><span class="sr-only">{{ 'common.actions' | t }}</span></th>
              </tr></thead>
              <tbody>
                @for (l of lines(); track $index; let i = $index) {
                  <tr>
                    <td class="wrap">
                      <select [attr.aria-label]="'orders.form.product' | t" (change)="pickProduct(i, val($event))">
                        <option value="">{{ 'orders.form.pickProduct' | t }}</option>
                        @for (p of products.items(); track p.id) {
                          @if (p.active || p.id === l.productId) { <option [value]="p.id" [selected]="p.id === l.productId">{{ lookup.productName(p.id) }} ({{ 'type.' + p.type | t }})</option> }
                        }
                      </select>
                    </td>
                    <td>
                      <select [attr.aria-label]="'orders.form.color' | t" [disabled]="!l.productId" (change)="patch(i, { color: val($event) })">
                        @for (c of colorsOf(l.productId); track c) { <option [value]="c" [selected]="c === l.color">{{ 'color.' + c | t }}</option> }
                      </select>
                    </td>
                    <td class="qty"><input type="number" min="1" step="1" [value]="l.qty" [attr.aria-label]="'common.qty' | t" (input)="patch(i, { qty: +val($event) })" /></td>
                    <td class="price"><input type="number" min="0" step="0.001" [value]="l.unitPrice" [attr.aria-label]="'orders.form.unit' | t" (input)="patch(i, { unitPrice: +val($event) })" /></td>
                    <td class="num">{{ l.qty * l.unitPrice | kwd }}</td>
                    <td><button class="icon-btn" type="button" [attr.aria-label]="'orders.form.removeLine' | t" [disabled]="lines().length < 2" (click)="removeLine(i)"><app-icon name="close" [size]="16" /></button></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <div class="row" style="justify-content: space-between; margin-block-start: .8rem">
            <button class="btn sm" type="button" (click)="addLine()"><app-icon name="plus" [size]="14" />{{ 'orders.form.addLine' | t }}</button>
            <b>{{ 'orders.form.total' | t }}: {{ total() | kwd }}</b>
          </div>
        </div>

        @if (errors().length && tried()) {
          <p class="alert bad" role="alert">
            @for (e of errors(); track e) { <span class="blk">{{ 'orders.err.' + e | t }}</span> }
          </p>
        }
      </form>
      <ng-container foot>
        <button class="btn" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="order-form" [disabled]="saving()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
  styles: `
    .blk { display: block; }
    td.qty { inline-size: 90px; } td.price { inline-size: 130px; }
    td select, td input { min-inline-size: 90px; }
  `,
})
export class OrderForm implements OnInit {
  readonly order = input<Order>();
  readonly closed = output<void>();
  readonly saved = output<string>();

  protected readonly customers = inject(CustomersFacade);
  protected readonly products = inject(ProductsFacade);
  protected readonly lookup = inject(OrderLookup);
  private readonly orders = inject(OrdersFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);

  protected readonly customerId = signal('');
  protected readonly site = signal('');
  protected readonly dueDate = signal(addDays(today(), 21));
  protected readonly notes = signal('');
  protected readonly lines = signal<OrderItem[]>([blank()]);
  protected readonly tried = signal(false);
  protected readonly saving = signal(false);

  protected readonly total = computed(() => draftTotal(this.lines()));
  protected readonly errors = computed<DraftError[]>(() => validateDraft(this.draft()));

  constructor() {
    this.customers.load(); this.products.load(); this.orders.load();
  }

  ngOnInit(): void {
    const o = this.order();
    if (!o) return;
    this.customerId.set(o.customerId); this.site.set(o.site); this.dueDate.set(o.dueDate); this.notes.set(o.notes ?? '');
    this.lines.set(o.items.map((i) => ({ ...i })));
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected colorsOf(productId: string): string[] { return this.products.byId(productId)?.colors ?? []; }
  private draft() {
    return { customerId: this.customerId(), site: this.site(), dueDate: this.dueDate(), items: this.lines(), notes: this.notes() };
  }
  protected patch(i: number, p: Partial<OrderItem>): void { this.lines.update((l) => l.map((x, k) => (k === i ? { ...x, ...p } : x))); }
  protected addLine(): void { this.lines.update((l) => [...l, blank()]); }
  protected removeLine(i: number): void { this.lines.update((l) => (l.length > 1 ? l.filter((_, k) => k !== i) : l)); }
  protected pickProduct(i: number, id: string): void {
    const p = this.products.byId(id);
    this.patch(i, p ? { productId: id, unitPrice: p.price, color: p.colors[0], width: p.width, height: p.height } : { productId: '', unitPrice: 0, color: undefined });
  }

  protected async submit(): Promise<void> {
    this.tried.set(true);
    if (this.errors().length || this.saving()) return;
    this.saving.set(true);
    const existing = this.order();
    const o = existing ? applyDraft(existing, this.draft()) : buildOrder(this.draft(), this.orders.items());
    await this.orders.save(o);
    if (!existing) await this.activity.log('order', msg('ar', 'orders.log.new', { id: o.id }), msg('en', 'orders.log.new', { id: o.id }));
    this.toast.show(this.i18n.t(existing ? 'orders.updated' : 'orders.created', { id: o.id }));
    this.saving.set(false);
    this.saved.emit(o.id);
  }
}
