import { Messages } from '../../../core/i18n/i18n.service';

/** part 22: the follow-up of a quote (`qfu.`), the loss reasons, the win/loss tab (`wl.`) and the quote settings page (`qset.`) */
export const FOLLOWUP_MESSAGES: Messages = {
  ar: {
    'setup.nav.lost-reasons': 'أسباب خسارة العروض', 'setup.sub.lost-reasons': 'الأسباب التي يختار منها الموظف عند تعليم عرض كخاسر. تظهر في تقرير الربح والخسارة.', 'setup.nav.quotes': 'متابعة العروض',
    // list
    'qfu.view.list': 'العروض', 'qfu.view.winloss': 'الربح والخسارة',
    'qfu.fu.due': 'تحتاج متابعة', 'qfu.fu.expiring': 'تنتهي قريبًا', 'qfu.fu.expired': 'منتهية', 'qfu.fu.label': 'فلتر المتابعة',
    'qfu.col.follow': 'المتابعة', 'qfu.col.act': 'إجراءات',
    'qfu.badge.today': 'اليوم', 'qfu.badge.overdue': 'متأخر {n} يوم', 'qfu.badge.upcoming': 'بعد {n} يوم', 'qfu.badge.expiring': 'بينتهي بعد {n} يوم', 'qfu.badge.expiringToday': 'بينتهي اليوم', 'qfu.badge.expired': 'منتهي', 'qfu.badge.none': '—',
    // detail
    'qfu.validUntil': 'صالح لـ', 'qfu.lastContact': 'آخر تواصل', 'qfu.nextFollowUp': 'المتابعة الجاية', 'qfu.none': 'لا يوجد', 'qfu.reminders': 'التذكيرات المرسلة', 'qfu.lostReason': 'سبب الخسارة', 'qfu.lostNote': 'ملاحظة الخسارة',
    'qfu.messages': 'الرسائل المرسلة للعميل', 'qfu.noMessages': 'ما انبعتت رسائل لهالعرض', 'qfu.expiredFlag': 'منتهي',
    // actions
    'qfu.act.more': 'المزيد', 'qfu.act.contact': 'سجّل تواصل', 'qfu.act.remind': 'تذكير واتساب', 'qfu.act.extend': 'تمديد الصلاحية', 'qfu.act.lost': 'خاسر', 'qfu.act.clearFollow': 'بدون متابعة',
    'qfu.contact.title': 'تسجيل تواصل', 'qfu.contact.note': 'ملاحظة (اختياري)', 'qfu.contact.next': 'موعد المتابعة الجاي', 'qfu.contact.nextHint': 'من اليوم حتى 90 يوم. إذا تركته فاضي: بعد أيام المتابعة من الإعدادات.', 'qfu.contact.save': 'حفظ التواصل',
    'qfu.extend.title': 'تمديد الصلاحية', 'qfu.extend.date': 'صالح لغاية', 'qfu.extend.hint': 'من يوم الإنشاء حتى 180 يوم. التمديد مسموح حتى لو العرض منتهي.', 'qfu.extend.save': 'تمديد',
    'qfu.lost.title': 'تعليم العرض كخاسر', 'qfu.lost.reason': 'سبب الخسارة', 'qfu.lost.note': 'ملاحظة (اختياري)', 'qfu.lost.pick': 'اختر السبب', 'qfu.lost.save': 'تأكيد الخسارة',
    'qfu.err.nextFollowUp': 'موعد المتابعة من اليوم حتى 90 يوم', 'qfu.err.note': 'الملاحظة حتى 300 حرف', 'qfu.err.validUntil': 'الصلاحية من يوم الإنشاء حتى 180 يوم', 'qfu.err.reason': 'اختر سبب الخسارة',
    'qfu.saved': 'تم الحفظ', 'qfu.contacted': 'تم تسجيل التواصل', 'qfu.reminded': 'جهّزنا التذكير ({n} من {max})', 'qfu.extended': 'تم تمديد الصلاحية', 'qfu.markedLost': 'تم تعليم العرض كخاسر',
    'qfu.convertedExpired': 'تم إنشاء الطلب {id} (العرض كان منتهي الصلاحية)',
    'qfu.errc.Quote.Closed': 'العرض مُغلق (محوَّل أو خاسر) فلا يمكن متابعته', 'qfu.errc.Quote.ReminderLimit': 'وصل العرض للحد الأقصى من التذكيرات',
    'qfu.errc.Quote.LostReasonRequired': 'اختر سبب الخسارة', 'qfu.errc.Quote.LostReasonUnknown': 'سبب الخسارة غير معروف أو غير مفعّل', 'qfu.errc.Quote.FollowUpInvalid': 'بيانات المتابعة غير صحيحة',
    // win / loss
    'wl.title': 'الربح والخسارة', 'wl.sub': 'العروض المنشأة في الفترة: كم منها تحوّل وكم خسرنا ولماذا.', 'wl.from': 'من تاريخ', 'wl.to': 'إلى تاريخ', 'wl.apply': 'عرض', 'wl.range': 'المدى حتى 731 يوم، ومن قبل إلى.', 'wl.loading': 'جارٍ تحميل التقرير…',
    'wl.kpi.rate': 'نسبة الفوز', 'wl.kpi.won': 'قيمة المحوَّل', 'wl.kpi.lost': 'قيمة الخاسر', 'wl.kpi.days': 'متوسط أيام التحويل', 'wl.kpi.rateSub': '{c} محوّل من {n} (بدون المفتوح)', 'wl.kpi.daysSub': 'من إنشاء العرض لتحويله', 'wl.kpi.open': '{n} مفتوح، منها {x} منتهي',
    'wl.reasons': 'أسباب الخسارة', 'wl.byMonth': 'حسب شهر الإنشاء', 'wl.bySource': 'حسب المصدر', 'wl.col.source': 'المصدر', 'wl.col.created': 'العروض', 'wl.col.converted': 'تحوّل', 'wl.col.lost': 'خسرنا', 'wl.col.rate': 'نسبة الفوز',
    'wl.noReasons': 'لا توجد عروض خاسرة في الفترة', 'wl.empty': 'لا توجد عروض في الفترة المختارة', 'wl.unknown': 'غير معروف', 'wl.created': 'عروض', 'wl.converted': 'تحوّل', 'wl.lost': 'خسرنا', 'wl.count': 'العدد',
    'wl.err': 'تعذّر تحميل التقرير', 'wl.errRange': 'المدى غير صالح',
    // settings
    'qset.title': 'متابعة عروض الأسعار', 'qset.sub': 'صلاحية العرض الجديد، موعد أول متابعة، نافذة «بتنتهي قريباً» وحد تذكيرات العميل. التغيير ما بيمس العروض الموجودة.',
    'qset.valid': 'صلاحية العرض (أيام)', 'qset.validHint': 'من 1 إلى 90. ينتهي العرض الجديد بعد هذه المدة.', 'qset.followup': 'أول متابعة وبين التواصلات (أيام)', 'qset.followupHint': 'من 1 إلى 30.',
    'qset.expiring': 'التنبيه قبل الانتهاء (أيام)', 'qset.expiringHint': 'من 0 إلى 14. العروض التي تنتهي خلالها تظهر بعلامة «تنتهي قريبًا».', 'qset.reminder': 'حد تذكيرات العميل لكل عرض', 'qset.reminderHint': 'من 0 إلى 5. الصفر يعني بلا تذكيرات.',
    'qset.readonly': 'ما عندك صلاحية تعديل الإعدادات (عرض فقط).', 'qset.err.quoteValidDays': 'الصلاحية من 1 إلى 90', 'qset.err.quoteFollowupDays': 'المتابعة من 1 إلى 30', 'qset.err.quoteExpiringDays': 'التنبيه من 0 إلى 14', 'qset.err.quoteReminderMax': 'التذكيرات من 0 إلى 5',
  },
  en: {
    'setup.nav.lost-reasons': 'Quote loss reasons', 'setup.sub.lost-reasons': 'The reasons staff pick from when a quote is marked lost. They feed the win/loss report.', 'setup.nav.quotes': 'Quote follow-up',
    'qfu.view.list': 'Quotes', 'qfu.view.winloss': 'Win / loss',
    'qfu.fu.due': 'Need follow-up', 'qfu.fu.expiring': 'Expiring soon', 'qfu.fu.expired': 'Expired', 'qfu.fu.label': 'Follow-up filter',
    'qfu.col.follow': 'Follow-up', 'qfu.col.act': 'Actions',
    'qfu.badge.today': 'Today', 'qfu.badge.overdue': '{n}d late', 'qfu.badge.upcoming': 'In {n}d', 'qfu.badge.expiring': 'Ends in {n}d', 'qfu.badge.expiringToday': 'Ends today', 'qfu.badge.expired': 'Expired', 'qfu.badge.none': '—',
    'qfu.validUntil': 'Valid until', 'qfu.lastContact': 'Last contact', 'qfu.nextFollowUp': 'Next follow-up', 'qfu.none': 'None', 'qfu.reminders': 'Reminders sent', 'qfu.lostReason': 'Loss reason', 'qfu.lostNote': 'Loss note',
    'qfu.messages': 'Messages sent to the customer', 'qfu.noMessages': 'No messages were sent about this quote', 'qfu.expiredFlag': 'Expired',
    'qfu.act.more': 'More', 'qfu.act.contact': 'Log a contact', 'qfu.act.remind': 'WhatsApp reminder', 'qfu.act.extend': 'Extend validity', 'qfu.act.lost': 'Mark lost', 'qfu.act.clearFollow': 'No follow-up',
    'qfu.contact.title': 'Log a contact', 'qfu.contact.note': 'Note (optional)', 'qfu.contact.next': 'Next follow-up day', 'qfu.contact.nextHint': 'From today up to 90 days. Empty: the default follow-up days of the settings.', 'qfu.contact.save': 'Save contact',
    'qfu.extend.title': 'Extend validity', 'qfu.extend.date': 'Valid until', 'qfu.extend.hint': 'From the creation day up to 180 days. An expired quote may be extended.', 'qfu.extend.save': 'Extend',
    'qfu.lost.title': 'Mark the quote lost', 'qfu.lost.reason': 'Loss reason', 'qfu.lost.note': 'Note (optional)', 'qfu.lost.pick': 'Pick a reason', 'qfu.lost.save': 'Confirm loss',
    'qfu.err.nextFollowUp': 'The follow-up day is from today up to 90 days', 'qfu.err.note': 'The note is at most 300 characters', 'qfu.err.validUntil': 'The validity is from the creation day up to 180 days', 'qfu.err.reason': 'Pick a loss reason',
    'qfu.saved': 'Saved', 'qfu.contacted': 'Contact logged', 'qfu.reminded': 'Reminder ready ({n} of {max})', 'qfu.extended': 'Validity extended', 'qfu.markedLost': 'Quote marked lost',
    'qfu.convertedExpired': 'Order {id} created (the quote was past its validity)',
    'qfu.errc.Quote.Closed': 'The quote is closed (converted or lost): it can no longer be followed up', 'qfu.errc.Quote.ReminderLimit': 'The quote reached its reminder limit',
    'qfu.errc.Quote.LostReasonRequired': 'Pick a loss reason', 'qfu.errc.Quote.LostReasonUnknown': 'The loss reason is unknown or switched off', 'qfu.errc.Quote.FollowUpInvalid': 'The follow-up data is not valid',
    'wl.title': 'Win / loss', 'wl.sub': 'The quotes created in the period: how many converted, how many were lost and why.', 'wl.from': 'From', 'wl.to': 'To', 'wl.apply': 'Show', 'wl.range': 'Up to 731 days, from before to.', 'wl.loading': 'Loading the report…',
    'wl.kpi.rate': 'Win rate', 'wl.kpi.won': 'Converted value', 'wl.kpi.lost': 'Lost value', 'wl.kpi.days': 'Avg. days to convert', 'wl.kpi.rateSub': '{c} converted of {n} (open ones excluded)', 'wl.kpi.daysSub': 'from creation to conversion', 'wl.kpi.open': '{n} open, {x} of them expired',
    'wl.reasons': 'Loss reasons', 'wl.byMonth': 'By creation month', 'wl.bySource': 'By source', 'wl.col.source': 'Source', 'wl.col.created': 'Quotes', 'wl.col.converted': 'Converted', 'wl.col.lost': 'Lost', 'wl.col.rate': 'Win rate',
    'wl.noReasons': 'No lost quotes in the period', 'wl.empty': 'No quotes in the selected period', 'wl.unknown': 'Unknown', 'wl.created': 'Quotes', 'wl.converted': 'Converted', 'wl.lost': 'Lost', 'wl.count': 'Count',
    'wl.err': 'The report could not be loaded', 'wl.errRange': 'The range is not valid',
    'qset.title': 'Quote follow-up', 'qset.sub': 'The validity of a new quote, the first follow-up, the «expiring soon» window and the customer reminder limit. A change does not touch existing quotes.',
    'qset.valid': 'Quote validity (days)', 'qset.validHint': '1 to 90. A new quote ends after this many days.', 'qset.followup': 'First follow-up and between contacts (days)', 'qset.followupHint': '1 to 30.',
    'qset.expiring': 'Warn before it ends (days)', 'qset.expiringHint': '0 to 14. Quotes ending within it show as «expiring soon».', 'qset.reminder': 'Customer reminders per quote', 'qset.reminderHint': '0 to 5. Zero means no reminders.',
    'qset.readonly': 'You may not edit the settings (read only).', 'qset.err.quoteValidDays': 'Validity is 1 to 90', 'qset.err.quoteFollowupDays': 'Follow-up is 1 to 30', 'qset.err.quoteExpiringDays': 'The warning is 0 to 14', 'qset.err.quoteReminderMax': 'Reminders are 0 to 5',
  },
};
