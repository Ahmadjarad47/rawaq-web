import { Messages } from '../../../core/i18n/i18n.service';

/** The public review page `/review/:token` (part 25): what the message after the installation opens. */
export const REVIEW_PAGE_MESSAGES: Messages = {
  ar: {
    'rvp.eyebrow': 'رأيك يهمنا', 'rvp.title': 'تقييم التركيب', 'rvp.loading': 'جارٍ التحميل…',
    'rvp.notFound': 'هذا الرابط غير صالح', 'rvp.notFoundText': 'ربما لم يصلك رابط التقييم الصحيح بعد. تواصل معنا وسنساعدك.',
    'rvp.error': 'تعذّر تحميل الصفحة، حاول مرة أخرى.', 'rvp.retry': 'إعادة المحاولة',
    'rvp.question': 'كيف كانت تجربتك؟', 'rvp.sub': 'تقييمك يساعدنا على تحسين خدمتنا ({n} أبواب)', 'rvp.rate': 'اختر عدد النجوم',
    'rvp.star': '{n} من 5', 'rvp.1': 'سيئة', 'rvp.2': 'مقبولة', 'rvp.3': 'جيدة', 'rvp.4': 'ممتازة', 'rvp.5': 'رائعة',
    'rvp.comment': 'ملاحظاتك (اختياري)', 'rvp.name': 'الاسم الذي يظهر مع تقييمك', 'rvp.nameHint': 'اتركه فارغاً لنكتب اسمك الأول فقط',
    'rvp.consent': 'بوافق ينعرض تقييمي باسمي المختصر على موقع رواق', 'rvp.send': 'إرسال التقييم',
    'rvp.errRating': 'اختر عدد النجوم أولاً', 'rvp.errComment': 'الملاحظات حتى 1000 حرف', 'rvp.errName': 'الاسم حتى 60 حرفاً',
    'rvp.thanks': 'شكراً لك!', 'rvp.thanksText': 'وصلنا تقييمك. رأيك يهمنا ويساعدنا نخدمك ونخدم غيرك أفضل.',
    'rvp.low': 'وصلتنا ملاحظتك، رح نتواصل معك.', 'rvp.google': 'شاركنا رأيك على Google', 'rvp.googleHint': 'تقييمك على Google يساعد غيرك يعرفنا. شكراً لوقتك.',
    'rvp.expired': 'انتهت صلاحية رابط التقييم', 'rvp.expiredText': 'مرّ وقت طويل على إرسال هذا الرابط. إذا حبيت تقيّمنا تواصل معنا وسنرسل لك رابطاً جديداً.',
    'rvp.already': 'وصلنا تقييمك من قبل', 'rvp.alreadyText': 'شكراً لك، لا يمكن إرسال أكثر من تقييم لنفس الطلب.',
    'rvp.fail': 'تعذّر إرسال التقييم، حاول مرة أخرى.', 'rvp.rateLimit': 'محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.',
    'rvp.contact': 'تواصل معنا', 'rvp.call': 'اتصال',
  },
  en: {
    'rvp.eyebrow': 'Your opinion matters', 'rvp.title': 'Rate your installation', 'rvp.loading': 'Loading…',
    'rvp.notFound': 'This link is not valid', 'rvp.notFoundText': 'You may not have received the right review link yet. Contact us and we will help.',
    'rvp.error': 'Could not load the page, please try again.', 'rvp.retry': 'Try again',
    'rvp.question': 'How was your experience?', 'rvp.sub': 'Your rating helps us improve ({n} doors)', 'rvp.rate': 'Choose the number of stars',
    'rvp.star': '{n} of 5', 'rvp.1': 'Poor', 'rvp.2': 'Fair', 'rvp.3': 'Good', 'rvp.4': 'Very good', 'rvp.5': 'Excellent',
    'rvp.comment': 'Your comments (optional)', 'rvp.name': 'The name shown with your review', 'rvp.nameHint': 'Leave it empty and we will use your first name only',
    'rvp.consent': 'I agree to show my review under my short name on the Rawaq website', 'rvp.send': 'Send the review',
    'rvp.errRating': 'Choose the number of stars first', 'rvp.errComment': 'Comments are up to 1000 characters', 'rvp.errName': 'The name is up to 60 characters',
    'rvp.thanks': 'Thank you!', 'rvp.thanksText': 'We got your review. Your opinion helps us serve you and others better.',
    'rvp.low': 'We got your feedback and will contact you.', 'rvp.google': 'Share your opinion on Google', 'rvp.googleHint': 'A review on Google helps others find us. Thank you for your time.',
    'rvp.expired': 'The review link has expired', 'rvp.expiredText': 'This link was sent a long time ago. If you would like to rate us, contact us and we will send a new link.',
    'rvp.already': 'We already have your review', 'rvp.alreadyText': 'Thank you, only one review can be sent for an order.',
    'rvp.fail': 'Could not send the review, please try again.', 'rvp.rateLimit': 'Too many attempts, wait a little and try again.',
    'rvp.contact': 'Contact us', 'rvp.call': 'Call',
  },
};
