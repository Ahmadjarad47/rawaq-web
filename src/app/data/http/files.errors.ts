import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';

/** API problem codes of the attachments part (15) -> i18n keys (FILES_ERR_MESSAGES below) */
const KEYS: Record<string, string> = {
  'Attachment.Invalid': 'files.err.invalid',
  'Attachment.Forbidden': 'files.err.forbidden',
  'Attachment.OwnerNotFound': 'files.err.ownerNotFound',
  'Attachment.NotFound': 'files.err.notFound',
  'Attachment.NoThumbnail': 'files.err.notFound',
  'Attachment.TypeNotAllowed': 'files.err.type',
  'Attachment.TooLarge': 'files.err.tooLarge',
  'Attachment.Empty': 'files.err.empty',
  'Attachment.LimitReached': 'files.err.limit',
  'Attachment.Unreadable': 'files.err.unreadable',
  'Attachment.SignatureEmpty': 'files.err.signatureEmpty',
  'Attachment.NoOpenRequest': 'files.err.noOpenRequest',
  'Attachment.PublicUploadsOff': 'files.err.publicOff',
  'Attachment.ReviewClosed': 'files.err.reviewClosed',
  'Job.SignatureRequired': 'files.err.signatureRequired',
  'Settings.FilesInvalid': 'files.err.settings',
  'Concurrency.Stale': 'files.err.stale',
  'Concurrency.PreconditionRequired': 'files.err.stale',
  'RateLimit.Exceeded': 'files.err.rate',
  'Request.TooLarge': 'files.err.tooLarge',
  'Network.Unreachable': 'files.err.network',
};

export const FILES_ERR_MESSAGES: Messages = {
  ar: {
    'files.err.invalid': 'بيانات الملف غير صحيحة.', 'files.err.forbidden': 'لا تملك صلاحية على مرفقات هذا السجل.', 'files.err.ownerNotFound': 'السجل غير موجود.',
    'files.err.notFound': 'المرفق غير موجود.', 'files.err.type': 'نوع الملف غير مسموح: صور JPEG أو PNG أو WebP، وPDF للمستندات.', 'files.err.tooLarge': 'حجم الملف أكبر من المسموح.',
    'files.err.empty': 'الملف فارغ.', 'files.err.limit': 'وصلت المرفقات إلى الحد الأقصى.', 'files.err.unreadable': 'تعذّرت قراءة الملف (قد يكون تالفاً).',
    'files.err.signatureEmpty': 'التوقيع فارغ: وقّع داخل المربع.', 'files.err.noOpenRequest': 'أرسل طلب الصيانة أولاً ثم أرفق الصور.', 'files.err.publicOff': 'إرفاق الصور متوقف حالياً.',
    'files.err.reviewClosed': 'لا يمكن إرفاق صور بهذا التقييم الآن.', 'files.err.signatureRequired': 'لا يمكن إنجاز المهمة قبل توقيع العميل على الاستلام.',
    'files.err.settings': 'عدد الصور العامة من 0 إلى 10.', 'files.err.stale': 'تغيّر المرفق من مستخدم آخر. أعد المحاولة.', 'files.err.rate': 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.',
    'files.err.network': 'تعذّر الاتصال بالخادم.', 'files.err.generic': 'تعذّر رفع الملف.',
  },
  en: {
    'files.err.invalid': 'The file details are not valid.', 'files.err.forbidden': 'You have no permission on the attachments of this record.', 'files.err.ownerNotFound': 'The record does not exist.',
    'files.err.notFound': 'The attachment does not exist.', 'files.err.type': 'File type not allowed: JPEG, PNG or WebP images, and PDF for documents.', 'files.err.tooLarge': 'The file is too large.',
    'files.err.empty': 'The file is empty.', 'files.err.limit': 'The attachments reached their limit.', 'files.err.unreadable': 'The file could not be read (it may be damaged).',
    'files.err.signatureEmpty': 'The signature is empty: sign inside the box.', 'files.err.noOpenRequest': 'Send the service request first, then attach the photos.', 'files.err.publicOff': 'Photo uploads are switched off.',
    'files.err.reviewClosed': 'Photos can no longer be added to this review.', 'files.err.signatureRequired': 'The job cannot be done before the customer signs for it.',
    'files.err.settings': 'Public photos: 0 to 10.', 'files.err.stale': 'Someone else changed the attachment. Try again.', 'files.err.rate': 'Too many attempts. Wait a minute and try again.',
    'files.err.network': 'The server cannot be reached.', 'files.err.generic': 'The file could not be uploaded.',
  },
};

export function filesErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  const key = KEYS[a.code] ?? (a.status === 429 ? 'files.err.rate' : a.status === 413 ? 'files.err.tooLarge' : a.status === 403 ? 'files.err.forbidden' : null);
  return key ? i18n.t(key) : a.detail || i18n.t('files.err.generic');
}
