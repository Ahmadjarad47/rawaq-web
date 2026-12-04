import { hasWord, normalize } from './text';

export type IntentId =
  | 'sales' | 'top_customers' | 'late_orders' | 'low_stock' | 'profit' | 'delivery_forecast' | 'orders_by_stage' | 'help';

/** Keywords are written in their normalized form (see `normalize`). Longer phrases weigh more. */
export const INTENT_KEYWORDS: Record<Exclude<IntentId, 'help'>, string[]> = {
  sales: ['sales', 'sale', 'revenue', 'sold', 'income', 'turnover', 'مبيعات', 'المبيعات', 'ايراد', 'ايرادات', 'الايرادات', 'بعنا', 'دخل'],
  top_customers: ['top customers', 'best customers', 'biggest customers', 'top clients', 'customers', 'customer', 'clients', 'اهم العملاء', 'افضل العملاء', 'اكبر العملاء', 'العملاء', 'عملاء', 'زبائن'],
  late_orders: ['late orders', 'late', 'overdue', 'delayed', 'delays', 'behind schedule', 'متاخر', 'متاخره', 'المتاخره', 'متاخرات', 'تاخير', 'التاخير', 'تاخرت'],
  low_stock: ['low stock', 'out of stock', 'running out', 'stock', 'inventory', 'shortage', 'shortages', 'materials', 'مخزون', 'المخزون', 'نقص', 'النقص', 'نفاد', 'ناقص', 'منخفض', 'المواد'],
  profit: ['profit', 'profits', 'margin', 'earnings', 'net', 'ربح', 'الربح', 'ارباح', 'الارباح', 'هامش', 'صافي'],
  delivery_forecast: ['delivery forecast', 'forecast', 'deliveries', 'delivery', 'upcoming', 'due', 'توقع', 'توقعات', 'التسليم', 'تسليم', 'موعد', 'مواعيد', 'القادمه', 'قادمه'],
  orders_by_stage: ['by stage', 'orders by stage', 'stages', 'stage', 'pipeline', 'workflow', 'مراحل', 'المراحل', 'مرحله', 'المرحله', 'حسب المرحله', 'حسب المراحل'],
};

export interface IntentMatch { intent: IntentId; score: number; }

/** Deterministic keyword scoring: sum of matched keyword lengths; ties are broken by declaration order. */
export const matchIntent = (question: string): IntentMatch => {
  const q = normalize(question);
  let best: IntentMatch = { intent: 'help', score: 0 };
  for (const [intent, words] of Object.entries(INTENT_KEYWORDS) as [Exclude<IntentId, 'help'>, string[]][]) {
    const score = words.reduce((s, w) => (hasWord(q, w) ? s + w.length : s), 0);
    if (score > best.score) best = { intent, score };
  }
  return best;
};
