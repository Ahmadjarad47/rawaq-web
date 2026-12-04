import { Messages } from '../../../core/i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'customers.title': 'العملاء', 'customers.sub': 'بيانات العملاء وأرصدتهم وطلباتهم', 'customers.new': 'عميل جديد', 'customers.loading': 'جاري تحميل العملاء…',
    'customers.search': 'بحث بالاسم أو الهاتف أو المدينة', 'customers.allTypes': 'كل الأنواع', 'customers.count': '{n} عميل',
    'customers.col.orders': 'الطلبات', 'customers.col.total': 'إجمالي المبيعات', 'customers.col.paid': 'المدفوع', 'customers.col.outstanding': 'المستحق',
    'customers.empty.title': 'لا يوجد عملاء', 'customers.empty.text': 'أضف أول عميل للبدء.', 'customers.noMatch.title': 'لا نتائج مطابقة', 'customers.noMatch.text': 'جرّب تغيير البحث أو الفلتر.',
    'customers.form.newTitle': 'عميل جديد', 'customers.form.editTitle': 'تعديل العميل', 'customers.err.name': 'أدخل اسم العميل', 'customers.err.phone': 'أدخل رقم الهاتف',
    'customers.err.email': 'صيغة البريد غير صحيحة', 'customers.created': 'تمت إضافة العميل', 'customers.updated': 'تم تحديث العميل',
    'customers.deleteConfirm': 'حذف هذا العميل؟', 'customers.blocked': 'لا يمكن حذف «{name}» لأن لديه {n} طلب. يمكنك تعطيله بدلاً من ذلك.',
    'customers.detail.orders': 'طلبات العميل', 'customers.detail.noOrders': 'لا توجد طلبات لهذا العميل بعد', 'customers.detail.since': 'عميل منذ',
    'customers.detail.openOrder': 'فتح الطلب',
  },
  en: {
    'customers.title': 'Customers', 'customers.sub': 'Customer records, balances and orders', 'customers.new': 'New customer', 'customers.loading': 'Loading customers…',
    'customers.search': 'Search name, phone or city', 'customers.allTypes': 'All types', 'customers.count': '{n} customers',
    'customers.col.orders': 'Orders', 'customers.col.total': 'Total sales', 'customers.col.paid': 'Paid', 'customers.col.outstanding': 'Outstanding',
    'customers.empty.title': 'No customers yet', 'customers.empty.text': 'Add your first customer to get started.', 'customers.noMatch.title': 'No matching customers', 'customers.noMatch.text': 'Try changing the search or filter.',
    'customers.form.newTitle': 'New customer', 'customers.form.editTitle': 'Edit customer', 'customers.err.name': 'Enter the customer name', 'customers.err.phone': 'Enter a phone number',
    'customers.err.email': 'Email format is invalid', 'customers.created': 'Customer added', 'customers.updated': 'Customer updated',
    'customers.deleteConfirm': 'Delete this customer?', 'customers.blocked': 'Cannot delete "{name}" because they have {n} orders. You can deactivate them instead.',
    'customers.detail.orders': 'Customer orders', 'customers.detail.noOrders': 'This customer has no orders yet', 'customers.detail.since': 'Customer since',
    'customers.detail.openOrder': 'Open order',
  },
};
