import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';

/** API problem codes of the product media part (28) -> i18n keys (MEDIA_ERR_MESSAGES below); TooLarge, TooSmall, LimitReached and ModelInvalid are read with their numbers / reason */
const KEYS: Record<string, string> = {
  'Media.TypeNotAllowed': 'media.err.type',
  'Media.Empty': 'media.err.empty',
  'Media.Unreadable': 'media.err.unreadable',
  'Media.Invalid': 'media.err.invalid',
  'Media.OrderMismatch': 'media.err.order',
  'Media.ColorNotOnProduct': 'media.err.colorNotOnProduct',
  'Media.CoverConflict': 'media.err.cover',
  'Media.NotFound': 'media.err.notFound',
  'Product.NotFound': 'media.err.productNotFound',
  'Concurrency.Stale': 'media.err.stale',
  'Concurrency.PreconditionRequired': 'media.err.stale',
  'RateLimit.Exceeded': 'media.err.rate',
  'Request.TooLarge': 'media.err.tooLargeAny',
  'Network.Unreachable': 'media.err.network',
};

/** `reason` of `Media.ModelInvalid` (the GLB check, R9) -> i18n key; an unknown reason gets the general text */
const MODEL_REASONS: Record<string, string> = {
  'bad-header': 'media.err.model.damaged',
  'bad-length': 'media.err.model.damaged',
  'bad-chunk': 'media.err.model.damaged',
  'bad-json': 'media.err.model.damaged',
  'external-uri': 'media.err.model.externalUri',
  'too-many-triangles': 'media.err.model.triangles',
  'too-many-nodes': 'media.err.model.nodes',
  'too-many-materials': 'media.err.model.materials',
  'texture-type': 'media.err.model.textureType',
  'texture-too-large': 'media.err.model.textureSize',
  'extension-not-allowed': 'media.err.model.extension',
  'tint-material-missing': 'media.err.model.tint',
};

/** the server's limits (spec decision 4), used when a problem comes without its number */
const MIN_SIDE = 800;
const PHOTO_LIMIT = 12;

export const MEDIA_ERR_MESSAGES: Messages = {
  ar: {
    'media.err.type': 'نوع الملف غير مسموح: صور JPEG أو PNG أو WebP، ومجسّم ثلاثي الأبعاد بصيغة GLB فقط.',
    'media.err.tooLarge': 'حجم الملف أكبر من المسموح ({mb} ميغابايت).',
    'media.err.tooLargeAny': 'حجم الملف أكبر من المسموح: الصورة حتى 15 ميغابايت والمجسّم حتى 25 ميغابايت.',
    'media.err.empty': 'الملف فارغ.',
    'media.err.unreadable': 'تعذّرت قراءة الصورة: قد تكون تالفة أو أكبر من 60 ميغابكسل.',
    'media.err.tooSmall': 'الصورة صغيرة: يجب ألا يقل أطول ضلع فيها عن {px} بكسل.',
    'media.err.invalid': 'بيانات الصورة غير صحيحة: اللون والغلاف للصور فقط، ومادة التلوين للمجسّم فقط، والنص البديل حتى 150 حرفاً.',
    'media.err.order': 'تغيّرت صور المنتج من مستخدم آخر. حدّث القائمة ثم أعد الترتيب.',
    'media.err.model': 'ملف المجسّم غير صالح أو يتجاوز الحدود المسموحة.',
    'media.err.model.damaged': 'ملف المجسّم تالف أو ليس ملف GLB صالحاً.',
    'media.err.model.externalUri': 'المجسّم يشير إلى ملفات خارجية: صدّره بصيغة GLB مع كل الملفات داخله.',
    'media.err.model.triangles': 'المجسّم فيه أكثر من 500,000 مثلث: خفّف التفاصيل ثم أعد التصدير.',
    'media.err.model.nodes': 'المجسّم فيه أكثر من 5,000 عقدة.',
    'media.err.model.materials': 'المجسّم فيه أكثر من 64 مادة.',
    'media.err.model.textureType': 'صور الإكساء داخل المجسّم يجب أن تكون PNG أو JPEG أو WebP.',
    'media.err.model.textureSize': 'صورة إكساء داخل المجسّم أكبر من 4096 بكسل.',
    'media.err.model.extension': 'المجسّم يستعمل امتداداً غير مدعوم.',
    'media.err.model.tint': 'مادة التلوين المختارة غير موجودة في ملف المجسّم.',
    'media.err.colorNotOnProduct': 'اللون المختار ليس من ألوان المنتج المحفوظة.',
    'media.err.limit': 'وصلت صور المنتج إلى الحد الأقصى ({n}). احذف صورة قديمة أولاً.',
    'media.err.cover': 'تم تعيين صورة غلاف أخرى في نفس الوقت. حدّث القائمة وأعد المحاولة.',
    'media.err.notFound': 'الصورة أو المجسّم غير موجود (ربما حُذف).',
    'media.err.productNotFound': 'المنتج غير موجود.',
    'media.err.stale': 'تغيّرت هذه الصورة من مستخدم آخر. حدّث القائمة وأعد المحاولة.',
    'media.err.forbidden': 'لا تملك صلاحية تعديل صور المنتجات.',
    'media.err.rate': 'محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.',
    'media.err.network': 'تعذّر الاتصال بالخادم.',
    'media.err.generic': 'تعذّر حفظ الصورة أو المجسّم.',
  },
  en: {
    'media.err.type': 'File type not allowed: JPEG, PNG or WebP photos, and a 3D model as GLB only.',
    'media.err.tooLarge': 'The file is too large (at most {mb} MB).',
    'media.err.tooLargeAny': 'The file is too large: photos up to 15 MB, a model up to 25 MB.',
    'media.err.empty': 'The file is empty.',
    'media.err.unreadable': 'The photo could not be read: it may be damaged or above 60 megapixels.',
    'media.err.tooSmall': 'The photo is too small: its longest side must be at least {px} px.',
    'media.err.invalid': 'The details are not valid: colour and cover are for photos only, the tint material for the model only, alt text up to 150 characters.',
    'media.err.order': "Someone else changed the product's photos. Reload the list, then reorder again.",
    'media.err.model': 'The model file is not valid or is over the limits.',
    'media.err.model.damaged': 'The model file is damaged or is not a valid GLB.',
    'media.err.model.externalUri': 'The model points to outside files: export it as a GLB with every file inside the GLB.',
    'media.err.model.triangles': 'The model has more than 500,000 triangles: simplify it and export again.',
    'media.err.model.nodes': 'The model has more than 5,000 nodes.',
    'media.err.model.materials': 'The model has more than 64 materials.',
    'media.err.model.textureType': 'The textures inside the model must be PNG, JPEG or WebP.',
    'media.err.model.textureSize': 'A texture inside the model is larger than 4096 px.',
    'media.err.model.extension': 'The model uses an extension that is not supported.',
    'media.err.model.tint': 'The chosen tint material is not in the model file.',
    'media.err.colorNotOnProduct': "The chosen colour is not one of the product's saved colours.",
    'media.err.limit': 'The product has reached its photo limit ({n}). Delete an old photo first.',
    'media.err.cover': 'Another photo was made the cover at the same time. Reload the list and try again.',
    'media.err.notFound': 'The photo or model no longer exists (it may have been deleted).',
    'media.err.productNotFound': 'The product does not exist.',
    'media.err.stale': 'Someone else changed this photo. Reload the list and try again.',
    'media.err.forbidden': 'You have no permission to edit product photos.',
    'media.err.rate': 'Too many attempts. Wait a minute and try again.',
    'media.err.network': 'The server cannot be reached.',
    'media.err.generic': 'The photo or model could not be saved.',
  },
};

/** user-facing text of a product media failure: known codes get our (ar/en) words with the numbers the problem carries, others the server's detail */
export function mediaErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  const body = (typeof a.body === 'object' && a.body !== null ? a.body : {}) as Record<string, unknown>;
  const num = (k: string): number | undefined => (typeof body[k] === 'number' ? (body[k] as number) : undefined);
  switch (a.code) {
    case 'Media.TooLarge': {
      const max = num('maxBytes');
      return max ? i18n.t('media.err.tooLarge', { mb: Math.round(max / (1024 * 1024)) }) : i18n.t('media.err.tooLargeAny');
    }
    case 'Media.TooSmall': return i18n.t('media.err.tooSmall', { px: num('minSide') ?? MIN_SIDE });
    case 'Media.LimitReached': return i18n.t('media.err.limit', { n: num('limit') ?? PHOTO_LIMIT });
    case 'Media.ModelInvalid': {
      const reason = body['reason'];
      return i18n.t(typeof reason === 'string' && Object.hasOwn(MODEL_REASONS, reason) ? MODEL_REASONS[reason] : 'media.err.model');
    }
  }
  const key = KEYS[a.code]
    ?? (a.status === 412 || a.status === 428 ? 'media.err.stale' : a.status === 429 ? 'media.err.rate' : a.status === 413 ? 'media.err.tooLargeAny' : a.status === 403 ? 'media.err.forbidden' : null);
  return key ? i18n.t(key) : a.detail || i18n.t('media.err.generic');
}
