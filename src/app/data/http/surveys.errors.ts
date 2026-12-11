import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';

/** API problem codes of the site survey module -> i18n keys (SRV_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'Survey.NotFound': 'srv.err.notFound',
  'Survey.Invalid': 'srv.err.invalid',
  'Survey.CustomerNotFound': 'srv.err.customer',
  'Survey.QuoteNotFound': 'srv.err.quote',
  'Survey.TeamNotFound': 'srv.err.team',
  'Survey.ClientIdTaken': 'srv.err.clientId',
  'Survey.ProductNotFound': 'srv.err.product',
  'Survey.ColorNotOffered': 'srv.err.color',
  'Survey.AccessoryNotAllowed': 'srv.err.accessory',
  'Survey.NotEditable': 'srv.err.notEditable',
  'Survey.NotDraft': 'srv.err.notDraft',
  'Survey.NoOpenings': 'srv.err.noOpenings',
  'Survey.NotSubmitted': 'srv.err.notSubmitted',
  'Survey.AlreadyConverted': 'srv.err.converted',
  'Survey.NotCancellable': 'srv.err.notCancellable',
  'Survey.NotDeletable': 'srv.err.notDeletable',
  'Survey.Cancelled': 'srv.err.cancelled',
  'Concurrency.Stale': 'srv.err.stale',
  'Concurrency.PreconditionRequired': 'srv.err.stale',
};

/** a stale version or a state that moved elsewhere (412/428/409/404): the caller re-reads the survey */
export const isSurveyConflict = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.status === 409 || a.status === 404; };

/** the 1-based positions of the openings a 422 (`SizeOutOfRange`, `OpeningIncomplete`) names */
export function problemOpenings(e: unknown): number[] {
  const o = (ApiError.from(e).body as { openings?: unknown } | undefined)?.openings;
  return Array.isArray(o) ? o.filter((n): n is number => typeof n === 'number') : [];
}

export function srvErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  if (a.code === 'Survey.SizeOutOfRange') return i18n.t('srv.err.sizeOutOfRange', { n: problemOpenings(e).join('، ') });
  if (a.code === 'Survey.OpeningIncomplete') return i18n.t('srv.err.incomplete', { n: problemOpenings(e).join('، ') });
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (a.status === 412 || a.status === 428) return i18n.t('srv.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('srv.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const SRV_ERR_MESSAGES: Messages = {
  ar: {
    'srv.err.notFound': 'القياس غير موجود (ربما حُذف)', 'srv.err.invalid': 'تحقق من الاسم والهاتف (8 أرقام على الأقل) والعنوان وتاريخ الزيارة',
    'srv.err.customer': 'العميل غير موجود أو غير نشط', 'srv.err.quote': 'عرض السعر المرتبط غير موجود', 'srv.err.team': 'الفريق غير موجود أو غير فعّال',
    'srv.err.clientId': 'معرّف الجهاز مستعمل من مستخدم آخر', 'srv.err.product': 'أحد المنتجات المقترحة غير موجود', 'srv.err.color': 'اللون غير متوفر لهذا المنتج',
    'srv.err.accessory': 'أحد الإكسسوارات غير متاح لهذا المنتج', 'srv.err.notEditable': 'لا يُعدَّل إلا القياس في حالة المسودة، أعده للمسودة أولاً',
    'srv.err.notDraft': 'التقديم من المسودة فقط', 'srv.err.noOpenings': 'أضف فتحة واحدة على الأقل قبل التقديم', 'srv.err.notSubmitted': 'العملية على القياس المقدَّم فقط',
    'srv.err.converted': 'القياس محوَّل إلى عرض سعر من قبل', 'srv.err.notCancellable': 'يُلغى القياس في حالة المسودة أو المقدَّم فقط',
    'srv.err.notDeletable': 'يُحذف القياس في حالة المسودة أو الملغى فقط', 'srv.err.cancelled': 'القياس ملغى فلا تُصدر له ورقة قياس',
    'srv.err.sizeOutOfRange': 'مقاس الفتحات رقم {n} خارج حدود المقاسات. عدّل المقاس أو وسّع الحدود من الإعدادات.',
    'srv.err.incomplete': 'الفتحات رقم {n} تحتاج منتجاً فعّالاً ولوناً قبل التحويل لعرض سعر.',
    'srv.err.stale': 'تم تعديل هذا القياس من مكان آخر. أُعيد تحميله، حاول مرة أخرى.',
  },
  en: {
    'srv.err.notFound': 'Survey not found (it may have been deleted)', 'srv.err.invalid': 'Check the name, the phone (at least 8 digits), the address and the visit date',
    'srv.err.customer': 'The customer does not exist or is inactive', 'srv.err.quote': 'The linked quote does not exist', 'srv.err.team': 'The team does not exist or is inactive',
    'srv.err.clientId': 'This device id is used by another user', 'srv.err.product': 'A suggested product does not exist', 'srv.err.color': 'The colour is not offered for this product',
    'srv.err.accessory': 'An accessory is not allowed for this product', 'srv.err.notEditable': 'Only a draft survey can be edited: send it back to draft first',
    'srv.err.notDraft': 'Only a draft can be submitted', 'srv.err.noOpenings': 'Add at least one opening before submitting', 'srv.err.notSubmitted': 'This works on a submitted survey only',
    'srv.err.converted': 'This survey was already converted into a quote', 'srv.err.notCancellable': 'Only a draft or a submitted survey can be cancelled',
    'srv.err.notDeletable': 'Only a draft or a cancelled survey can be deleted', 'srv.err.cancelled': 'The survey is cancelled, so it has no sheet',
    'srv.err.sizeOutOfRange': 'Openings {n} are outside the size limits. Change the size or widen the limits in the settings.',
    'srv.err.incomplete': 'Openings {n} need an active product and a colour before the conversion.',
    'srv.err.stale': 'This survey was changed elsewhere. It was reloaded, please try again.',
  },
};
