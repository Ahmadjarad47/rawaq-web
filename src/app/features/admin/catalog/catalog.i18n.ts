import { Messages } from '../../../core/i18n/i18n.service';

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
