import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Router } from '@angular/router';
import { FDatePipe, KwdPipe, Modal, Pill, TPipe } from '../../../shared/ui';
import { Customer } from '../../../domain/customers/customer';
import { customerStats, orderDue, orderTotal, paymentState, statusKey } from '../../../domain/orders/order';
import { OrdersFacade } from '../orders/orders.facade';
import { PAY_KIND, STATUS_KIND } from '../orders/order-ui';

@Component({
  selector: 'app-customer-detail',
  imports: [Modal, TPipe, KwdPipe, FDatePipe, Pill],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="customer().name" [wide]="true" (closed)="closed.emit()">
      <div sub class="row">
        <app-pill>{{ 'ctype.' + customer().type | t }}</app-pill>
        <app-pill [kind]="customer().status === 'active' ? 'ok' : 'neutral'">{{ 'common.' + customer().status | t }}</app-pill>
      </div>
      <dl class="kv">
        <dt>{{ 'common.phone' | t }}</dt><dd dir="ltr" class="start">{{ customer().phone }}</dd>
        @if (customer().email) { <dt>{{ 'common.email' | t }}</dt><dd dir="ltr" class="start">{{ customer().email }}</dd> }
        @if (customer().city) { <dt>{{ 'common.city' | t }}</dt><dd>{{ customer().city }}</dd> }
        <dt>{{ 'customers.detail.since' | t }}</dt><dd>{{ customer().createdAt | fdate }}</dd>
        @if (customer().notes) { <dt>{{ 'common.notes' | t }}</dt><dd>{{ customer().notes }}</dd> }
      </dl>
      <div class="kpis four">
        <div class="kpi"><small>{{ 'customers.col.orders' | t }}</small><strong>{{ stats().orders }}</strong></div>
        <div class="kpi"><small>{{ 'customers.col.total' | t }}</small><strong>{{ stats().total | kwd }}</strong></div>
        <div class="kpi"><small>{{ 'customers.col.paid' | t }}</small><strong>{{ stats().paid | kwd }}</strong></div>
        <div class="kpi accent"><small>{{ 'customers.col.outstanding' | t }}</small><strong [class.neg]="stats().outstanding > 0.0005">{{ stats().outstanding | kwd }}</strong></div>
      </div>
      <div>
        <h2>{{ 'customers.detail.orders' | t }}</h2>
        @if (!mine().length) {
          <p class="muted">{{ 'customers.detail.noOrders' | t }}</p>
        } @else {
          <div class="tbl">
            <table>
              <thead><tr><th>{{ 'orders.col.id' | t }}</th><th>{{ 'orders.col.site' | t }}</th><th>{{ 'orders.col.due' | t }}</th><th>{{ 'common.status' | t }}</th><th>{{ 'orders.col.pay' | t }}</th><th class="num">{{ 'orders.col.total' | t }}</th><th class="num">{{ 'orders.col.remaining' | t }}</th></tr></thead>
              <tbody>
                @for (o of mine(); track o.id) {
                  <tr class="click" tabindex="0" (click)="open(o.id)" (keydown.enter)="open(o.id)" [attr.aria-label]="'customers.detail.openOrder' | t">
                    <td class="mono"><b>{{ o.id }}</b></td><td>{{ o.site }}</td><td>{{ o.dueDate | fdate }}</td>
                    <td><app-pill [kind]="statusKind[key(o)]">{{ 'status.' + key(o) | t }}</app-pill></td>
                    <td><app-pill [kind]="payKind[pay(o)]">{{ 'pay.' + pay(o) | t }}</app-pill></td>
                    <td class="num">{{ total(o) | kwd }}</td><td class="num">{{ due(o) | kwd }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
      <ng-container foot>
        <button class="btn danger" type="button" (click)="remove.emit()">{{ 'common.delete' | t }}</button>
        <span class="grow"></span>
        <button class="btn" type="button" (click)="edit.emit()">{{ 'common.edit' | t }}</button>
        <button class="btn primary" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class CustomerDetail {
  readonly customer = input.required<Customer>();
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  private readonly router = inject(Router);
  private readonly orders = inject(OrdersFacade);
  protected readonly statusKind = STATUS_KIND;
  protected readonly payKind = PAY_KIND;
  protected readonly mine = computed(() => this.orders.items().filter((o) => o.customerId === this.customer().id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  protected readonly stats = computed(() => customerStats(this.orders.items(), this.customer().id));
  protected total = orderTotal;
  protected due = orderDue;
  protected pay = paymentState;
  protected key = (o: Parameters<typeof statusKey>[0]) => statusKey(o);

  protected open(id: string): void { this.router.navigate(['/admin/orders'], { queryParams: { open: id } }); }
}
