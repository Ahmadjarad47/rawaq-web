import { Messages } from '../../../core/i18n/i18n.service';

export const MESSAGES: Messages = {
  ar: {
    'dashboard.title': 'لوحة التحكم', 'dashboard.sub': 'نظرة عامة على المبيعات والإنتاج والمخزون', 'dashboard.loading': 'جاري تحميل البيانات…',
    'dashboard.kpi.sales': 'إجمالي المبيعات', 'dashboard.kpi.collectedPct': 'محصّل {p}%', 'dashboard.kpi.collected': 'المبالغ المحصّلة', 'dashboard.kpi.outstanding': 'المبالغ المستحقة',
    'dashboard.kpi.orders': 'عدد الطلبات', 'dashboard.kpi.ordersActive': '{a} نشط', 'dashboard.kpi.ordersSub': '{a} نشط · {c} عميل', 'dashboard.kpi.collectedSub': 'من إجمالي المبيعات', 'dashboard.kpi.outstandingSub': 'غير محصّلة بعد',
    'dashboard.profit.title': 'الربحية', 'dashboard.profit.revenue': 'الإيرادات', 'dashboard.profit.cost': 'التكلفة', 'dashboard.profit.profit': 'صافي الربح', 'dashboard.profit.margin': 'هامش الربح', 'dashboard.profit.marginHelp': 'هامش الربح = الربح ÷ الإيراد. يُحسب من تكلفة المنتجات المعرّفة (المواد + العمالة + المصاريف العامة).',
    'dashboard.profit.note': 'محسوبة على {n} طلب لها تكلفة معرّفة', 'dashboard.profit.missing': '{n} طلب بدون تكلفة منتج لم تُحتسب',
    'dashboard.pipeline.title': 'مراحل الإنتاج', 'dashboard.pipeline.sub': 'الطلبات النشطة في كل مرحلة',
    'dashboard.due.title': 'تسليمات الأيام السبعة القادمة', 'dashboard.due.empty': 'لا توجد تسليمات خلال 7 أيام', 'dashboard.overdue.title': 'طلبات متأخرة', 'dashboard.overdue.empty': 'لا توجد طلبات متأخرة',
    'dashboard.col.order': 'الطلب', 'dashboard.col.customer': 'العميل', 'dashboard.col.due': 'التسليم', 'dashboard.col.stage': 'المرحلة', 'dashboard.col.late': 'التأخير', 'dashboard.days': '{d} يوم',
    'dashboard.sales.title': 'المبيعات حسب نوع الباب', 'dashboard.sales.empty': 'لا توجد مبيعات بعد',
    'dashboard.stock.title': 'تنبيهات المخزون', 'dashboard.stock.empty': 'المخزون سليم، لا توجد تنبيهات', 'dashboard.stock.all': 'عرض المخزون',
    'dashboard.activity.title': 'آخر النشاطات', 'dashboard.activity.empty': 'لا توجد نشاطات بعد', 'orders.col.remaining': 'المتبقي',
  },
  en: {
    'dashboard.title': 'Dashboard', 'dashboard.sub': 'Overview of sales, production and stock', 'dashboard.loading': 'Loading data…',
    'dashboard.kpi.sales': 'Total sales', 'dashboard.kpi.collectedPct': '{p}% collected', 'dashboard.kpi.collected': 'Collected', 'dashboard.kpi.outstanding': 'Outstanding',
    'dashboard.kpi.orders': 'Orders', 'dashboard.kpi.ordersActive': '{a} active', 'dashboard.kpi.ordersSub': '{a} active · {c} customers', 'dashboard.kpi.collectedSub': 'of total sales', 'dashboard.kpi.outstandingSub': 'not yet collected',
    'dashboard.profit.title': 'Profitability', 'dashboard.profit.revenue': 'Revenue', 'dashboard.profit.cost': 'Cost', 'dashboard.profit.profit': 'Net profit', 'dashboard.profit.margin': 'Margin', 'dashboard.profit.marginHelp': 'Margin = profit ÷ revenue, from the defined product costs (materials + labour + overheads).',
    'dashboard.profit.note': 'Based on {n} orders with defined costs', 'dashboard.profit.missing': '{n} orders without product costs are excluded',
    'dashboard.pipeline.title': 'Production pipeline', 'dashboard.pipeline.sub': 'Active orders per stage',
    'dashboard.due.title': 'Deliveries due in the next 7 days', 'dashboard.due.empty': 'No deliveries due within 7 days', 'dashboard.overdue.title': 'Overdue orders', 'dashboard.overdue.empty': 'No overdue orders',
    'dashboard.col.order': 'Order', 'dashboard.col.customer': 'Customer', 'dashboard.col.due': 'Due', 'dashboard.col.stage': 'Stage', 'dashboard.col.late': 'Late by', 'dashboard.days': '{d} days',
    'dashboard.sales.title': 'Sales by door type', 'dashboard.sales.empty': 'No sales yet',
    'dashboard.stock.title': 'Stock alerts', 'dashboard.stock.empty': 'Stock is healthy, no alerts', 'dashboard.stock.all': 'View stock',
    'dashboard.activity.title': 'Recent activity', 'dashboard.activity.empty': 'No activity yet', 'orders.col.remaining': 'Remaining',
  },
};
