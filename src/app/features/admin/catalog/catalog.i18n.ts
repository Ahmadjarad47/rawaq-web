import { inject } from '@angular/core';
import { I18n, Messages } from '../../../core/i18n/i18n.service';
import { MEDIA_ERR_MESSAGES } from '../../../data/http/product-media.errors';

export const MESSAGES: Messages = {
  ar: {
    'catalog.sub': 'موديلات الأبواب PVC و WPC المتاحة للبيع',
    'catalog.searchPh': 'ابحث باسم الموديل…', 'catalog.allTypes': 'كل الأنواع', 'catalog.allFamilies': 'كل الفئات',
    'catalog.new': 'موديل جديد', 'catalog.edit': 'تعديل الموديل', 'catalog.grid': 'بطاقات', 'catalog.table': 'جدول',
    'catalog.family': 'الفئة', 'catalog.nameAr': 'الاسم بالعربية', 'catalog.nameEn': 'الاسم بالإنجليزية',
    'catalog.width': 'العرض (سم)', 'catalog.height': 'الارتفاع (سم)', 'catalog.price': 'سعر الوحدة (د.ك)',
    'catalog.colors': 'الألوان المتاحة', 'catalog.desc': 'الوصف', 'catalog.size': 'المقاس',
    'catalog.sold': 'مباع', 'catalog.soldN': 'مباع: {n} باب', 'catalog.model': 'الموديل',
    'catalog.emptyTitle': 'لا توجد موديلات', 'catalog.emptyText': 'أضف أول موديل باب ليظهر في الكتالوج.',
    'catalog.noMatchTitle': 'لا نتائج مطابقة', 'catalog.noMatchText': 'غيّر الفلاتر أو كلمة البحث.',
    'catalog.err.colors': 'اختر لونًا واحدًا على الأقل', 'catalog.err.size': 'المقاس والسعر يجب أن يكونا أكبر من صفر',
    'catalog.confirmDelete': 'حذف الموديل "{name}"؟',
    'catalog.inUse': 'لا يمكن حذف "{name}" لأنه مستخدم في {n} طلب. يمكنك تعطيله بدلًا من ذلك.',
    'catalog.count': '{n} موديل',
  },
  en: {
    'catalog.sub': 'PVC and WPC door models available for sale',
    'catalog.searchPh': 'Search by model name…', 'catalog.allTypes': 'All types', 'catalog.allFamilies': 'All families',
    'catalog.new': 'New model', 'catalog.edit': 'Edit model', 'catalog.grid': 'Cards', 'catalog.table': 'Table',
    'catalog.family': 'Family', 'catalog.nameAr': 'Arabic name', 'catalog.nameEn': 'English name',
    'catalog.width': 'Width (cm)', 'catalog.height': 'Height (cm)', 'catalog.price': 'Unit price (KWD)',
    'catalog.colors': 'Available colors', 'catalog.desc': 'Description', 'catalog.size': 'Size',
    'catalog.sold': 'Sold', 'catalog.soldN': 'Sold: {n} doors', 'catalog.model': 'Model',
    'catalog.emptyTitle': 'No models yet', 'catalog.emptyText': 'Add your first door model to the catalog.',
    'catalog.noMatchTitle': 'No matching models', 'catalog.noMatchText': 'Change the filters or search term.',
    'catalog.err.colors': 'Pick at least one color', 'catalog.err.size': 'Size and price must be greater than zero',
    'catalog.confirmDelete': 'Delete model "{name}"?',
    'catalog.inUse': 'Cannot delete "{name}" because it is used in {n} order(s). You can deactivate it instead.',
    'catalog.count': '{n} models',
  },
};

/** part 28: the "photos and 3D model" section of the product dialog (`catalog.media.*`) */
const MEDIA_OWN: Messages = {
  ar: {
    'catalog.media.title': 'الصور والمجسّم', 'catalog.media.addPhotos': 'إضافة صور',
    'catalog.media.dropHint': 'اسحب صور الموديل (JPEG أو PNG أو WebP) أو ملف GLB وأفلتها هنا.', 'catalog.media.drop': 'أفلت الملفات لرفعها',
    'catalog.media.afterSave': 'تُرفع الملفات بعد حفظ الموديل.', 'catalog.media.noServer': 'الصور والمجسّم تعمل مع الخادم فقط.',
    'catalog.media.noPermission': 'للعرض فقط: رفع الصور والمجسّم وتعديلها يحتاج صلاحية تعديل الكتالوج.',
    'catalog.media.empty': 'لا توجد صور بعد.', 'catalog.media.typeSkipped': '«{name}»: نوع غير مسموح (صور JPEG أو PNG أو WebP، ومجسّم GLB).',
    'catalog.media.queued': 'بانتظار حفظ الموديل', 'catalog.media.preparing': 'تجهيز الملف…', 'catalog.media.uploading': 'جارٍ الرفع…',
    'catalog.media.retry': 'إعادة المحاولة', 'catalog.media.unqueue': 'إزالة من القائمة',
    'catalog.media.cover': 'صورة الغلاف', 'catalog.media.makeCover': 'اجعلها صورة الغلاف', 'catalog.media.color': 'اللون',
    'catalog.media.allColors': 'كل الألوان', 'catalog.media.saveFirst': 'احفظ أولاً', 'catalog.media.colorGone': 'اللون ليس من ألوان المنتج',
    'catalog.media.altAr': 'نص بديل (عربي)', 'catalog.media.altEn': 'نص بديل (إنجليزي)',
    'catalog.media.drag': 'اسحب لتغيير الترتيب', 'catalog.media.orderHint': 'اسحب الصور لترتيبها؛ صورة الغلاف تظهر أولاً دائماً.',
    'catalog.media.delete': 'حذف الصورة', 'catalog.media.confirmDelete': 'حذف «{name}»؟', 'catalog.media.deleted': 'تم الحذف.',
    'catalog.media.model': 'المجسّم ثلاثي الأبعاد', 'catalog.media.pickModel': 'اختيار ملف GLB', 'catalog.media.replaceModel': 'استبدال المجسّم',
    'catalog.media.confirmReplace': 'رفع مجسّم جديد يحذف المجسّم الحالي «{name}». متابعة؟', 'catalog.media.deleteModel': 'حذف المجسّم',
    'catalog.media.noModel': 'لا يوجد مجسّم: الموقع يعرض الباب المولَّد من الشكل واللون.',
    'catalog.media.modelHint': 'ملف GLB واحد حتى 25 ميغابايت، تظهر معاينته في العرض المباشر بجانب النموذج.',
    'catalog.media.triangles': '{n} مثلث', 'catalog.media.tint': 'مادة التلوين', 'catalog.media.noTint': 'بدون تلوين (ألوان الملف)',
    'catalog.media.tintHint': 'المادة التي تأخذ اللون المختار في الموقع.', 'catalog.media.reading': 'قراءة مواد المجسّم…',
    'catalog.media.noMaterials': 'لا توجد مواد مسمّاة في الملف: يظهر المجسّم بألوانه.',
    'catalog.media.readFailed': 'تعذّرت قراءة المجسّم هنا، فلا يمكن اختيار مادة التلوين. تأكد من الملف أو أعد المحاولة.',
  },
  en: {
    'catalog.media.title': 'Photos and 3D model', 'catalog.media.addPhotos': 'Add photos',
    'catalog.media.dropHint': 'Drag the model photos (JPEG, PNG or WebP) or a GLB file and drop them here.', 'catalog.media.drop': 'Drop the files to upload them',
    'catalog.media.afterSave': 'The files are uploaded once the model is saved.', 'catalog.media.noServer': 'Photos and the model need the server.',
    'catalog.media.noPermission': 'View only: uploading and editing photos and the model needs the catalogue edit permission.',
    'catalog.media.empty': 'No photos yet.', 'catalog.media.typeSkipped': '“{name}”: type not allowed (JPEG, PNG or WebP photos, a GLB model).',
    'catalog.media.queued': 'Waiting for the model to be saved', 'catalog.media.preparing': 'Preparing the file…', 'catalog.media.uploading': 'Uploading…',
    'catalog.media.retry': 'Retry', 'catalog.media.unqueue': 'Remove from the list',
    'catalog.media.cover': 'Cover photo', 'catalog.media.makeCover': 'Make it the cover', 'catalog.media.color': 'Colour',
    'catalog.media.allColors': 'All colours', 'catalog.media.saveFirst': 'Save first', 'catalog.media.colorGone': 'Colour not on the product',
    'catalog.media.altAr': 'Alt text (Arabic)', 'catalog.media.altEn': 'Alt text (English)',
    'catalog.media.drag': 'Drag to reorder', 'catalog.media.orderHint': 'Drag the photos to order them; the cover always shows first.',
    'catalog.media.delete': 'Delete photo', 'catalog.media.confirmDelete': 'Delete “{name}”?', 'catalog.media.deleted': 'Deleted.',
    'catalog.media.model': '3D model', 'catalog.media.pickModel': 'Choose a GLB file', 'catalog.media.replaceModel': 'Replace the model',
    'catalog.media.confirmReplace': 'Uploading a new model deletes the current model “{name}”. Continue?', 'catalog.media.deleteModel': 'Delete the model',
    'catalog.media.noModel': 'No model: the site shows the door generated from the shape and colour.',
    'catalog.media.modelHint': 'One GLB file up to 25 MB, previewed in the live view beside the form.',
    'catalog.media.triangles': '{n} triangles', 'catalog.media.tint': 'Tint material', 'catalog.media.noTint': 'No tint (the file’s own colours)',
    'catalog.media.tintHint': 'The material that takes the chosen colour on the site.', 'catalog.media.reading': 'Reading the model’s materials…',
    'catalog.media.noMaterials': 'The file has no named materials: the model shows in its own colours.',
    'catalog.media.readFailed': 'The model could not be read here, so no tint material can be picked. Check the file or try again.',
  },
};

/** the media section's words with the media error texts (`media.err.*`, data/http/product-media.errors.ts) */
export const MEDIA_MESSAGES: Messages = { ar: { ...MEDIA_OWN.ar, ...MEDIA_ERR_MESSAGES.ar }, en: { ...MEDIA_OWN.en, ...MEDIA_ERR_MESSAGES.en } };

/** call from a constructor (injection context) of a component that edits product media */
export const registerCatalogMediaI18n = (): void => inject(I18n).add(MEDIA_MESSAGES);
