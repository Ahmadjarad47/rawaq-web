import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';

/** API problem codes of the operations module (production, quality, delivery) -> i18n keys (OPS_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'Station.NotFound': 'ops.err.stationNotFound',
  'Station.InvalidCapacity': 'ops.err.capacity',
  'Station.NameInvalid': 'ops.err.name',
  'Station.KindInvalid': 'ops.err.kind',
  'Station.SortOrderInvalid': 'ops.err.sortOrder',
  'Inspection.NotFound': 'ops.err.inspectionNotFound',
  'Inspection.OrderNotInQuality': 'ops.err.orderNotInQuality',
  'Inspection.OrderNotFound': 'ops.err.orderNotFound',
  'Inspection.NoResults': 'ops.err.noResults',
  'Inspection.UnknownItem': 'ops.err.unknownItem',
  'Inspection.DuplicateItem': 'ops.err.duplicateItem',
  'Inspection.InspectorInvalid': 'ops.err.inspector',
  'Inspection.NotesInvalid': 'ops.err.notes',
  'Inspection.DateInvalid': 'ops.err.inspectionDate',
  'Inspection.OutcomeInvalid': 'ops.err.outcome',
  'Team.NotFound': 'ops.err.teamNotFound',
  'Team.NoMembers': 'ops.err.noMembers',
  'Team.KindLocked': 'ops.err.kindLocked',
  'Team.NameInvalid': 'ops.err.name',
  'Team.KindInvalid': 'ops.err.kind',
  'Team.MemberInvalid': 'ops.err.member',
  'Job.NotFound': 'ops.err.jobNotFound',
  'Job.Weekend': 'ops.err.weekend',
  'Job.OrderNotReady': 'ops.err.orderNotReady',
  'Job.OrderNotFound': 'ops.err.orderNotFound',
  'Job.OrderCancelled': 'ops.err.orderCancelled',
  'Job.AlreadyScheduled': 'ops.err.alreadyScheduled',
  'Job.InvalidTransition': 'ops.err.invalidTransition',
  'Job.NotEditable': 'ops.err.jobNotEditable',
  'Job.NotDeletable': 'ops.err.jobNotDeletable',
  'Job.KindMismatch': 'ops.err.kindMismatch',
  'Job.TeamNotFound': 'ops.err.teamNotFound',
  'Job.TeamInactive': 'ops.err.teamInactive',
  'Job.DateInvalid': 'ops.err.jobDate',
  'Job.WindowInvalid': 'ops.err.window',
  'Job.StatusInvalid': 'ops.err.status',
  'Job.AddressInvalid': 'ops.err.address',
  'Job.NotesInvalid': 'ops.err.notes',
  // part 15 R14 (the text is registered by the attachments i18n, which the job dialog loads)
  'Job.SignatureRequired': 'files.err.signatureRequired',
  'Conflict.Duplicate': 'ops.err.duplicate',
  'Concurrency.Stale': 'ops.err.stale',
  'RateLimit.Exceeded': 'crm.err.rate',
  'Network.Unreachable': 'crm.err.network',
  // part 16: teams with capacity and user links, the calendar, the holidays
  'Team.CapacityInvalid': 'ops.err.teamCapacity',
  'Team.UserDuplicate': 'ops.err.userDuplicate',
  'Team.UserNotFound': 'ops.err.userNotFound',
  'Calendar.RangeInvalid': 'ops.err.calendarRange',
  'Holiday.Duplicate': 'ops.err.holidayDuplicate',
  'Holiday.NameInvalid': 'ops.err.holidayName',
  'Holiday.DateInvalid': 'ops.err.holidayDate',
  'Holiday.NotFound': 'ops.err.holidayNotFound',
};

/** a stale version (412/428): the caller re-reads its rows and shows `ops.err.stale` */
export const isOpsStale = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.code === 'Concurrency.Stale'; };
/** the state moved elsewhere (stale version, a job already done, an order that left the stage...): the caller re-reads */
export const isOpsConflict = (e: unknown): boolean => { const a = ApiError.from(e); return isOpsStale(e) || a.status === 409 || a.status === 404; };

/** the total of `usage:[{source,n}]` of a 409 `Team.InUse` */
export function teamUsage(e: unknown): number {
  const u = (ApiError.from(e).body as { usage?: { n: number }[] } | undefined)?.usage;
  return Array.isArray(u) ? u.reduce((s, x) => s + (x.n || 0), 0) : 0;
}

/** user-facing text of an operations failure: known codes get our (ar/en) words, 400s the server's per-field messages, the rest the server detail */
export function opsErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  if (a.code === 'Team.InUse') return i18n.t('ops.err.teamInUse', { n: teamUsage(e) });
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (isOpsStale(e)) return i18n.t('ops.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('ops.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const OPS_ERR_MESSAGES: Messages = {
  ar: {
    'ops.err.stale': 'تم تعديل هذا السجل من مكان آخر. أُعيد تحميل البيانات، حاول مرة أخرى.', 'ops.err.notFound': 'السجل غير موجود (ربما حُذف)',
    'ops.err.duplicate': 'السجل موجود مسبقاً', 'ops.err.name': 'الاسم غير صالح', 'ops.err.kind': 'النوع غير صالح', 'ops.err.notes': 'الملاحظات طويلة جداً',
    'ops.err.stationNotFound': 'المحطة غير موجودة', 'ops.err.capacity': 'الطاقة اليومية يجب أن تكون بين 1 و1000 باب', 'ops.err.sortOrder': 'ترتيب العرض غير صالح',
    'ops.err.inspectionNotFound': 'الفحص غير موجود',
    'ops.err.orderNotInQuality': 'الطلب ليس في مرحلة فحص الجودة (ربما تغيّرت مرحلته). أُعيد تحميل القائمة.', 'ops.err.orderNotFound': 'الطلب غير موجود',
    'ops.err.noResults': 'أضف نتيجة فحص واحدة على الأقل', 'ops.err.unknownItem': 'أحد بنود الفحص غير موجود في القائمة', 'ops.err.duplicateItem': 'بند فحص مكرر',
    'ops.err.inspector': 'اسم المفتش مطلوب (حتى 80 حرفاً)', 'ops.err.inspectionDate': 'تاريخ الفحص غير صالح (لا يتجاوز اليوم)', 'ops.err.outcome': 'نتيجة الفحص غير صالحة',
    'ops.err.teamNotFound': 'الفريق غير موجود', 'ops.err.noMembers': 'أضف عضواً واحداً على الأقل للفريق', 'ops.err.member': 'اسم عضو الفريق غير صالح',
    'ops.err.kindLocked': 'لا يمكن تغيير نوع فريق له مهام', 'ops.err.teamInUse': 'لا يمكن حذف هذا الفريق: له {n} مهمة. عطّله بدلاً من ذلك.',
    'ops.err.jobNotFound': 'المهمة غير موجودة', 'ops.err.weekend': 'لا تُجدول المهام يوم الجمعة أو السبت',
    'ops.err.orderNotReady': 'الطلب غير جاهز لهذه المهمة (توصيل: جاهز للتسليم، تركيب: تم التسليم). أُعيد تحميل القائمة.',
    'ops.err.orderCancelled': 'الطلب ملغي', 'ops.err.alreadyScheduled': 'هذا الطلب له مهمة قائمة من نفس النوع',
    'ops.err.invalidTransition': 'لا يمكن الانتقال إلى هذه الحالة من الحالة الحالية', 'ops.err.jobNotEditable': 'لا يمكن تعديل مهمة منجزة',
    'ops.err.jobNotDeletable': 'لا تُحذف إلا المهام المجدولة أو الفاشلة', 'ops.err.kindMismatch': 'نوع المهمة لا يطابق نوع الفريق',
    'ops.err.teamInactive': 'الفريق معطّل: اختر فريقاً نشطاً', 'ops.err.jobDate': 'تاريخ المهمة غير صالح', 'ops.err.window': 'الفترة غير صالحة',
    'ops.err.status': 'الحالة غير صالحة', 'ops.err.address': 'العنوان مطلوب (حتى 200 حرف)',
    'ops.err.teamCapacity': 'طاقة الفريق اليومية من 1 إلى 20 مهمة', 'ops.err.userDuplicate': 'نفس المستخدم مربوط بعضوين في الفريق', 'ops.err.userNotFound': 'المستخدم المربوط غير موجود',
    'ops.err.calendarRange': 'فترة التقويم غير صالحة (حتى 42 يوماً)', 'ops.err.holidayDuplicate': 'يوجد عطلة مسجّلة في هذا اليوم', 'ops.err.holidayName': 'اسم العطلة مطلوب (حتى 80 حرفاً)',
    'ops.err.holidayDate': 'تاريخ العطلة مطلوب', 'ops.err.holidayNotFound': 'العطلة غير موجودة',
  },
  en: {
    'ops.err.stale': 'This record was changed elsewhere. The data was reloaded, please try again.', 'ops.err.notFound': 'Record not found (it may have been deleted)',
    'ops.err.duplicate': 'This record already exists', 'ops.err.name': 'The name is not valid', 'ops.err.kind': 'The type is not valid', 'ops.err.notes': 'The notes are too long',
    'ops.err.stationNotFound': 'Station not found', 'ops.err.capacity': 'Daily capacity must be between 1 and 1000 doors', 'ops.err.sortOrder': 'The display order is not valid',
    'ops.err.inspectionNotFound': 'Inspection not found',
    'ops.err.orderNotInQuality': 'The order is not in the quality stage (its stage may have changed). The list was reloaded.', 'ops.err.orderNotFound': 'Order not found',
    'ops.err.noResults': 'Add at least one inspection result', 'ops.err.unknownItem': 'A checklist item does not exist', 'ops.err.duplicateItem': 'A checklist item appears twice',
    'ops.err.inspector': 'The inspector name is required (up to 80 characters)', 'ops.err.inspectionDate': 'The inspection date is not valid (not after today)', 'ops.err.outcome': 'The outcome is not valid',
    'ops.err.teamNotFound': 'Team not found', 'ops.err.noMembers': 'Add at least one team member', 'ops.err.member': 'A team member name is not valid',
    'ops.err.kindLocked': 'A team that has jobs cannot change its type', 'ops.err.teamInUse': 'This team cannot be deleted: it has {n} jobs. Deactivate it instead.',
    'ops.err.jobNotFound': 'Job not found', 'ops.err.weekend': 'Jobs cannot be scheduled on Friday or Saturday',
    'ops.err.orderNotReady': 'The order is not ready for this job (delivery: Ready, installation: Delivered). The list was reloaded.',
    'ops.err.orderCancelled': 'The order is cancelled', 'ops.err.alreadyScheduled': 'This order already has a live job of this type',
    'ops.err.invalidTransition': 'The job cannot move to this status from its current one', 'ops.err.jobNotEditable': 'A completed job cannot be edited',
    'ops.err.jobNotDeletable': 'Only planned or failed jobs can be deleted', 'ops.err.kindMismatch': 'The job type does not match the team type',
    'ops.err.teamInactive': 'The team is inactive: pick an active one', 'ops.err.jobDate': 'The job date is not valid', 'ops.err.window': 'The time window is not valid',
    'ops.err.status': 'The status is not valid', 'ops.err.address': 'The address is required (up to 200 characters)',
    'ops.err.teamCapacity': 'The daily capacity of a team is 1 to 20 jobs', 'ops.err.userDuplicate': 'The same user is linked to two members of the team', 'ops.err.userNotFound': 'The linked user does not exist',
    'ops.err.calendarRange': 'The calendar period is not valid (up to 42 days)', 'ops.err.holidayDuplicate': 'There is already a holiday on this day', 'ops.err.holidayName': 'The holiday name is required (up to 80 characters)',
    'ops.err.holidayDate': 'The holiday date is required', 'ops.err.holidayNotFound': 'Holiday not found',
  },
};
