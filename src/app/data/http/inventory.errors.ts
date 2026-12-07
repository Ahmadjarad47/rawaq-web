import { I18n, Messages } from '../../core/i18n/i18n.service';
import { ApiError } from './api-client';
import { validationMessages } from './crm.errors';
import { shortagesFromError } from './inventory.mapper';

/** API problem codes of the inventory module -> i18n keys (INVENTORY_ERR_MESSAGES below; the generic `crm.err.*` texts come from CRM_ERR_MESSAGES) */
const KEYS: Record<string, string> = {
  'StockItem.NotFound': 'inv.err.itemNotFound',
  'StockItem.Inactive': 'inv.err.itemInactive',
  'StockItem.MaterialKeyTaken': 'inv.err.materialKeyTaken',
  'StockItem.QtyNotEditable': 'inv.err.qtyNotEditable',
  'StockItem.UnknownCategory': 'inv.err.unknownCategory',
  'StockItem.InactiveCategory': 'inv.err.unknownCategory',
  'StockMove.InvalidQty': 'inv.err.moveQty',
  'StockMove.InvalidDate': 'inv.err.moveDate',
  'StockMove.InvalidText': 'inv.err.moveText',
  'StockMove.BalanceTooLarge': 'inv.err.balanceTooLarge',
  'Voucher.NotFound': 'inv.err.voucherNotFound',
  'Voucher.NoLines': 'inv.err.voucherNoLines',
  'Voucher.NotDraft': 'inv.err.voucherNotDraft',
  'Voucher.AlreadyCancelled': 'inv.err.voucherCancelled',
  'Voucher.OrderNotFound': 'inv.err.voucherOrderNotFound',
  'Voucher.OrderNotActive': 'inv.err.voucherOrderNotActive',
  'Voucher.ItemNotFound': 'inv.err.itemNotFound',
  'Voucher.LineInvalid': 'inv.err.lineInvalid',
  'Voucher.TooManyLines': 'inv.err.tooManyLines',
  'PurchaseOrder.NotFound': 'inv.err.poNotFound',
  'PurchaseOrder.InvalidTransition': 'inv.err.poTransition',
  'PurchaseOrder.NotEditable': 'inv.err.poNotEditable',
  'PurchaseOrder.NotDeletable': 'inv.err.poNotDeletable',
  'PurchaseOrder.SupplierRequired': 'inv.err.poSupplier',
  'PurchaseOrder.NoLines': 'inv.err.poNoLines',
  'PurchaseOrder.DuplicateItem': 'inv.err.poDuplicate',
  'PurchaseOrder.ItemNotFound': 'inv.err.itemNotFound',
  'PurchaseOrder.LineInvalid': 'inv.err.lineInvalid',
  'PurchaseOrder.TooManyLines': 'inv.err.tooManyLines',
  'PurchaseOrder.TotalTooLarge': 'inv.err.poTotalTooLarge',
  'PurchaseOrder.DateInvalid': 'inv.err.poDates',
  'PurchaseOrder.NothingToSuggest': 'inv.err.nothingToSuggest',
  'Concurrency.Stale': 'inv.err.stale',
  'RateLimit.Exceeded': 'crm.err.rate',
  'Network.Unreachable': 'crm.err.network',
};

export const isInventoryStale = (e: unknown): boolean => { const a = ApiError.from(e); return a.status === 412 || a.status === 428 || a.code === 'Concurrency.Stale'; };
/** the state moved elsewhere (stale version, an already-issued voucher, a sent PO...): the caller re-reads its rows */
export const isInventoryConflict = (e: unknown): boolean => { const a = ApiError.from(e); return isInventoryStale(e) || a.status === 409 || a.status === 404; };

/** the total of `usage:[{source,n}]` of a 409 `StockItem.InUse` */
export function stockUsage(e: unknown): number {
  const u = (ApiError.from(e).body as { usage?: { n: number }[] } | undefined)?.usage;
  return Array.isArray(u) ? u.reduce((s, x) => s + (x.n || 0), 0) : 0;
}

/** one line of a shortage list for the UI */
export function shortageLines(e: unknown, i18n: I18n, itemName: (id: string) => string | undefined = () => undefined): string[] {
  return shortagesFromError(ApiError.from(e).body).map((s) => i18n.t('inv.shortLine', { name: s.itemName || itemName(s.itemId) || s.itemId, need: s.need, have: s.have, short: s.short }));
}

/** user-facing text of an inventory failure: known codes get our (ar/en) words, a shortage lists the short items, 400s the server's per-field messages */
export function inventoryErrorText(e: unknown, i18n: I18n, itemName: (id: string) => string | undefined = () => undefined): string {
  const a = ApiError.from(e);
  if (a.code === 'StockItem.InUse') return i18n.t('inv.err.itemInUse', { n: stockUsage(e) });
  if (a.code === 'Voucher.Shortage') return [i18n.t('inv.err.shortage'), ...shortageLines(e, i18n, itemName)].join(' · ');
  const key = KEYS[a.code];
  if (key) return i18n.t(key);
  if (isInventoryStale(e)) return i18n.t('inv.err.stale');
  if (a.status === 429) return i18n.t('crm.err.rate');
  if (a.status === 403) return i18n.t('crm.err.forbidden');
  if (a.status === 404) return i18n.t('inv.err.notFound');
  if (a.status === 0) return i18n.t('crm.err.network');
  const v = validationMessages(e);
  if (v.length) return v.join(' · ');
  return a.detail || a.title || i18n.t('crm.err.generic');
}

export const INVENTORY_ERR_MESSAGES: Messages = {
  ar: {
    'inv.err.stale': 'تم تعديل هذا السجل من مكان آخر. أُعيد تحميل البيانات، حاول مرة أخرى.', 'inv.err.notFound': 'السجل غير موجود (ربما حُذف)',
    'inv.err.itemNotFound': 'صنف المخزون غير موجود', 'inv.err.itemInactive': 'الصنف معطّل: اختر صنفاً فعّالاً',
    'inv.err.itemInUse': 'لا يمكن حذف هذا الصنف لأنه مستخدم في {n} سجل (حركات أو سندات أو أوامر شراء أو قوائم مواد). يمكنك تعطيله بدلاً من ذلك.',
    'inv.err.materialKeyTaken': 'مفتاح المادة مستخدم في صنف آخر', 'inv.err.qtyNotEditable': 'لا تُعدَّل الكمية مباشرة: سجّل حركة مخزون',
    'inv.err.unknownCategory': 'تصنيف المخزون غير موجود أو معطّل',
    'inv.err.moveQty': 'كمية الحركة غير صحيحة', 'inv.err.moveDate': 'تاريخ الحركة غير صحيح (لا يتجاوز الغد)', 'inv.err.moveText': 'المرجع أو الملاحظة أطول من المسموح',
    'inv.err.balanceTooLarge': 'الرصيد الناتج أكبر من الحد المسموح',
    'inv.err.voucherNotFound': 'السند غير موجود', 'inv.err.voucherNoLines': 'أضف صنفاً واحداً على الأقل بكمية أكبر من صفر',
    'inv.err.voucherNotDraft': 'السند ليس مسودة: لا يمكن تعديله أو حذفه', 'inv.err.voucherCancelled': 'السند ملغى بالفعل',
    'inv.err.voucherOrderNotFound': 'الطلب المرتبط غير موجود', 'inv.err.voucherOrderNotActive': 'الطلب المرتبط ليس فعّالاً (قيد الانتظار أو التنفيذ فقط)',
    'inv.err.lineInvalid': 'أحد البنود غير صحيح (الصنف أو الكمية)', 'inv.err.tooManyLines': 'عدد البنود أكبر من المسموح',
    'inv.err.shortage': 'الرصيد لا يغطي الكميات المطلوبة',
    'inv.shortLine': '{name}: المطلوب {need}، المتاح {have}، العجز {short}',
    'inv.err.poNotFound': 'أمر الشراء غير موجود', 'inv.err.poTransition': 'لا يمكن نقل أمر الشراء إلى هذه الحالة',
    'inv.err.poNotEditable': 'يمكن تعديل المسودة فقط', 'inv.err.poNotDeletable': 'يمكن حذف المسودة أو الملغى فقط',
    'inv.err.poSupplier': 'اختر المورد قبل الإرسال', 'inv.err.poNoLines': 'أضف بنداً واحداً على الأقل قبل الإرسال',
    'inv.err.poDuplicate': 'الصنف مكرر في بنود الأمر', 'inv.err.poTotalTooLarge': 'إجمالي أمر الشراء أكبر من الحد المسموح',
    'inv.err.poDates': 'تاريخ التوريد لا يسبق تاريخ الأمر', 'inv.err.nothingToSuggest': 'لا توجد اقتراحات: الكميات الناقصة مطلوبة بالفعل',
  },
  en: {
    'inv.err.stale': 'This record was changed elsewhere. The data was reloaded, please try again.', 'inv.err.notFound': 'Record not found (it may have been deleted)',
    'inv.err.itemNotFound': 'Stock item not found', 'inv.err.itemInactive': 'The item is inactive: pick an active one',
    'inv.err.itemInUse': 'This item cannot be deleted: it is used in {n} records (moves, vouchers, purchase orders or BOMs). Deactivate it instead.',
    'inv.err.materialKeyTaken': 'The material key belongs to another item', 'inv.err.qtyNotEditable': 'The quantity is not edited directly: post a stock move',
    'inv.err.unknownCategory': 'The stock category does not exist or is inactive',
    'inv.err.moveQty': 'The move quantity is not valid', 'inv.err.moveDate': 'The move date is not valid (not after tomorrow)', 'inv.err.moveText': 'The reference or note is too long',
    'inv.err.balanceTooLarge': 'The resulting balance is above the allowed maximum',
    'inv.err.voucherNotFound': 'Voucher not found', 'inv.err.voucherNoLines': 'Add at least one item with a quantity above zero',
    'inv.err.voucherNotDraft': 'The voucher is not a draft: it cannot be edited or deleted', 'inv.err.voucherCancelled': 'The voucher is already cancelled',
    'inv.err.voucherOrderNotFound': 'The linked order was not found', 'inv.err.voucherOrderNotActive': 'The linked order is not active (pending or in progress only)',
    'inv.err.lineInvalid': 'A line is not valid (item or quantity)', 'inv.err.tooManyLines': 'Too many lines',
    'inv.err.shortage': 'Stock does not cover the requested quantities',
    'inv.shortLine': '{name}: need {need}, have {have}, short {short}',
    'inv.err.poNotFound': 'Purchase order not found', 'inv.err.poTransition': 'The purchase order cannot move to that status',
    'inv.err.poNotEditable': 'Only a draft can be edited', 'inv.err.poNotDeletable': 'Only a draft or cancelled order can be deleted',
    'inv.err.poSupplier': 'Pick the supplier before sending', 'inv.err.poNoLines': 'Add at least one line before sending',
    'inv.err.poDuplicate': 'An item appears twice in the lines', 'inv.err.poTotalTooLarge': 'The purchase order total is above the allowed maximum',
    'inv.err.poDates': 'The expected date cannot be before the order date', 'inv.err.nothingToSuggest': 'Nothing to suggest: the shortfalls are already on order',
  },
};
