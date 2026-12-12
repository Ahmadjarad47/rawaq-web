import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';

/** API problem codes of the reviews part -> i18n keys (RV_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'Review.NotFound': 'rv.err.notFound',
  'Review.Invalid': 'rv.err.invalid',
  'Review.AlreadySubmitted': 'rv.err.already',
  'Review.Expired': 'rv.err.expired',
  'Review.NoConsent': 'rv.err.noConsent',
  'Review.InvalidTransition': 'rv.err.transition',
  'Review.NoteTooLong': 'rv.err.note',
  'Review.OrderNotInstalled': 'rv.err.notInstalled',
  'Review.TooManyRequests': 'rv.err.tooMany',
  'Review.NoRecipient': 'rv.err.noRecipient',
  'Order.NotFound': 'rv.err.orderNotFound',
  'Settings.ReviewsInvalid': 'rv.err.settings',
  'Concurrency.Stale': 'rv.err.stale',
  'Concurrency.PreconditionRequired': 'rv.err.stale',
};

/** a stale version or a state that moved elsewhere (412/428/409/404): the caller re-reads the record */
export const isReviewConflict = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.status === 409 || a.status === 404; };

export function reviewErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (a.status === 412 || a.status === 428) return i18n.t('rv.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('rv.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const RV_ERR_MESSAGES: Messages = {
  ar: {
    'rv.err.notFound': 'التقييم غير موجود', 'rv.err.invalid': 'التقييم من 1 إلى 5 نجوم، والتعليق حتى 1000 حرف، والاسم حتى 60 حرفاً',
    'rv.err.already': 'تم إرسال التقييم من قبل', 'rv.err.expired': 'انتهت صلاحية رابط التقييم', 'rv.err.noConsent': 'لا يمكن نشر تقييم لم يوافق صاحبه على نشره',
    'rv.err.transition': 'لا يمكن تنفيذ هذا الإجراء على التقييم بحالته الحالية', 'rv.err.note': 'الملاحظة الداخلية حتى 300 حرف',
    'rv.err.notInstalled': 'لا يمكن طلب تقييم إلا لطلب مركّب وغير ملغى', 'rv.err.tooMany': 'وصل طلب التقييم إلى الحد الأقصى (3 رسائل)',
    'rv.err.noRecipient': 'لا يوجد هاتف صالح للعميل لإرسال رابط التقييم', 'rv.err.orderNotFound': 'الطلب غير موجود',
    'rv.err.settings': 'التأخير من 0 إلى 14 يوماً، وصلاحية الرابط من 7 إلى 180 يوماً، ورابط Google يبدأ بـ https://',
    'rv.err.stale': 'تم تعديل هذا السجل من مكان آخر. أُعيد تحميله، حاول مرة أخرى.',
  },
  en: {
    'rv.err.notFound': 'Review not found', 'rv.err.invalid': 'The rating is 1 to 5 stars, the comment up to 1000 characters and the name up to 60',
    'rv.err.already': 'This review was already submitted', 'rv.err.expired': 'The review link has expired', 'rv.err.noConsent': 'A review cannot be published without its author’s consent',
    'rv.err.transition': 'This action is not possible for the review in its current state', 'rv.err.note': 'The internal note is up to 300 characters',
    'rv.err.notInstalled': 'A review can only be requested for an installed order that is not cancelled', 'rv.err.tooMany': 'The review request reached its limit (3 messages)',
    'rv.err.noRecipient': 'The customer has no valid phone to send the review link to', 'rv.err.orderNotFound': 'Order not found',
    'rv.err.settings': 'The delay is 0 to 14 days, the link validity 7 to 180 days, and the Google link starts with https://',
    'rv.err.stale': 'This record was changed elsewhere. It was reloaded, please try again.',
  },
};
