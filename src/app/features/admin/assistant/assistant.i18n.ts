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
  },
  en: {
    'assistant.title': 'Management assistant', 'assistant.sub': 'Ask about sales, stock and orders in Arabic or English — answers are computed from the live system data.',
    'assistant.placeholder': 'Type your question… e.g. sales this month', 'assistant.send': 'Send', 'assistant.clear': 'Clear chat', 'assistant.thinking': 'Calculating…',
    'assistant.how': 'How I computed this', 'assistant.you': 'You', 'assistant.bot': 'Assistant', 'assistant.quick': 'Quick questions',
    'assistant.welcome': 'Hi! I am the management assistant. Pick a quick question or type your own — I understand periods like "this month" and "last 30 days".',
    'assistant.q.sales': 'Sales this month', 'assistant.q.customers': 'Top customers', 'assistant.q.late': 'Late orders', 'assistant.q.stock': 'Low stock',
    'assistant.q.profit': 'Profit last 30 days', 'assistant.q.forecast': 'Delivery forecast', 'assistant.q.stages': 'Orders by stage',
    'assistant.error': 'Could not get an answer, please try again.', 'assistant.badge': 'Local rules engine',
  },
};
