import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';

/** API problem codes of the after-sales module -> i18n keys (ASF_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'DoorUnit.NotFound': 'asf.err.doorNotFound',
  'DoorUnit.OrderCancelled': 'asf.err.orderCancelled',
  'DoorUnit.NotInOrder': 'asf.err.notInOrder',
  'DoorUnit.Invalid': 'asf.err.doorInvalid',
  'DoorUnit.NoneForOrder': 'asf.err.noneForOrder',
  'DoorUnit.Inactive': 'asf.err.doorInactive',
  'DoorUnit.ReasonRequired': 'asf.err.doorReason',
  'DoorUnit.AlreadyInactive': 'asf.err.doorAlreadyInactive',
  'DoorUnit.AlreadyActive': 'asf.err.doorAlreadyActive',
  'DoorUnit.HasLiveTicket': 'asf.err.doorLiveTicket',
  'ServiceTicket.NotFound': 'asf.err.ticketNotFound',
  'ServiceTicket.Invalid': 'asf.err.invalid',
  'ServiceTicket.ChargeInWarranty': 'asf.err.chargeInWarranty',
  'ServiceTicket.ChargeInvalid': 'asf.err.chargeInvalid',
  'ServiceTicket.InvalidTransition': 'asf.err.transition',
  'ServiceTicket.ScheduleInvalid': 'asf.err.schedule',
  'ServiceTicket.ResolutionRequired': 'asf.err.resolution',
  'ServiceTicket.OrderNotInstalled': 'asf.err.notInstalled',
  'ServiceTicket.OrderNotFound': 'asf.err.orderNotFound',
  'ServiceTicket.NotDeletable': 'asf.err.notDeletable',
  'ServiceTicket.NotEditable': 'asf.err.notEditable',
  'ServiceTicket.AlreadyOpen': 'asf.err.alreadyOpen',
  'Team.Inactive': 'asf.err.teamInactive',
  'Document.InvalidLayout': 'asf.err.layout',
  'Settings.AftersalesInvalid': 'asf.err.settings',
  'Lookup.WarrantyInvalid': 'asf.err.familyWarranty',
  'Concurrency.Stale': 'asf.err.stale',
  'Concurrency.PreconditionRequired': 'asf.err.stale',
};

/** a stale version or a state that moved elsewhere (412/428/409/404): the caller re-reads the record */
export const isAftersalesConflict = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.status === 409 || a.status === 404; };

export function asfErrorText(e: unknown, i18n: I18n): string {
  const a = ApiError.from(e);
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (a.status === 412 || a.status === 428) return i18n.t('asf.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('asf.err.ticketNotFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const ASF_ERR_MESSAGES: Messages = {
  ar: {
    'asf.err.doorNotFound': 'الباب غير موجود', 'asf.err.orderCancelled': 'طلب هذا الباب ملغى، فلا يُفتح طلب صيانة عليه', 'asf.err.notInOrder': 'الباب المختار لا يتبع هذا الطلب',
    'asf.err.doorInvalid': 'تاريخ التركيب لا يتجاوز اليوم، ومدة الضمان من 0 إلى 120 شهراً، وموعد الصيانة لا يسبق التركيب', 'asf.err.noneForOrder': 'لا توجد أبواب مركّبة لهذا الطلب بعد',
    'asf.err.ticketNotFound': 'طلب الصيانة غير موجود (ربما حُذف)', 'asf.err.invalid': 'تحقق من الاسم (حرفان على الأقل) والهاتف (7 أرقام على الأقل) ووصف المشكلة (10 أحرف على الأقل)',
    'asf.err.chargeInWarranty': 'لا يُسجَّل مبلغ على زيارة ضمن الضمان', 'asf.err.chargeInvalid': 'المبلغ صفر أو أكثر بثلاث خانات عشرية على الأكثر',
    'asf.err.transition': 'لا يمكن الانتقال إلى هذه الحالة من الحالة الحالية', 'asf.err.schedule': 'الموعد من اليوم فصاعداً وفي يوم عمل، والفترة والفريق مطلوبان',
    'asf.err.resolution': 'اكتب ما تم في الزيارة (أو سبب الإغلاق) من 3 إلى 500 حرف', 'asf.err.notInstalled': 'الطلب ملغى أو لم يُركَّب بعد',
    'asf.err.orderNotFound': 'الطلب غير موجود', 'asf.err.notDeletable': 'يُحذف الطلب المفتوح أو الملغى الذي لا زيارة له فقط', 'asf.err.notEditable': 'طلب الصيانة المنتهي لا يُعدَّل',
    'asf.err.alreadyOpen': 'لهذا الباب طلب صيانة قائم. عدّله أو أنهِه أولاً', 'asf.err.teamInactive': 'الفريق معطّل، اختر فريقاً فعّالاً',
    'asf.err.layout': 'شكل الورقة: ورقة A4 أو ستيكر حراري', 'asf.err.settings': 'مدة الضمان من 0 إلى 120 شهراً وفترة الصيانة من 0 إلى 60',
    'asf.err.familyWarranty': 'مدة ضمان العائلة من 0 إلى 120 شهراً', 'asf.err.stale': 'تم تعديل هذا السجل من مكان آخر. أُعيد تحميله، حاول مرة أخرى.',
    'asf.err.doorInactive': 'هذا الباب موقوف (أُزيل أو استُبدل)، فلا يُفتح عليه طلب صيانة', 'asf.err.doorReason': 'اكتب سبب إيقاف الباب من 3 إلى 200 حرف',
    'asf.err.doorAlreadyInactive': 'هذا الباب موقوف أصلاً', 'asf.err.doorAlreadyActive': 'هذا الباب فعّال أصلاً', 'asf.err.doorLiveTicket': 'لهذا الباب طلب صيانة قائم. أنهِه أو ألغِه قبل إيقاف الباب',
  },
  en: {
    'asf.err.doorNotFound': 'Door not found', 'asf.err.orderCancelled': 'The order of this door is cancelled, so no service request can be opened', 'asf.err.notInOrder': 'The chosen door does not belong to this order',
    'asf.err.doorInvalid': 'The install day is not in the future, the warranty is 0 to 120 months and the maintenance day is not before the install day', 'asf.err.noneForOrder': 'This order has no installed doors yet',
    'asf.err.ticketNotFound': 'Service request not found (it may have been deleted)', 'asf.err.invalid': 'Check the name (2 characters at least), the phone (7 digits at least) and the problem (10 characters at least)',
    'asf.err.chargeInWarranty': 'No amount is recorded on a visit in warranty', 'asf.err.chargeInvalid': 'The amount is zero or more with three decimals at most',
    'asf.err.transition': 'This status cannot follow the current one', 'asf.err.schedule': 'The visit is today or later and on a working day; a half of the day and a team are required',
    'asf.err.resolution': 'Write what was done in the visit (or why it was closed), 3 to 500 characters', 'asf.err.notInstalled': 'The order is cancelled or not installed yet',
    'asf.err.orderNotFound': 'Order not found', 'asf.err.notDeletable': 'Only an open request, or a cancelled one with no visit, can be deleted', 'asf.err.notEditable': 'A finished service request cannot be edited',
    'asf.err.alreadyOpen': 'This door already has a live service request. Edit or finish it first', 'asf.err.teamInactive': 'The team is inactive, choose an active one',
    'asf.err.layout': 'The paper is an A4 sheet or a thermal label', 'asf.err.settings': 'The warranty is 0 to 120 months and the maintenance interval is 0 to 60',
    'asf.err.familyWarranty': 'The warranty of a family is 0 to 120 months', 'asf.err.stale': 'This record was changed elsewhere. It was reloaded, please try again.',
    'asf.err.doorInactive': 'This door is out of service (removed or replaced), so no service request can be opened on it', 'asf.err.doorReason': 'Write why the door is taken out of service, 3 to 200 characters',
    'asf.err.doorAlreadyInactive': 'This door is already out of service', 'asf.err.doorAlreadyActive': 'This door is already in service', 'asf.err.doorLiveTicket': 'This door has a live service request. Finish or cancel it before taking the door out of service',
  },
};
