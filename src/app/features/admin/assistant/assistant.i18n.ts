import { Messages } from '../../../core/i18n/i18n.service';

export const ASSISTANT_MESSAGES: Messages = {
  ar: {
    'assistant.title': 'مساعد الإدارة', 'assistant.sub': 'اسأل عن المبيعات والمخزون والطلبات بالعربية أو الإنجليزية — الإجابات محسوبة من بيانات النظام الفعلية.',
    'assistant.placeholder': 'اكتب سؤالك… مثال: المبيعات هذا الشهر', 'assistant.send': 'إرسال', 'assistant.clear': 'مسح المحادثة', 'assistant.thinking': 'جارٍ الحساب…',
    'assistant.how': 'كيف حسبتها؟', 'assistant.you': 'أنت', 'assistant.bot': 'المساعد', 'assistant.quick': 'أسئلة سريعة',
    'assistant.welcome': 'مرحبًا! أنا مساعد الإدارة. اختر سؤالًا سريعًا أو اكتب سؤالك بحرية — أفهم الفترات مثل "هذا الشهر" و"آخر 30 يوم".',
    'assistant.q.sales': 'المبيعات هذا الشهر', 'assistant.q.customers': 'أفضل العملاء', 'assistant.q.late': 'الطلبات المتأخرة', 'assistant.q.stock': 'المخزون المنخفض',
    'assistant.q.profit': 'الربح آخر 30 يوم', 'assistant.q.forecast': 'توقع التسليم', 'assistant.q.stages': 'الطلبات حسب المرحلة',
    'assistant.error': 'تعذّر الحصول على الإجابة، حاول مرة أخرى.', 'assistant.badge': 'محرك قواعد محلي',
    'assistant.disabled': 'المساعد الذكي غير مفعّل بعد — لسا ما انضاف مفتاح Anthropic على الخادم. الأسئلة السريعة شغّالة بالمحرك المحلي.',
    'assistant.remaining': 'متبقّي اليوم: {n}', 'assistant.conversations': 'المحادثات', 'assistant.new': 'محادثة جديدة', 'assistant.untitled': 'محادثة بدون عنوان',
    'assistant.qcount': '{n} سؤال', 'assistant.rename': 'تعديل الاسم', 'assistant.delete': 'حذف', 'assistant.noConvs': 'لا توجد محادثات بعد.', 'assistant.more': 'عرض المزيد',
    'assistant.deleteConfirm': 'هل تريد حذف هذه المحادثة نهائيًا؟',
    'assistant.stop': 'إيقاف', 'assistant.interrupted': 'تم إيقاف الإجابة قبل ما تكتمل.', 'assistant.failedMsg': 'تعذّر إكمال هذه الإجابة.',
    'assistant.dailyLimit': 'وصلت للحد اليومي من الأسئلة. جرّب بكرا.', 'assistant.full': 'بلغت هذه المحادثة الحد الأقصى من الأسئلة — ابدأ محادثة جديدة.',
  },
  en: {
    'assistant.title': 'Management assistant', 'assistant.sub': 'Ask about sales, stock and orders in Arabic or English — answers are computed from the live system data.',
    'assistant.placeholder': 'Type your question… e.g. sales this month', 'assistant.send': 'Send', 'assistant.clear': 'Clear chat', 'assistant.thinking': 'Calculating…',
    'assistant.how': 'How I computed this', 'assistant.you': 'You', 'assistant.bot': 'Assistant', 'assistant.quick': 'Quick questions',
    'assistant.welcome': 'Hi! I am the management assistant. Pick a quick question or type your own — I understand periods like "this month" and "last 30 days".',
    'assistant.q.sales': 'Sales this month', 'assistant.q.customers': 'Top customers', 'assistant.q.late': 'Late orders', 'assistant.q.stock': 'Low stock',
    'assistant.q.profit': 'Profit last 30 days', 'assistant.q.forecast': 'Delivery forecast', 'assistant.q.stages': 'Orders by stage',
    'assistant.error': 'Could not get an answer, please try again.', 'assistant.badge': 'Local rules engine',
    'assistant.disabled': 'The AI assistant is not enabled yet — no Anthropic key has been added on the server. Quick questions run on the local engine.',
    'assistant.remaining': 'Left today: {n}', 'assistant.conversations': 'Conversations', 'assistant.new': 'New conversation', 'assistant.untitled': 'Untitled conversation',
    'assistant.qcount': '{n} questions', 'assistant.rename': 'Rename', 'assistant.delete': 'Delete', 'assistant.noConvs': 'No conversations yet.', 'assistant.more': 'Show more',
    'assistant.deleteConfirm': 'Delete this conversation permanently?',
    'assistant.stop': 'Stop', 'assistant.interrupted': 'The answer was stopped before it finished.', 'assistant.failedMsg': 'This answer could not be completed.',
    'assistant.dailyLimit': 'You have reached the daily question limit. Try again tomorrow.', 'assistant.full': 'This conversation reached its question limit — start a new one.',
  },
};
