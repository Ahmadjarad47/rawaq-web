import { MarginBadge } from '../accounting/margin-badge';
import { ChangeDetectionStrategy, Component, ViewEncapsulation, computed, inject, input, output, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { documentErrorText } from '../../../data/http/document.service';
import { Alert, Confirm, FDatePipe, KwdPipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import {
  Order, OrderItem, Payment, STAGES, checkPayment, orderDue, orderNo, orderPaid, orderTotal, paymentState, statusKey,
} from '../../../domain/orders/order';
import { today } from '../../../domain/shared/dates';
import { OrdersFacade } from './orders.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, orderItemSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { MESSAGES as PROJECT_MESSAGES } from '../projects/projects.i18n';
import { OrderLookup, PAY_KIND, STATUS_KIND, dateOf, isoOfDate, msg } from './order-ui';
import { permChecker } from '../../../core/auth/can';
import { OrderDoors } from '../aftersales/order-doors';
import { OrderReview } from '../aftersales/order-review';
import { OrderTrackingSection } from '../tracking/order-tracking';
import { StageMessageData, StageMessageDialog } from '../tracking/stage-message-dialog';
import { DATA_MODE } from '../../../data/data.config';
import { TrackingApi } from '../../../data/http/tracking.api';
import { Attachments } from '../shared/attachments/attachments';

type Method = 'cash' | 'knet' | 'transfer' | 'cheque';

@Component({
  selector: 'app-order-detail',
  imports: [Alert, Modal, TPipe, KwdPipe, FDatePipe, Pill, Door3dModal, OrderDoors, OrderReview, OrderTrackingSection, Attachments, RouterLink, MarginBadge, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './order-detail.html',
  styleUrl: './order-detail.scss',
})
export class OrderDetail {
  protected readonly can = permChecker();
  readonly order = input.required<Order>();
  readonly closed = output<void>();
  readonly edit = output<void>();

  protected readonly i18n = inject(I18n);
  protected readonly lookup = inject(OrderLookup);
  private readonly facade = inject(OrdersFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  private readonly products = inject(ProductsFacade);
  private readonly dialog = inject(MatDialog);
  private readonly tracking = DATA_MODE === 'http' ? inject(TrackingApi) : null;

  constructor() { registerDoor3dI18n(); this.i18n.add(PROJECT_MESSAGES); }

  protected readonly stages = STAGES;
  protected readonly statusKind = STATUS_KIND;
  protected readonly payKind = PAY_KIND;
  protected readonly methods: Method[] = ['cash', 'knet', 'transfer', 'cheque'];

  protected readonly no = computed(() => orderNo(this.order()));
  protected readonly total = computed(() => orderTotal(this.order()));
  protected readonly paid = computed(() => orderPaid(this.order()));
  protected readonly remaining = computed(() => orderDue(this.order()));
  protected readonly key = computed(() => statusKey(this.order()));
  protected readonly pay = computed(() => paymentState(this.order()));
  protected readonly cancelled = computed(() => this.order().status === 'cancelled');
  /** the customers store may not hold the customer (http: the order carries the name) */
  protected readonly customer = computed(() => { const o = this.order(); const n = this.lookup.customerName(o.customerId); return n === '—' && o.customerName ? o.customerName : n; });
  protected readonly busy = signal(false);

  protected readonly amount = signal('');
  protected readonly method = signal<Method>('cash');
  protected readonly paidOn = signal(today());
  protected readonly itemCols = ['product', 'color', 'qty', 'unit', 'line', 'view'];
  protected readonly paidOnDate = computed(() => dateOf(this.paidOn()));
  protected readonly error = signal<string | null>(null);
  /** the invoice PDF is being fetched / the id of the payment whose receipt is */
  protected readonly pdfBusy = signal(false);
  protected readonly receiptBusy = signal<string | null>(null);
  protected readonly view3d = signal<Door3dRequest | null>(null);

  /** open the 3D viewer for one order line (colour swatches limited to the product's colours) */
  protected show3d(it: OrderItem): void {
    const p = this.products.byId(it.productId);
    if (!p) return;
    this.view3d.set({
      spec: orderItemSpec(it, p), heading: this.lookup.productName(it.productId),
      subtitle: `${this.no()} · ${this.customer()}`, colors: p.colors,
    });
  }
  protected hasProduct(it: OrderItem): boolean { return !!this.products.byId(it.productId); }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeDetail(): void { if (!this.view3d()) this.closed.emit(); }

  /** the invoice can be issued once: no number yet, order not cancelled, accounting.create */
  protected canIssue(): boolean { return !this.order().invoiceNo && !this.cancelled() && this.can('accounting.create'); }

  protected isoOf = isoOfDate;
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  /** runs one command; an API failure becomes a toast (and the facade already reloaded on a stale/conflicting write) */
  private async run(fn: () => Promise<unknown>, onError?: (e: unknown) => void): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try { await fn(); return true; } catch (e) { if (onError) onError(e); else this.toast.show(this.facade.errorText(e)); return false; } finally { this.busy.set(false); }
  }

  protected async setStage(i: number): Promise<void> {
    const o = this.order();
    if (this.cancelled() || i === o.stage || this.busy()) return;
    const notify = await this.askToNotify(o, i);
    if (notify === 'stop' || !(await this.run(() => this.facade.setStage(o, i, notify)))) return;
    const key = STAGES[i];
    const no = orderNo(o);
    await this.activity.log('stage', msg('ar', 'orders.log.stage', { id: no, stage: msg('ar', 'stage.' + key) }), msg('en', 'orders.log.stage', { id: no, stage: msg('en', 'stage.' + key) }));
    this.toast.show(this.i18n.t('common.saved'));
  }

  /** a step forward that has a customer message asks first; `undefined` = nothing to ask (the server decides), 'stop' = the user closed the dialog or the preview failed */
  private async askToNotify(o: Order, stage: number): Promise<boolean | undefined | 'stop'> {
    if (!this.tracking || stage < o.stage) return undefined;
    let data: StageMessageData | null = null;
    if (!(await this.run(async () => { data = { stageName: this.i18n.t('stage.' + STAGES[stage]), preview: await this.tracking!.stageMessage(o.id, stage) }; }))) return 'stop';
    if (data!.preview.status !== 'ready') return undefined;
    const ref = this.dialog.open<StageMessageDialog, StageMessageData, boolean | undefined>(StageMessageDialog, {
      data: data!, width: '680px', maxWidth: '96vw', maxHeight: '96vh', panelClass: ['rq-dialog', 'rq-dialog-md'], autoFocus: 'dialog',
    });
    return (await new Promise<boolean | undefined>((r) => ref.afterClosed().subscribe(r))) ?? 'stop';
  }

  protected fillRest(): void { this.amount.set(this.remaining().toFixed(3)); this.error.set(null); }

  protected async submitPayment(): Promise<void> {
    const o = this.order();
    const amt = parseFloat(this.amount());
    const r = checkPayment(o, amt);
    if (r !== 'ok') {
      this.error.set(this.i18n.t('orders.pay.' + r, { max: this.i18n.money(orderDue(o)) }));
      return;
    }
    this.error.set(null);
    const ok = await this.run(() => this.facade.addPayment(o, { amount: Math.round(amt * 1000) / 1000, date: this.paidOn() || today(), method: this.method() }), (e) => this.error.set(this.facade.errorText(e)));
    if (!ok) return;
    const no = orderNo(o);
    await this.activity.log('payment', msg('ar', 'orders.log.pay', { id: no, amount: this.moneyAr(amt) }), msg('en', 'orders.log.pay', { id: no, amount: this.moneyEn(amt) }));
    this.amount.set('');
    this.toast.show(this.i18n.t('orders.pay.added'));
  }
  private moneyAr(n: number): string { return `${n.toFixed(3)} ${msg('ar', 'common.kwd')}`; }
  private moneyEn(n: number): string { return `${n.toFixed(3)} ${msg('en', 'common.kwd')}`; }

  /** by the payment's server id (http) or identity (mock) */
  protected async dropPayment(p: Payment): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('orders.detail.removePaymentConfirm')))) return;
    await this.run(() => this.facade.removePayment(this.order(), p));
  }

  protected async toggleCancel(): Promise<void> {
    const o = this.order();
    if (o.status === 'cancelled') { await this.run(() => this.facade.reopen(o)); return; }
    if (!(await this.confirm.ask(this.i18n.t('orders.detail.cancelConfirm')))) return;
    await this.run(() => this.facade.cancel(o));
  }

  protected async remove(): Promise<void> {
    const o = this.order();
    if (!(await this.confirm.ask(this.i18n.t('orders.detail.deleteConfirm')))) return;
    if (!(await this.run(() => this.facade.remove(o.id)))) return;
    this.toast.show(this.i18n.t('common.deleted'));
    this.closed.emit();
  }

  /** fixes the official invoice number (confirmed first: it cannot be undone), then the order shows it */
  protected async issueInvoice(): Promise<void> {
    const o = this.order();
    if (!(await this.confirm.ask(this.i18n.t('orders.doc.issueConfirm', { no: this.no() })))) return;
    let issued: Order | undefined;
    if (!(await this.run(async () => { issued = await this.facade.issueInvoice(o); }))) return;
    this.toast.show(this.i18n.t('orders.doc.issued', { no: issued?.invoiceNo ?? '' }));
  }

  /** the invoice (a proforma before it is issued) as a PDF in a new tab (the download when the browser blocks the tab) */
  protected async openInvoice(): Promise<void> {
    if (this.pdfBusy()) return;
    this.pdfBusy.set(true);
    try { await this.reportOpened(this.facade.invoicePdf(this.order())); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.pdfBusy.set(false); }
  }
  protected async openReceipt(p: Payment): Promise<void> {
    if (this.receiptBusy() !== null) return;
    this.receiptBusy.set(p.id ?? '');
    try { await this.reportOpened(this.facade.receiptPdf(this.order(), p)); } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.receiptBusy.set(null); }
  }
  private async reportOpened(opening: Promise<'opened' | 'downloaded'>): Promise<void> {
    if ((await opening) === 'downloaded') this.toast.show(this.i18n.t('documents.popupBlocked'), 4000);
  }
}
