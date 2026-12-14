import { inject } from '@angular/core';
import { I18n, Messages } from '../../../../core/i18n/i18n.service';
import { FILES_ERR_MESSAGES } from '../../../../data/http/files.errors';

const OWN: Messages = {
  ar: {
    'files.title': 'المرفقات', 'files.photos': 'الصور', 'files.documents': 'المستندات', 'files.signatures': 'التوقيعات',
    'files.addPhoto': 'إضافة صور', 'files.camera': 'الكاميرا', 'files.addDocument': 'إضافة مستند', 'files.sign': 'توقيع',
    'files.empty': 'لا توجد مرفقات.', 'files.emptyDrop': 'لا توجد مرفقات بعد. اسحب الصور أو ملفات PDF وأفلتها هنا.', 'files.drop': 'أفلت الملفات لرفعها',
    'files.uploading': 'جارٍ الرفع…', 'files.preparing': 'تجهيز الصورة…', 'files.failed': 'فشل', 'files.retry': 'إعادة', 'files.dismiss': 'إخفاء',
    'files.delete': 'حذف المرفق', 'files.confirmDelete': 'حذف «{name}»؟', 'files.deleted': 'تم حذف المرفق.',
    'files.download': 'تنزيل', 'files.open': 'فتح', 'files.prev': 'السابق', 'files.next': 'التالي', 'files.of': '{i} من {n}',
    'files.by': 'رفعها {name}', 'files.byCustomer': 'من العميل', 'files.pdf': 'PDF', 'files.typeSkipped': '«{name}»: نوع غير مسموح.', 'files.sizeSkipped': '«{name}»: أكبر من {max}.',
    'files.noServer': 'المرفقات تعمل مع الخادم فقط.',
    'files.signTitle': 'توقيع', 'files.signerName': 'اسم الموقّع', 'files.signerRole': 'الصفة', 'files.role.customer': 'العميل', 'files.role.technician': 'الفني', 'files.role.storekeeper': 'أمين المخزن',
    'files.signHint': 'وقّع هنا بإصبعك أو بالقلم', 'files.clear': 'مسح', 'files.saveSignature': 'حفظ التوقيع', 'files.signed': 'تم حفظ التوقيع.', 'files.signedBy': '{role}: {name}',
    'files.errName': 'اكتب اسم الموقّع (حرفان على الأقل).', 'files.errEmpty': 'التوقيع فارغ: وقّع داخل المربع.', 'files.customerSigned': 'وقّع العميل', 'files.customerNotSigned': 'لم يوقّع العميل بعد',
    'files.signatureNeeded': 'الإعدادات تطلب توقيع العميل قبل إنجاز هذه المهمة.',
  },
  en: {
    'files.title': 'Attachments', 'files.photos': 'Photos', 'files.documents': 'Documents', 'files.signatures': 'Signatures',
    'files.addPhoto': 'Add photos', 'files.camera': 'Camera', 'files.addDocument': 'Add document', 'files.sign': 'Sign',
    'files.empty': 'No attachments.', 'files.emptyDrop': 'No attachments yet. Drag photos or PDF files and drop them here.', 'files.drop': 'Drop the files to upload them',
    'files.uploading': 'Uploading…', 'files.preparing': 'Preparing the photo…', 'files.failed': 'Failed', 'files.retry': 'Retry', 'files.dismiss': 'Dismiss',
    'files.delete': 'Delete attachment', 'files.confirmDelete': 'Delete “{name}”?', 'files.deleted': 'Attachment deleted.',
    'files.download': 'Download', 'files.open': 'Open', 'files.prev': 'Previous', 'files.next': 'Next', 'files.of': '{i} of {n}',
    'files.by': 'by {name}', 'files.byCustomer': 'from the customer', 'files.pdf': 'PDF', 'files.typeSkipped': '“{name}”: type not allowed.', 'files.sizeSkipped': '“{name}”: larger than {max}.',
    'files.noServer': 'Attachments need the server.',
    'files.signTitle': 'Signature', 'files.signerName': 'Signer name', 'files.signerRole': 'Role', 'files.role.customer': 'Customer', 'files.role.technician': 'Technician', 'files.role.storekeeper': 'Storekeeper',
    'files.signHint': 'Sign here with a finger or a pen', 'files.clear': 'Clear', 'files.saveSignature': 'Save signature', 'files.signed': 'Signature saved.', 'files.signedBy': '{role}: {name}',
    'files.errName': 'Enter the signer’s name (at least 2 letters).', 'files.errEmpty': 'The signature is empty: sign inside the box.', 'files.customerSigned': 'Customer signed', 'files.customerNotSigned': 'The customer has not signed yet',
    'files.signatureNeeded': 'The settings ask for the customer’s signature before this job is done.',
  },
};

export const FILES_MESSAGES: Messages = { ar: { ...OWN.ar, ...FILES_ERR_MESSAGES.ar }, en: { ...OWN.en, ...FILES_ERR_MESSAGES.en } };

/** call from a constructor (injection context) of a screen that shows attachments */
export const registerFilesI18n = (): void => inject(I18n).add(FILES_MESSAGES);
