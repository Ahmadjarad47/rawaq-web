import { Messages } from '../../../core/i18n/i18n.service';

/** The public door page `/d/:token` (part 19): what the QR sticker on a door opens. */
export const DOOR_MESSAGES: Messages = {
  ar: {
    'door.eyebrow': 'ضمان وصيانة', 'door.title': 'بطاقة الباب', 'door.loading': 'جارٍ تحميل بيانات الباب…',
    'door.notFound': 'هذا الرابط غير صالح', 'door.notFoundText': 'ربما استُبدل ستيكر هذا الباب بآخر جديد أو أُلغي. تواصل معنا وسنساعدك.',
    'door.error': 'تعذّر تحميل بيانات الباب، حاول مرة أخرى.', 'door.retry': 'إعادة المحاولة',
    'door.code': 'كود الباب', 'door.color': 'اللون', 'door.size': 'المقاس (سم)', 'door.installed': 'تاريخ التركيب',
    'door.warrantyActive': 'الضمان ساري لحد {date}', 'door.warrantyLeft': 'متبقي {n} يوم', 'door.warrantyMonths': 'مدة الضمان {n} شهر',
    'door.warrantyEnded': 'انتهى الضمان بتاريخ {date}', 'door.warrantyEndedText': 'يمكنك طلب صيانة وسنخبرك بالتكلفة قبل الزيارة.',
    'door.maintenance': 'موعد الصيانة الدورية الجاية', 'door.maintenanceNone': 'لا يوجد موعد صيانة دورية',
    'door.ticket': 'طلب صيانة قائم', 'door.ticketNo': 'رقم الطلب', 'door.ticketStatus': 'الحالة', 'door.visit': 'موعد الزيارة',
    'door.status.open': 'قيد المراجعة', 'door.status.scheduled': 'تمت جدولة زيارة', 'door.window.am': 'صباحاً', 'door.window.pm': 'مساءً',
    'door.requestTitle': 'طلب صيانة', 'door.requestSub': 'اكتب مشكلة الباب وسنتواصل معك.', 'door.requestMore': 'عندك طلب قائم لهذا الباب، وأي ملاحظة جديدة بنضيفها عليه.',
    'door.name': 'الاسم', 'door.phone': 'رقم الهاتف', 'door.desc': 'وصف المشكلة', 'door.send': 'إرسال الطلب',
    'door.errName': 'اكتب اسمك', 'door.errPhone': 'اكتب رقم هاتف صحيح (7 أرقام على الأقل)', 'door.errDesc': 'صِف المشكلة بـ10 أحرف على الأقل',
    'door.sent': 'وصلنا طلبك برقم {no}. سنتواصل معك قريباً.', 'door.sentExisting': 'أضفنا ملاحظتك إلى طلبك القائم رقم {no}.',
    'door.cancelled': 'طلب هذا الباب ملغى، فلا يمكن فتح طلب صيانة. تواصل معنا.', 'door.fail': 'تعذّر إرسال الطلب، حاول مرة أخرى.', 'door.rate': 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.',
    'door.contactTitle': 'تواصل معنا', 'door.call': 'اتصال', 'door.whatsapp': 'واتساب',
  },
  en: {
    'door.eyebrow': 'Warranty & service', 'door.title': 'Door card', 'door.loading': 'Loading the door…',
    'door.notFound': 'This link is not valid', 'door.notFoundText': 'The sticker of this door may have been replaced by a new one, or withdrawn. Contact us and we will help.',
    'door.error': 'Could not load the door, please try again.', 'door.retry': 'Try again',
    'door.code': 'Door code', 'door.color': 'Colour', 'door.size': 'Size (cm)', 'door.installed': 'Installed on',
    'door.warrantyActive': 'Warranty active until {date}', 'door.warrantyLeft': '{n} days left', 'door.warrantyMonths': '{n}-month warranty',
    'door.warrantyEnded': 'The warranty ended on {date}', 'door.warrantyEndedText': 'You can still request service; we will tell you the cost before the visit.',
    'door.maintenance': 'Next periodic maintenance', 'door.maintenanceNone': 'No periodic maintenance is planned',
    'door.ticket': 'Open service request', 'door.ticketNo': 'Request number', 'door.ticketStatus': 'Status', 'door.visit': 'Visit',
    'door.status.open': 'Under review', 'door.status.scheduled': 'Visit scheduled', 'door.window.am': 'Morning', 'door.window.pm': 'Afternoon',
    'door.requestTitle': 'Request service', 'door.requestSub': 'Describe the problem with the door and we will contact you.', 'door.requestMore': 'This door already has an open request; anything new you write is added to it.',
    'door.name': 'Name', 'door.phone': 'Phone', 'door.desc': 'The problem', 'door.send': 'Send the request',
    'door.errName': 'Enter your name', 'door.errPhone': 'Enter a valid phone number (7 digits at least)', 'door.errDesc': 'Describe the problem in 10 characters at least',
    'door.sent': 'We got your request, number {no}. We will contact you soon.', 'door.sentExisting': 'We added your note to your open request, number {no}.',
    'door.cancelled': 'The order of this door is cancelled, so a service request cannot be opened. Please contact us.', 'door.fail': 'Could not send the request, please try again.', 'door.rate': 'Too many attempts, wait a little and try again.',
    'door.contactTitle': 'Contact us', 'door.call': 'Call', 'door.whatsapp': 'WhatsApp',
  },
};
