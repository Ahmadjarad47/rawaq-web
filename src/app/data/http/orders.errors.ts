import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';

/** API problem codes of the orders module -> i18n keys (ORDER_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'Order.NotFound': 'orders.err.notFound',
  'Order.Cancelled': 'orders.err.cancelled',
  'Order.AlreadyCancelled': 'orders.err.alreadyCancelled',
  'Order.NotCancelled': 'orders.err.notCancelled',
  'Order.PaymentOnCancelled': 'orders.pay.cancelled',
  'Order.HasPayments': 'orders.err.hasPayments',
  'Order.CustomerNotFound': 'orders.err.customerNotFound',
  'Order.CustomerInactive': 'orders.err.customerInactive',
  'Order.ProductNotFound': 'orders.err.productNotFound',
  'Order.ProductInactive': 'orders.err.productInactive',
  'Order.ColorNotOffered': 'orders.err.colorNotOffered',
  'Order.DueBeforeOrderDate': 'orders.err.dueBefore',
  'Order.ItemNotFound': 'orders.err.itemNotFound',
  'Order.TotalBelowPaid': 'orders.err.totalBelowPaid',
  'Order.PaymentNotFound': 'orders.err.paymentNotFound',
  'Order.PaymentInFuture': 'orders.err.paymentFuture',
  'Concurrency.Stale': 'orders.err.stale',
  'RateLimit.Exceeded': 'crm.err.rate',
  'Network.Unreachable': 'crm.err.network',
};

export const isOrderStale = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.code === 'Concurrency.Stale'; };

/** the `max` the API reports on a 422 `Order.PaymentExceedsDue` (problem body `max`) */
export function paymentMax(e: unknown): number | undefined {
  const b = ApiError.from(e).body as { max?: unknown; extensions?: { max?: unknown } } | undefined;
  const m = b?.max ?? b?.extensions?.max;
  if (typeof m === 'number') return m;
  if (typeof m === 'string' && m.trim() !== '' && Number.isFinite(+m)) return +m;
  return undefined;
}
/** the total of `usage:[{source,n}]` of a 409 `Order.InUse` */
export function orderUsage(e: unknown): number {
  const u = (ApiError.from(e).body as { usage?: { n: number }[] } | undefined)?.usage;
  return Array.isArray(u) ? u.reduce((s, x) => s + (x.n || 0), 0) : 0;
}

/** user-facing text of an order failure: known codes get our (ar/en) words, 400s the server's per-field messages, the rest the server detail */
export function orderErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  if (a.code === 'Order.PaymentExceedsDue') {
    const m = paymentMax(e);
    return m === undefined ? i18n.t('orders.err.exceedsNoMax') : i18n.t('orders.err.exceeds', { max: i18n.money(m) });
  }
  if (a.code === 'Order.InUse') return i18n.t('orders.err.inUse', { n: orderUsage(e) });
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (isOrderStale(e)) return i18n.t('orders.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('orders.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const ORDER_ERR_MESSAGES: Messages = {
  ar: {
    'orders.err.notFound': 'الطلب غير موجود (ربما حُذف)', 'orders.err.stale': 'تم تعديل هذا الطلب من مكان آخر. أُعيد تحميل البيانات، حاول مرة أخرى.',
    'orders.err.cancelled': 'الطلب ملغي: أعد فتحه أولاً', 'orders.err.alreadyCancelled': 'الطلب ملغي بالفعل', 'orders.err.notCancelled': 'الطلب غير ملغي',
    'orders.err.hasPayments': 'لا يمكن حذف طلب عليه دفعات: احذف الدفعات أولاً أو ألغِ الطلب',
    'orders.err.inUse': 'لا يمكن حذف هذا الطلب لأنه مرتبط بـ {n} سجل (سندات أو فحوصات). يمكنك إلغاؤه بدلاً من ذلك.',
    'orders.err.customerNotFound': 'العميل غير موجود', 'orders.err.customerInactive': 'العميل معطّل: اختر عميلاً نشطاً',
    'orders.err.productNotFound': 'أحد المنتجات غير موجود', 'orders.err.productInactive': 'أحد المنتجات معطّل: اختر منتجاً نشطاً',
    'orders.err.colorNotOffered': 'اللون المختار غير متوفر لهذا الموديل', 'orders.err.dueBefore': 'تاريخ التسليم لا يمكن أن يسبق تاريخ الطلب',
    'orders.err.itemNotFound': 'أحد بنود الطلب لم يعد موجوداً: أعد فتح الطلب', 'orders.err.totalBelowPaid': 'إجمالي الطلب لا يمكن أن يقل عن المدفوع',
    'orders.err.paymentNotFound': 'الدفعة غير موجودة', 'orders.err.paymentFuture': 'تاريخ الدفعة لا يمكن أن يكون في المستقبل',
    'orders.err.exceedsNoMax': 'المبلغ أكبر من المتبقي', 'orders.err.exceeds': 'المبلغ أكبر من المتبقي ({max})',
  },
  en: {
    'orders.err.notFound': 'Order not found (it may have been deleted)', 'orders.err.stale': 'This order was changed elsewhere. The data was reloaded, please try again.',
    'orders.err.cancelled': 'The order is cancelled: reopen it first', 'orders.err.alreadyCancelled': 'The order is already cancelled', 'orders.err.notCancelled': 'The order is not cancelled',
    'orders.err.hasPayments': 'An order with payments cannot be deleted: remove the payments first or cancel the order',
    'orders.err.inUse': 'This order cannot be deleted: it is referenced by {n} records (vouchers or inspections). Cancel it instead.',
    'orders.err.customerNotFound': 'Customer not found', 'orders.err.customerInactive': 'The customer is inactive: pick an active one',
    'orders.err.productNotFound': 'A product was not found', 'orders.err.productInactive': 'A product is inactive: pick an active one',
    'orders.err.colorNotOffered': 'The chosen colour is not offered for this model', 'orders.err.dueBefore': 'The delivery date cannot be before the order date',
    'orders.err.itemNotFound': 'An order line no longer exists: reopen the order', 'orders.err.totalBelowPaid': 'The order total cannot be less than what was paid',
    'orders.err.paymentNotFound': 'Payment not found', 'orders.err.paymentFuture': 'The payment date cannot be in the future',
    'orders.err.exceedsNoMax': 'Amount exceeds the remaining balance', 'orders.err.exceeds': 'Amount exceeds the remaining balance ({max})',
  },
};
