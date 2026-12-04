import { Messages } from '../../../core/i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'delivery.sub': 'جدولة التوصيل والتركيب وتتبع الفرق',
    'delivery.kpi.today': 'مهام اليوم', 'delivery.kpi.week': 'مهام هذا الأسبوع', 'delivery.kpi.failed': 'مهام فاشلة', 'delivery.kpi.open': 'مهام مفتوحة',
    'delivery.week': 'الأسبوع', 'delivery.prev': 'السابق', 'delivery.next': 'التالي', 'delivery.thisWeek': 'هذا الأسبوع', 'delivery.team': 'الفريق',
    'delivery.weekend': 'عطلة', 'delivery.addJob': 'مهمة جديدة', 'delivery.addHere': 'إضافة مهمة', 'delivery.noTeams': 'لا توجد فرق',
    'delivery.kind.delivery': 'توصيل', 'delivery.kind.installation': 'تركيب',
    'delivery.window.am': 'صباحًا', 'delivery.window.pm': 'مساءً',
    'delivery.status.planned': 'مجدولة', 'delivery.status.on_the_way': 'في الطريق', 'delivery.status.done': 'منجزة', 'delivery.status.failed': 'فاشلة',
    'delivery.toSchedule': 'جاهزة للجدولة', 'delivery.toScheduleEmpty': 'لا توجد طلبات بانتظار الجدولة', 'delivery.toScheduleEmptyText': 'الطلبات الجاهزة للتسليم أو التركيب بدون مهمة ستظهر هنا.',
    'delivery.schedule': 'جدولة', 'delivery.due': 'التسليم',
    'delivery.newJob': 'مهمة جديدة', 'delivery.editJob': 'تعديل المهمة', 'delivery.order': 'الطلب', 'delivery.pickOrder': 'اختر الطلب',
    'delivery.jobKind': 'نوع المهمة', 'delivery.date': 'التاريخ', 'delivery.window': 'الفترة', 'delivery.address': 'العنوان', 'delivery.notes': 'ملاحظات',
    'delivery.status': 'الحالة', 'delivery.noOrders': 'لا توجد طلبات جاهزة للجدولة (مرحلة جاهز أو تم التسليم).',
    'delivery.errOrder': 'اختر الطلب', 'delivery.errTeam': 'اختر الفريق', 'delivery.errDate': 'حدد التاريخ', 'delivery.errAddress': 'أدخل العنوان',
    'delivery.completeHint': 'عند الإنجاز سينتقل الطلب إلى «{stage}».',
    'delivery.confirmDelete': 'حذف هذه المهمة؟',
    'delivery.log.created': 'جدولة {kind} للطلب {id}', 'delivery.log.done': 'اكتمل {kind} الطلب {id} — {stage}', 'delivery.log.failed': 'فشل {kind} الطلب {id}',
  },
  en: {
    'delivery.sub': 'Schedule deliveries and installations by team',
    'delivery.kpi.today': 'Jobs today', 'delivery.kpi.week': 'Jobs this week', 'delivery.kpi.failed': 'Failed jobs', 'delivery.kpi.open': 'Open jobs',
    'delivery.week': 'Week', 'delivery.prev': 'Previous', 'delivery.next': 'Next', 'delivery.thisWeek': 'This week', 'delivery.team': 'Team',
    'delivery.weekend': 'Weekend', 'delivery.addJob': 'New job', 'delivery.addHere': 'Add job', 'delivery.noTeams': 'No teams',
    'delivery.kind.delivery': 'Delivery', 'delivery.kind.installation': 'Installation',
    'delivery.window.am': 'Morning', 'delivery.window.pm': 'Afternoon',
    'delivery.status.planned': 'Planned', 'delivery.status.on_the_way': 'On the way', 'delivery.status.done': 'Done', 'delivery.status.failed': 'Failed',
    'delivery.toSchedule': 'Ready to schedule', 'delivery.toScheduleEmpty': 'Nothing waiting to be scheduled', 'delivery.toScheduleEmptyText': 'Orders ready for delivery or installation without a job appear here.',
    'delivery.schedule': 'Schedule', 'delivery.due': 'Due',
    'delivery.newJob': 'New job', 'delivery.editJob': 'Edit job', 'delivery.order': 'Order', 'delivery.pickOrder': 'Select an order',
    'delivery.jobKind': 'Job type', 'delivery.date': 'Date', 'delivery.window': 'Window', 'delivery.address': 'Address', 'delivery.notes': 'Notes',
    'delivery.status': 'Status', 'delivery.noOrders': 'No orders ready to schedule (Ready or Delivered stage).',
    'delivery.errOrder': 'Select an order', 'delivery.errTeam': 'Select a team', 'delivery.errDate': 'Pick a date', 'delivery.errAddress': 'Enter the address',
    'delivery.completeHint': 'On completion the order moves to "{stage}".',
    'delivery.confirmDelete': 'Delete this job?',
    'delivery.log.created': '{kind} scheduled for {id}', 'delivery.log.done': '{kind} completed for {id} — {stage}', 'delivery.log.failed': '{kind} failed for {id}',
  },
};

/** Activity-log text in both languages (the log stores ar + en). */
export const logPair = (key: string, p: (l: 'ar' | 'en') => Record<string, string | number>): [string, string] => {
  const f = (l: 'ar' | 'en') => Object.entries(p(l)).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), MESSAGES[l][key] ?? key);
  return [f('ar'), f('en')];
};
