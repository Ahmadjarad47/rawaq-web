import { Messages } from '../../../core/i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'quality.sub': 'فحص الطلبات قبل التسليم وتتبع العيوب',
    'quality.kpi.fpy': 'نسبة النجاح من أول فحص', 'quality.kpi.fpyHint': 'طلبات نجحت من أول مرة',
    'quality.kpi.waiting': 'بانتظار الفحص', 'quality.kpi.rejects': 'حالات رفض', 'quality.kpi.reworks': 'إعادة تصنيع',
    'quality.waiting': 'طلبات بانتظار الفحص', 'quality.waitingEmpty': 'لا توجد طلبات بانتظار الفحص', 'quality.waitingEmptyText': 'عند انتقال طلب إلى مرحلة فحص الجودة سيظهر هنا.',
    'quality.order': 'الطلب', 'quality.customer': 'العميل', 'quality.doors': 'الأبواب', 'quality.due': 'التسليم', 'quality.rejectCount': 'مرات الرفض',
    'quality.inspect': 'فحص', 'quality.inspectTitle': 'فحص الجودة — {id}',
    'quality.inspector': 'اسم المفتش', 'quality.checklist': 'قائمة الفحص', 'quality.note': 'ملاحظة العيب', 'quality.defects': 'العيوب',
    'quality.outcome': 'النتيجة', 'quality.outcome.pass': 'نجاح', 'quality.outcome.rework': 'إعادة تصنيع', 'quality.outcome.reject': 'رفض',
    'quality.outcomeHint.pass': 'ينتقل الطلب إلى «جاهز للتسليم».', 'quality.outcomeHint.rework': 'يعود الطلب إلى مرحلة الإنتاج.', 'quality.outcomeHint.reject': 'يبقى الطلب في فحص الجودة مع تسجيل رفض.',
    'quality.passWithDefects': 'لا يمكن اعتماد النجاح مع وجود عيوب — اختر إعادة تصنيع أو رفض.',
    'quality.submit': 'تسجيل الفحص', 'quality.saved': 'تم تسجيل الفحص: {o}',
    'quality.defectsByType': 'العيوب حسب البند', 'quality.noDefects': 'لا عيوب مسجلة', 'quality.noDefectsText': 'ستظهر هنا البنود الأكثر فشلًا.',
    'quality.history': 'سجل الفحوصات', 'quality.historyEmpty': 'لا توجد فحوصات بعد', 'quality.historyEmptyText': 'سيظهر هنا كل فحص يتم تسجيله.',
    'quality.date': 'التاريخ', 'quality.result': 'النتيجة', 'quality.inspectionNotes': 'ملاحظات',
    'quality.cat.dimension': 'المقاسات', 'quality.cat.surface': 'السطح', 'quality.cat.hardware': 'الإكسسوارات', 'quality.cat.finish': 'التشطيب', 'quality.cat.packaging': 'التغليف',
    'quality.log': 'فحص جودة {id}: {o}',
  },
  en: {
    'quality.sub': 'Pre-delivery inspections and defect tracking',
    'quality.kpi.fpy': 'First-pass yield', 'quality.kpi.fpyHint': 'orders passing first inspection',
    'quality.kpi.waiting': 'Awaiting inspection', 'quality.kpi.rejects': 'Rejects', 'quality.kpi.reworks': 'Reworks',
    'quality.waiting': 'Orders awaiting inspection', 'quality.waitingEmpty': 'Nothing waiting for inspection', 'quality.waitingEmptyText': 'Orders that reach the quality stage will show up here.',
    'quality.order': 'Order', 'quality.customer': 'Customer', 'quality.doors': 'Doors', 'quality.due': 'Due', 'quality.rejectCount': 'Rejects so far',
    'quality.inspect': 'Inspect', 'quality.inspectTitle': 'Quality inspection — {id}',
    'quality.inspector': 'Inspector name', 'quality.checklist': 'Checklist', 'quality.note': 'Defect note', 'quality.defects': 'Defects',
    'quality.outcome': 'Outcome', 'quality.outcome.pass': 'Pass', 'quality.outcome.rework': 'Rework', 'quality.outcome.reject': 'Reject',
    'quality.outcomeHint.pass': 'The order moves to "Ready".', 'quality.outcomeHint.rework': 'The order goes back to production.', 'quality.outcomeHint.reject': 'The order stays in quality check and a reject is recorded.',
    'quality.passWithDefects': 'Cannot pass with defects — choose rework or reject.',
    'quality.submit': 'Record inspection', 'quality.saved': 'Inspection recorded: {o}',
    'quality.defectsByType': 'Defects by checklist item', 'quality.noDefects': 'No defects recorded', 'quality.noDefectsText': 'The most failed checks will appear here.',
    'quality.history': 'Inspection history', 'quality.historyEmpty': 'No inspections yet', 'quality.historyEmptyText': 'Every recorded inspection will appear here.',
    'quality.date': 'Date', 'quality.result': 'Outcome', 'quality.inspectionNotes': 'Notes',
    'quality.cat.dimension': 'Dimensions', 'quality.cat.surface': 'Surface', 'quality.cat.hardware': 'Hardware', 'quality.cat.finish': 'Finish', 'quality.cat.packaging': 'Packaging',
    'quality.log': 'Quality check {id}: {o}',
  },
};

/** Activity-log text in both languages (the log stores ar + en). */
export const logText = (key: string, params: Record<string, string | number> = {}): [string, string] => {
  const f = (d: Record<string, string>) => Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), d[key] ?? key);
  return [f(MESSAGES.ar), f(MESSAGES.en)];
};
