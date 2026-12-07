import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';

/** API problem codes (`Area.Reason`) of CRM + quotes -> i18n keys (CRM_ERR_MESSAGES below) */
const KEYS: Record<string, string> = {
  'Customer.TypeUnknown': 'crm.err.typeUnknown',
  'Customer.TypeInactive': 'crm.err.typeInactive',
  'Customer.NotFound': 'crm.err.notFound',
  'Contact.NotFound': 'crm.err.notFound',
  'Quote.NotFound': 'crm.err.notFound',
  'Quote.InvalidTransition': 'crm.err.transition',
  'Quote.UseConvert': 'crm.err.useConvert',
  'Quote.CannotDelete': 'crm.err.cannotDelete',
  'Quote.AlreadyConverted': 'crm.err.converted',
  'Quote.NoLines': 'crm.err.noLines',
  'Quote.ProductMissing': 'crm.err.productMissing',
  'Quote.ProductUnavailable': 'crm.err.productUnavailable',
  'Quote.ColorNotOffered': 'crm.err.colorNotOffered',
  'Quote.AccessoryNotAllowed': 'crm.err.accessoryNotAllowed',
  'Quote.LinesForSource': 'crm.err.linesForSource',
  'Quote.CustomerInvalid': 'crm.err.customerInvalid',
  'Request.TooLarge': 'crm.err.tooLarge',
  'Concurrency.Stale': 'crm.err.stale',
  'RateLimit.Exceeded': 'crm.err.rate',
  'Network.Unreachable': 'crm.err.network',
};

export const isStaleError = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.code === 'Concurrency.Stale'; };

/** `usage:[{source,n}]` of a 409 `Customer.InUse` */
export const usageCount = (e: unknown, source = 'orders'): number => {
  const a = ApiError.from(e);
  const u = (a.body as { usage?: { source: string; n: number }[] } | undefined)?.usage;
  return Array.isArray(u) ? u.filter((x) => x.source === source).reduce((s, x) => s + x.n, 0) : 0;
};

/** the per-field messages of a 400 problem+json (`errors: { "lines[0].width": ["..."] }`), in field order */
export const validationMessages = (e: unknown): string[] => {
  const a = ApiError.from(e);
  const errs = a.status === 400 ? (a.body as { errors?: Record<string, unknown> } | undefined)?.errors : undefined;
  if (!errs || typeof errs !== 'object') return [];
  return Object.values(errs).flatMap((v) => (Array.isArray(v) ? v.map(String) : typeof v === 'string' ? [v] : []));
};

/** user-facing text of an API failure: known codes get our (ar/en) words, 400s show the server's per-field messages, the rest falls back to the server detail */
export function crmErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  if (a.code === 'Customer.InUse') return i18n.t('crm.err.inUse', { n: usageCount(e) });
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (a.status === 412) return i18n.t('crm.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('crm.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const CRM_ERR_MESSAGES: Messages = {
  ar: {
    'crm.err.typeUnknown': 'نوع العميل غير موجود', 'crm.err.typeInactive': 'نوع العميل معطّل، اختر نوعًا نشطًا',
    'crm.err.inUse': 'لا يمكن حذف هذا العميل لأن لديه {n} طلب. يمكنك تعطيله بدلاً من ذلك.',
    'crm.err.notFound': 'العنصر غير موجود (ربما حُذف)', 'crm.err.stale': 'تم تعديل هذا السجل من مكان آخر. أُعيد تحميل البيانات، حاول مرة أخرى.',
    'crm.err.forbidden': 'ليست لديك صلاحية لهذا الإجراء', 'crm.err.network': 'تعذّر الاتصال بالخادم', 'crm.err.generic': 'حدث خطأ غير متوقع',
    'crm.err.rate': 'محاولات كثيرة، انتظر قليلًا ثم حاول مرة أخرى',
    'crm.err.transition': 'لا يمكن تغيير الحالة بهذا الشكل', 'crm.err.useConvert': 'استخدم «تحويل إلى طلب» لتحويل العرض',
    'crm.err.cannotDelete': 'لا يمكن حذف هذا العرض (الجديد أو المفقود غير المحوّل فقط)', 'crm.err.converted': 'هذا العرض تحوّل إلى طلب بالفعل',
    'crm.err.noLines': 'لا توجد بنود في العرض للتحويل', 'crm.err.productMissing': 'أحد منتجات العرض لم يعد موجودًا',
    'crm.err.productUnavailable': 'أحد المنتجات لم يعد متاحًا، اختر موديلًا آخر',
    'crm.err.colorNotOffered': 'اللون المختار غير متوفر لهذا الموديل، اختر لونًا آخر',
    'crm.err.accessoryNotAllowed': 'أحد الإكسسوارات غير متاح لهذا الموديل، راجع الاختيار وحاول مرة أخرى',
    'crm.err.linesForSource': 'بنود الطلب غير صحيحة', 'crm.err.customerInvalid': 'بيانات العميل غير صحيحة', 'crm.err.tooLarge': 'حجم الطلب كبير جدًا',
    'quotes.err.convertMissing': 'التحويل إلى طلب غير متاح على الخادم بعد',
  },
  en: {
    'crm.err.typeUnknown': 'Unknown customer type', 'crm.err.typeInactive': 'This customer type is inactive, pick an active one',
    'crm.err.inUse': 'This customer cannot be deleted: they have {n} orders. Deactivate them instead.',
    'crm.err.notFound': 'Not found (it may have been deleted)', 'crm.err.stale': 'This record was changed elsewhere. The data was reloaded, please try again.',
    'crm.err.forbidden': 'You do not have permission for this action', 'crm.err.network': 'Could not reach the server', 'crm.err.generic': 'Something went wrong',
    'crm.err.rate': 'Too many attempts, wait a moment and try again',
    'crm.err.transition': 'This status change is not allowed', 'crm.err.useConvert': 'Use "Convert to order" to convert the quote',
    'crm.err.cannotDelete': 'This quote cannot be deleted (only new or lost quotes that were not converted)', 'crm.err.converted': 'This quote was already converted to an order',
    'crm.err.noLines': 'The quote has no items to convert', 'crm.err.productMissing': 'A product of this quote no longer exists',
    'crm.err.productUnavailable': 'A product is no longer available, pick another model',
    'crm.err.colorNotOffered': 'The chosen colour is not offered for this model, pick another colour',
    'crm.err.accessoryNotAllowed': 'An accessory is not available for this model, review your choice and try again',
    'crm.err.linesForSource': 'The request items are invalid', 'crm.err.customerInvalid': 'The customer details are invalid', 'crm.err.tooLarge': 'The request is too large',
    'quotes.err.convertMissing': 'Converting to an order is not available on the server yet',
  },
};
