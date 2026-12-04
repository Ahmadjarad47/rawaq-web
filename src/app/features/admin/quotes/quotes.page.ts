import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { ActivityFacade } from '../../../core/activity.facade';
import { Order, nextOrderId } from '../../../domain/orders/order';
import { Customer } from '../../../domain/customers/customer';
import { Quote, QUOTE_STATUSES, QuoteStatus } from '../../../domain/quotes/quote';
import { addDays, newId, today } from '../../../domain/shared/dates';
import { CustomersFacade } from '../customers/customers.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { QuotesFacade } from '../../site/quotes.facade';
import { Empty, FDatePipe, Icon, KwdPipe, Modal, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './quotes.i18n';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { specFromQuoteLine } from '../../../shared/three/door-spec';

const KIND: Record<QuoteStatus, PillKind> = { new: 'info', contacted: 'warn', converted: 'ok', lost: 'neutral' };

@Component({
  selector: 'app-quotes-page',
  imports: [Empty, FDatePipe, Icon, KwdPipe, Modal, PageHead, Pill, TPipe, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quotes.page.html',
})
export default class QuotesPage {
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(QuotesFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly activity = inject(ActivityFacade);
  private readonly toast = inject(Toast);

  protected readonly statuses = QUOTE_STATUSES;
  protected readonly tab = signal<QuoteStatus | 'all'>('all');
  protected readonly openId = signal<string | null>(null);
  protected readonly view3d = signal<Door3dRequest | null>(null);
  protected readonly list = computed(() => this.facade.items().filter((q) => this.tab() === 'all' || q.status === this.tab()));
  protected readonly selected = computed(() => this.facade.byId(this.openId() ?? undefined));
  protected readonly openValue = computed(() => this.facade.open().reduce((s, q) => s + q.total, 0));
  protected readonly convertedCount = computed(() => this.facade.items().filter((q) => q.status === 'converted').length);

  constructor() {
    inject(I18n).add(MESSAGES);
    registerDoor3dI18n();
    void this.facade.load(); void this.orders.load(); void this.customers.load();
  }
  protected kind = (s: QuoteStatus): PillKind => KIND[s];
  protected count = (t: QuoteStatus | 'all'): number => (t === 'all' ? this.facade.count() : this.facade.items().filter((q) => q.status === t).length);
  protected doors = (q: Quote): number => q.lines.reduce((s, l) => s + l.qty, 0);
  protected digits = (p: string): string => p.replace(/\D/g, '');
  protected accSum = (l: Quote['lines'][number]): number => l.accessories.reduce((s, a) => s + a.price, 0);

  protected show3d(q: Quote, l: Quote['lines'][number]): void {
    this.view3d.set({ spec: specFromQuoteLine(l), heading: this.i18n.pick(l.productName, l.productNameEn), subtitle: `${q.id} · ${q.customerName}` });
  }
  /** Escape/overlay closes only the top modal while the 3D viewer is open */
  protected closeDetail(): void { if (!this.view3d()) this.openId.set(null); }

  protected async setStatus(q: Quote, s: QuoteStatus): Promise<void> {
    await this.facade.setStatus(q.id, s);
    this.toast.show(this.i18n.t('common.saved'));
  }

  /** Finds (by phone) or creates the customer, then creates a pending order from the quote lines. */
  protected async convert(q: Quote): Promise<void> {
    if (!q.lines.length) return;
    let c = this.customers.items().find((x) => this.digits(x.phone) === this.digits(q.phone));
    if (!c) {
      const nc: Customer = { id: newId('c'), name: q.customerName, type: 'individual', phone: q.phone, email: q.email, city: q.city, status: 'active', createdAt: today() };
      c = await this.customers.save(nc);
    }
    const order: Order = {
      id: nextOrderId(this.orders.items()), customerId: c.id, site: q.city || '—', status: 'pending', stage: 0,
      createdAt: today(), dueDate: q.eta || addDays(today(), 14), payments: [], notes: `${q.id} — ${q.notes ?? ''}`.trim(),
      items: q.lines.map((l) => ({ productId: l.productId, qty: l.qty, unitPrice: +(l.unitPrice + this.accSum(l)).toFixed(3), color: l.color, width: l.width, height: l.height })),
    };
    await this.orders.save(order);
    await this.facade.setStatus(q.id, 'converted');
    await this.activity.log('order', `طلب جديد ${order.id} من عرض ${q.id}`, `New order ${order.id} from quote ${q.id}`);
    this.toast.show(this.i18n.t('quotes.converted', { id: order.id }));
    this.openId.set(null);
  }
}
