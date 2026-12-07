import { Messages } from '../../../core/i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'production.sub': 'تخطيط الطاقة الإنتاجية وطابور الطلبات',
    'production.kpi.capacity': 'الطاقة اليومية للخط', 'production.kpi.capacityHint': 'باب / يوم (أبطأ محطة)',
    'production.kpi.queue': 'طلبات في الطابور', 'production.kpi.doors': 'أبواب قيد التخطيط',
    'production.kpi.over': 'أيام تتجاوز الطاقة', 'production.kpi.overHint': 'خلال 14 يوم عمل',
    'production.board': 'الطاقة مقابل الحمل — 14 يوم عمل', 'production.boardHint': 'الأبواب المخططة لكل محطة يوميًا (الجمعة والسبت عطلة)',
    'production.station': 'المحطة', 'production.over': 'تجاوز الطاقة', 'production.doorsDay': 'باب/يوم',
    'production.queue': 'طابور الإنتاج', 'production.queueHint': 'الطلبات النشطة مرتبة حسب تاريخ التسليم',
    'production.order': 'الطلب', 'production.customer': 'العميل', 'production.doors': 'الأبواب', 'production.due': 'التسليم',
    'production.eta': 'الانتهاء المتوقع', 'production.progress': 'التقدم', 'production.stage': 'المرحلة',
    'production.start': 'بدء الإنتاج', 'production.started': 'بدأ الإنتاج للطلب {id}', 'production.late': 'متأخر {n} يوم',
    'production.onTime': 'في الموعد', 'production.empty': 'لا توجد طلبات في الطابور', 'production.emptyText': 'ستظهر هنا الطلبات النشطة في مرحلتي القياس والإنتاج.',
    'production.stations': 'محطات الإنتاج', 'production.editStation': 'تعديل المحطة', 'production.newStation': 'محطة جديدة', 'production.addStation': 'محطة جديدة', 'production.confirmDelete': 'حذف هذه المحطة؟', 'production.capacity': 'الطاقة (باب/يوم)',
    'production.stationName': 'اسم المحطة (عربي)', 'production.stationNameEn': 'اسم المحطة (إنجليزي)', 'production.kind': 'نوع المحطة',
    'production.stationActive': 'المحطة تعمل', 'production.capacityInvalid': 'أدخل طاقة صحيحة (1 أو أكثر)',
    'production.log.start': 'بدأ إنتاج الطلب {id}', 'production.log.cap': 'تعديل طاقة محطة {name} إلى {n} باب/يوم',
    'production.kind.cutting': 'قص', 'production.kind.assembly': 'تجميع', 'production.kind.finishing': 'تشطيب', 'production.kind.packing': 'تعبئة',
    'production.noStations': 'لا توجد محطات نشطة — الطاقة صفر',
  },
  en: {
    'production.sub': 'Capacity planning and the order queue',
    'production.kpi.capacity': 'Daily line capacity', 'production.kpi.capacityHint': 'doors / day (slowest station)',
    'production.kpi.queue': 'Orders in queue', 'production.kpi.doors': 'Doors being planned',
    'production.kpi.over': 'Over-capacity days', 'production.kpi.overHint': 'within 14 working days',
    'production.board': 'Capacity vs load — 14 working days', 'production.boardHint': 'Planned doors per station per day (Fri & Sat are the weekend)',
    'production.station': 'Station', 'production.over': 'Over capacity', 'production.doorsDay': 'doors/day',
    'production.queue': 'Production queue', 'production.queueHint': 'Active orders sorted by due date',
    'production.order': 'Order', 'production.customer': 'Customer', 'production.doors': 'Doors', 'production.due': 'Due',
    'production.eta': 'Est. finish', 'production.progress': 'Progress', 'production.stage': 'Stage',
    'production.start': 'Start production', 'production.started': 'Production started for {id}', 'production.late': '{n} days late',
    'production.onTime': 'On time', 'production.empty': 'The queue is empty', 'production.emptyText': 'Active orders in the measure and production stages will appear here.',
    'production.stations': 'Stations', 'production.editStation': 'Edit station', 'production.newStation': 'New station', 'production.addStation': 'New station', 'production.confirmDelete': 'Delete this station?', 'production.capacity': 'Capacity (doors/day)',
    'production.stationName': 'Station name (Arabic)', 'production.stationNameEn': 'Station name (English)', 'production.kind': 'Station kind',
    'production.stationActive': 'Station is running', 'production.capacityInvalid': 'Enter a valid capacity (1 or more)',
    'production.log.start': 'Production started for {id}', 'production.log.cap': 'Station {name} capacity set to {n} doors/day',
    'production.kind.cutting': 'Cutting', 'production.kind.assembly': 'Assembly', 'production.kind.finishing': 'Finishing', 'production.kind.packing': 'Packing',
    'production.noStations': 'No active stations — capacity is zero',
  },
};

/** Activity-log text in both languages (the log stores ar + en). */
export const logText = (key: string, params: Record<string, string | number> = {}): [string, string] => {
  const f = (d: Record<string, string>) => Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), d[key] ?? key);
  return [f(MESSAGES.ar), f(MESSAGES.en)];
};
