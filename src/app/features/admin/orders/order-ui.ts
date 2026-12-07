import { Injectable, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { PillKind } from '../../../shared/ui';
import { DOOR_COLORS } from '../../../domain/catalog/product';
import { COMMON } from '../../../i18n/common';
import { MESSAGES } from './orders.i18n';
import { Order, OrderStatusKey, PaymentState } from '../../../domain/orders/order';
import { CustomersFacade } from '../customers/customers.facade';
import { ProductsFacade } from '../catalog/products.facade';

export const STATUS_KIND: Record<OrderStatusKey, PillKind> = { pending: 'warn', in_progress: 'info', completed: 'ok', cancelled: 'neutral', overdue: 'bad' };
export const PAY_KIND: Record<PaymentState, PillKind> = { unpaid: 'bad', partial: 'warn', paid: 'ok' };

/** Name lookups shared by the orders, dashboard and customers screens. */
@Injectable({ providedIn: 'root' })
export class OrderLookup {
  private readonly i18n = inject(I18n);
  private readonly customers = inject(CustomersFacade);
  private readonly products = inject(ProductsFacade);
  load(): Promise<unknown> { return Promise.all([this.customers.load(), this.products.load()]); }
  customerName = (id: string): string => this.customers.byId(id)?.name ?? '—';
  /** the customers store first; the order's own (server) customer name when that customer is not loaded */
  orderCustomer = (o: Order): string => this.customers.byId(o.customerId)?.name ?? o.customerName ?? '—';
  productName(id: string): string {
    const p = this.products.byId(id);
    return p ? this.i18n.pick(p.name, p.nameEn) : '—';
  }
  colorHex(id?: string): string | undefined { return DOOR_COLORS.find((c) => c.id === id)?.hex; }
}

/** Message in a fixed language (activity entries are stored in both ar and en). */
export function msg(lang: 'ar' | 'en', key: string, params: Record<string, string | number> = {}): string {
  let s = MESSAGES[lang][key] ?? COMMON[lang][key] ?? key;
  for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

/** ISO 'YYYY-MM-DD' <-> Date by local components (no timezone shift), for the Material datepicker */
export const dateOf = (iso: string): Date | null => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
export const isoOfDate = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
