import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { FDatePipe, KwdPipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { Customer } from '../../../domain/customers/customer';
import { Order, customerStats, orderDue, orderNo, orderTotal, paymentState, statusKey } from '../../../domain/orders/order';
import { OrdersFacade } from '../orders/orders.facade';
import { PAY_KIND, STATUS_KIND } from '../orders/order-ui';
import { DATA_MODE } from '../../../data/data.config';
import { I18n } from '../../../core/i18n/i18n.service';
import { SendMessageService } from '../messages/send-message';
import { permChecker } from '../../../core/auth/can';
import { ProjectsFacade } from '../projects/projects.facade';
import { ContractorPanel } from '../projects/contractor-panel';
import { StatementPanel } from '../projects/statement-panel';
import { MESSAGES as PROJECT_MESSAGES } from '../projects/projects.i18n';

@Component({
  selector: 'app-customer-detail',
  imports: [Modal, TPipe, KwdPipe, FDatePipe, Pill, ContractorPanel, StatementPanel, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="customer().name" [wide]="true" (closed)="closed.emit()">
      <div sub class="row">
        <app-pill>{{ 'ctype.' + customer().type | t }}</app-pill>
        <app-pill [kind]="customer().status === 'active' ? 'ok' : 'neutral'">{{ 'common.' + customer().status | t }}</app-pill>
      </div>
      <mat-tab-group animationDuration="0" class="ctabs">
       <mat-tab [label]="'customers.tab.overview' | t">
      <dl class="kv">
        <dt>{{ 'common.phone' | t }}</dt><dd dir="ltr" class="start">{{ customer().phone }}</dd>
        @if (customer().email) { <dt>{{ 'common.email' | t }}</dt><dd dir="ltr" class="start">{{ customer().email }}</dd> }
        @if (customer().city) { <dt>{{ 'common.city' | t }}</dt><dd>{{ customer().city }}</dd> }
        <dt>{{ 'customers.detail.since' | t }}</dt><dd>{{ customer().createdAt | fdate }}</dd>
        @if (customer().notes) { <dt>{{ 'common.notes' | t }}</dt><dd>{{ customer().notes }}</dd> }
      </dl>
      <div class="kpis four">
        <mat-card appearance="outlined" class="kpi"><small>{{ 'customers.col.orders' | t }}</small><strong>{{ stats().orders }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'customers.col.total' | t }}</small><strong>{{ stats().total | kwd }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi"><small>{{ 'customers.col.paid' | t }}</small><strong>{{ stats().paid | kwd }}</strong></mat-card>
        <mat-card appearance="outlined" class="kpi accent"><small>{{ 'customers.col.outstanding' | t }}</small><strong [class.neg]="stats().outstanding > 0.0005">{{ stats().outstanding | kwd }}</strong></mat-card>
      </div>
      <div>
        <h2>{{ 'customers.detail.orders' | t }}</h2>
        @if (!mine().length) {
          <p class="muted">{{ 'customers.detail.noOrders' | t }}</p>
        } @else {
          <div class="tbl">
            <table mat-table [dataSource]="mine()">
              <ng-container matColumnDef="id"><th mat-header-cell *matHeaderCellDef class="mono">{{ 'orders.col.id' | t }}</th><td mat-cell *matCellDef="let o" class="mono"><b>{{ no(o) }}</b></td></ng-container>
              <ng-container matColumnDef="site"><th mat-header-cell *matHeaderCellDef>{{ 'orders.col.site' | t }}</th><td mat-cell *matCellDef="let o">{{ o.site }}</td></ng-container>
              <ng-container matColumnDef="due"><th mat-header-cell *matHeaderCellDef>{{ 'orders.col.due' | t }}</th><td mat-cell *matCellDef="let o">{{ o.dueDate | fdate }}</td></ng-container>
              <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>{{ 'common.status' | t }}</th><td mat-cell *matCellDef="let o"><app-pill [kind]="statusKind[key(o)]">{{ 'status.' + key(o) | t }}</app-pill></td></ng-container>
              <ng-container matColumnDef="pay"><th mat-header-cell *matHeaderCellDef>{{ 'orders.col.pay' | t }}</th><td mat-cell *matCellDef="let o"><app-pill [kind]="payKind[pay(o)]">{{ 'pay.' + pay(o) | t }}</app-pill></td></ng-container>
              <ng-container matColumnDef="total"><th mat-header-cell *matHeaderCellDef class="num">{{ 'orders.col.total' | t }}</th><td mat-cell *matCellDef="let o" class="num">{{ total(o) | kwd }}</td></ng-container>
              <ng-container matColumnDef="rem"><th mat-header-cell *matHeaderCellDef class="num">{{ 'orders.col.remaining' | t }}</th><td mat-cell *matCellDef="let o" class="num">{{ due(o) | kwd }}</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="cols"></tr>
              <tr mat-row *matRowDef="let o; columns: cols" class="click" tabindex="0" (click)="open(o.id)" (keydown.enter)="open(o.id)" [attr.aria-label]="'customers.detail.openOrder' | t"></tr>
            </table>
          </div>
        }
      </div>
       </mat-tab>
       @if (showContractor()) {
         <mat-tab [label]="'contractor.tab' | t"><ng-template matTabContent><app-contractor-panel [customerId]="customer().id" /></ng-template></mat-tab>
         <mat-tab [label]="'statement.tab' | t"><ng-template matTabContent><app-statement-panel [customerId]="customer().id" /></ng-template></mat-tab>
       }
      </mat-tab-group>
      <ng-container foot>
        @if (can('customers.delete')) { <button matButton="outlined" class="danger" type="button" (click)="remove.emit()">{{ 'common.delete' | t }}</button> }
        <span class="grow"></span>
        @if (http && can('customers.edit') && customer().phone) { <button matButton="outlined" type="button" (click)="write()"><mat-icon svgIcon="message" />{{ 'send.action' | t }}</button> }
        @if (http && can('customers.edit') && customer().email) { <button matButton="outlined" type="button" (click)="write('email')">{{ 'send.emailAction' | t }}</button> }
        @if (can('customers.edit')) { <button matButton="outlined" type="button" (click)="edit.emit()">{{ 'common.edit' | t }}</button> }
        <button matButton="filled" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class CustomerDetail {
  protected readonly can = permChecker();
  readonly customer = input.required<Customer>();
  readonly closed = output<void>();
  readonly edit = output<void>();
  readonly remove = output<void>();

  private readonly router = inject(Router);
  private readonly orders = inject(OrdersFacade);
  /** the contractor and statement tabs: every customer type but an individual, and only with the server */
  protected readonly showContractor = computed(() => this.projects.available && this.customer().type !== 'individual');
  private readonly projects = inject(ProjectsFacade);
  protected readonly cols = ['id', 'site', 'due', 'status', 'pay', 'total', 'rem'];
  protected readonly statusKind = STATUS_KIND;
  protected readonly payKind = PAY_KIND;
  /** the customer's newest orders: a targeted `GET /orders?customerId=` (one page), never the whole orders list */
  protected readonly mine = signal<Order[]>([]);
  protected readonly stats = computed(() => this.customer().stats ?? customerStats(this.mine(), this.customer().id));
  constructor() {
    inject(I18n).add(PROJECT_MESSAGES);
    effect(() => {
      const id = this.customer().id;
      untracked(() => { void this.orders.forCustomer(id).then((r) => { if (this.customer().id === id) this.mine.set(r); }, () => this.mine.set([])); });
    });
  }
  private readonly sendMessage = inject(SendMessageService);
  private readonly i18n = inject(I18n);
  /** the messages API exists only over http */
  protected readonly http = DATA_MODE === 'http';
  protected no = orderNo;
  protected total = orderTotal;
  protected due = orderDue;
  protected pay = paymentState;
  protected key = (o: Parameters<typeof statusKey>[0]) => statusKey(o);

  /** a free-text message (WhatsApp, or e-mail) through the `general` template (the server fills the company name) */
  protected async write(channel?: 'email'): Promise<void> {
    const c = this.customer();
    await this.sendMessage.open({
      templateCode: 'general', customerId: c.id, recipientLabel: c.name, textVar: 'text', vars: { customerName: c.name }, subjectType: 'customer', subjectId: c.id, ...(channel ? { channel } : {}),
    });
  }
  protected open(id: string): void { this.router.navigate(['/admin/orders'], { queryParams: { open: id } }); }
}
