import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';

/** API problem codes of the order tracking part -> i18n keys (TRK_ERR_MESSAGES below) */
const KEYS: Record<string, string> = {
  'Tracking.NotFound': 'trk.err.notFound',
  'Tracking.Disabled': 'trk.err.disabled',
  'Tracking.OrderCancelled': 'trk.err.cancelled',
  'Tracking.NoRecipient': 'trk.err.noRecipient',
  'Tracking.TemplateInactive': 'trk.err.template',
  'Tracking.MessageTooLong': 'trk.err.tooLong',
  'Order.NotFound': 'trk.err.orderNotFound',
};

export function trackingErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (a.status === 412 || a.status === 428) return i18n.t('trk.err.stale');
  if (a.status === 429) return i18n.t('trk.err.rate');
  if (a.status === 403) return i18n.t('trk.err.forbidden');
  if (a.status === 0) return i18n.t('trk.err.network');
  return a.detail || a.title || i18n.t('trk.err.generic');
}

export const TRK_ERR_MESSAGES: Messages = {
  ar: {
    'trk.err.notFound': 'لم نجد طلباً بهذه البيانات', 'trk.err.disabled': 'رابط التتبّع موقوف لهذا الطلب. أنشئ رابطاً جديداً أولاً',
    'trk.err.cancelled': 'الطلب ملغى، لا تُرسل له رسائل تتبّع', 'trk.err.noRecipient': 'لا يوجد هاتف صالح للعميل لإرسال الرابط',
    'trk.err.template': 'قالب رسالة رابط التتبّع موقوف من شاشة القوالب', 'trk.err.tooLong': 'نص الرسالة أطول من المسموح بعد تعديل القالب',
    'trk.err.orderNotFound': 'الطلب غير موجود', 'trk.err.stale': 'تغيّر الطلب من مكان آخر. أُعيد تحميله، حاول مرة أخرى.',
    'trk.err.rate': 'محاولات كثيرة، جرّب بعد دقيقة', 'trk.err.forbidden': 'ليست لديك صلاحية لهذا الإجراء', 'trk.err.network': 'تعذّر الاتصال بالخادم',
    'trk.err.generic': 'حدث خطأ، حاول مرة أخرى',
  },
  en: {
    'trk.err.notFound': 'No order matches these details', 'trk.err.disabled': 'The tracking link of this order is switched off. Make a new link first',
    'trk.err.cancelled': 'The order is cancelled; no tracking messages are sent', 'trk.err.noRecipient': 'The customer has no valid phone to send the link to',
    'trk.err.template': 'The tracking link template is switched off in the templates screen', 'trk.err.tooLong': 'The message is too long after the template edit',
    'trk.err.orderNotFound': 'Order not found', 'trk.err.stale': 'The order changed elsewhere. It was reloaded, please try again.',
    'trk.err.rate': 'Too many attempts, try again in a minute', 'trk.err.forbidden': 'You do not have permission for this action', 'trk.err.network': 'Could not reach the server',
    'trk.err.generic': 'Something went wrong, please try again',
  },
};
