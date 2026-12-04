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
  orderCustomer = (o: Order): string => this.customerName(o.customerId);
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
