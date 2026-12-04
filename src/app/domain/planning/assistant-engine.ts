import { CostProfile, profitStats } from '../accounting/accounting';
import { Product } from '../catalog/product';
import { Customer } from '../customers/customer';
import { Order, STAGES, doorCount, isActive, isLate, orderDue, orderPaid, orderTotal } from '../orders/order';
import { IsoDate, diffDays } from '../shared/dates';
import { StockItem, stockLevel } from '../stock/stock';
import { IntentId, matchIntent } from './intent';
import { Period, inPeriod, parsePeriod } from './period';
import { Bi } from './text';

export type Cell = string | Bi;
export interface AnswerTable { head: Bi[]; rows: Cell[][]; }
export interface Answer {
  intent: IntentId;
  title: Bi;
  summary: Bi;
  table?: AnswerTable;
  /** one line explaining how the numbers were computed */
  how: Bi;
  period?: Bi;
}
/** A real LLM backend can replace the deterministic engine by implementing this single method. */
export interface AssistantBackend { ask(question: string): Promise<Answer>; }

export interface AssistantData {
  today: IsoDate;
  orders: Order[];
  customers: Customer[];
  stock: StockItem[];
  products: Product[];
  costs: CostProfile[];
}

const money = (n: number): string => n.toLocaleString('en', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const num = (n: number, d = 0): string => n.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const bi = (ar: string, en: string): Bi => ({ ar, en });
const STAGE_BI: Bi[] = [
  bi('القياس والتصميم', 'Measure & design'), bi('الإنتاج', 'Production'), bi('فحص الجودة', 'Quality check'),
  bi('جاهز للتسليم', 'Ready'), bi('تم التسليم', 'Delivered'), bi('تم التركيب', 'Installed'),
];
const H = {
  order: bi('الطلب', 'Order'), customer: bi('العميل', 'Customer'), total: bi('الإجمالي', 'Total'), date: bi('التاريخ', 'Date'),
  orders: bi('الطلبات', 'Orders'), revenue: bi('الإيراد', 'Revenue'), due: bi('الاستحقاق', 'Due date'), late: bi('أيام التأخير', 'Days late'),
};
const within = (iso: IsoDate, from: IsoDate, to: IsoDate) => iso >= from && iso <= to;

/** Deterministic Arabic/English question answering over the factory data. No network, no randomness. */
export class AssistantEngine implements AssistantBackend {
  constructor(private readonly load: () => AssistantData | Promise<AssistantData>) {}

  async ask(question: string): Promise<Answer> {
    const data = await this.load();
    const { intent } = matchIntent(question);
    const period = parsePeriod(question, data.today);
    switch (intent) {
      case 'sales': return this.sales(data, period ?? parsePeriod('this month', data.today)!);
      case 'top_customers': return this.topCustomers(data, period);
      case 'late_orders': return this.lateOrders(data);
      case 'low_stock': return this.lowStock(data);
      case 'profit': return this.profit(data, period ?? parsePeriod('last 30 days', data.today)!);
      case 'delivery_forecast': return this.forecast(data);
      case 'orders_by_stage': return this.byStage(data);
      default: return this.help();
    }
  }

  private customerName = (d: AssistantData, id: string): string => d.customers.find((c) => c.id === id)?.name ?? id;

  private sales(d: AssistantData, p: Period): Answer {
    const os = d.orders.filter((o) => o.status !== 'cancelled' && within(o.createdAt, p.from, p.to));
    const revenue = os.reduce((s, o) => s + orderTotal(o), 0);
    const paid = os.reduce((s, o) => s + orderPaid(o), 0);
    const doors = os.reduce((s, o) => s + doorCount(o), 0);
    const top = [...os].sort((a, b) => orderTotal(b) - orderTotal(a)).slice(0, 5);
    return {
      intent: 'sales', period: p.label,
      title: bi(`المبيعات — ${p.label.ar}`, `Sales — ${p.label.en}`),
      summary: bi(
        `${os.length} طلب بإجمالي ${money(revenue)} د.ك (${num(doors)} باب)، المحصّل ${money(paid)} د.ك والمتبقي ${money(revenue - paid)} د.ك.`,
        `${os.length} orders worth ${money(revenue)} KWD (${num(doors)} doors); collected ${money(paid)} KWD, outstanding ${money(revenue - paid)} KWD.`,
      ),
      table: os.length ? { head: [H.order, H.customer, H.date, H.total], rows: top.map((o) => [o.id, this.customerName(d, o.customerId), o.createdAt, `${money(orderTotal(o))}`]) } : undefined,
      how: bi(
        `جمعت (الكمية × سعر الوحدة) لكل طلب غير ملغى أُنشئ بين ${p.from} و${p.to}؛ الجدول يعرض أكبر 5 طلبات.`,
        `Summed qty × unit price of every non-cancelled order created ${p.from} → ${p.to}; the table lists the 5 largest.`,
      ),
    };
  }

  private topCustomers(d: AssistantData, p: Period | null): Answer {
    const by = new Map<string, { n: number; total: number }>();
    for (const o of d.orders.filter((x) => x.status !== 'cancelled' && inPeriod(x.createdAt, p))) {
      const e = by.get(o.customerId) ?? { n: 0, total: 0 };
      e.n++; e.total += orderTotal(o);
      by.set(o.customerId, e);
    }
    const rows = [...by.entries()].sort((a, b) => b[1].total - a[1].total).slice(0, 5);
    const label = p?.label ?? bi('كل الفترات', 'All time');
    return {
      intent: 'top_customers', period: label,
      title: bi(`أفضل العملاء — ${label.ar}`, `Top customers — ${label.en}`),
      summary: rows.length
        ? bi(`أفضل عميل: ${this.customerName(d, rows[0][0])} بإجمالي ${money(rows[0][1].total)} د.ك في ${rows[0][1].n} طلب.`,
             `Top customer: ${this.customerName(d, rows[0][0])} with ${money(rows[0][1].total)} KWD across ${rows[0][1].n} orders.`)
        : bi('لا توجد طلبات في هذه الفترة.', 'No orders in this period.'),
      table: rows.length ? { head: [H.customer, H.orders, H.revenue], rows: rows.map(([id, v]) => [this.customerName(d, id), num(v.n), money(v.total)]) } : undefined,
      how: bi('جمعت قيمة الطلبات غير الملغاة لكل عميل ورتبتها تنازليًا (أعلى 5).', 'Grouped non-cancelled order values by customer and ranked them (top 5).'),
    };
  }

  private lateOrders(d: AssistantData): Answer {
    const late = d.orders.filter((o) => isLate(o, d.today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const value = late.reduce((s, o) => s + orderTotal(o), 0);
    return {
      intent: 'late_orders',
      title: bi('الطلبات المتأخرة', 'Late orders'),
      summary: late.length
        ? bi(`${late.length} طلب متأخر بقيمة ${money(value)} د.ك؛ الأقدم: ${late[0].id} (${diffDays(d.today, late[0].dueDate)} يوم).`,
             `${late.length} late orders worth ${money(value)} KWD; the oldest is ${late[0].id} (${diffDays(d.today, late[0].dueDate)} days).`)
        : bi('لا توجد طلبات متأخرة.', 'No late orders.'),
      table: late.length ? { head: [H.order, H.customer, H.due, H.late], rows: late.slice(0, 8).map((o) => [o.id, this.customerName(d, o.customerId), o.dueDate, num(diffDays(d.today, o.dueDate))]) } : undefined,
      how: bi(`الطلبات النشطة (قيد الانتظار/التنفيذ) التي تاريخ استحقاقها قبل ${d.today}.`, `Active (pending / in-progress) orders whose due date is before ${d.today}.`),
    };
  }

  private lowStock(d: AssistantData): Answer {
    const items = d.stock.filter((k) => k.active && stockLevel(k) !== 'ok').sort((a, b) => a.qty / (a.min || 1) - b.qty / (b.min || 1));
    const out = items.filter((k) => stockLevel(k) === 'out').length;
    const lvl = (k: StockItem): Bi => (stockLevel(k) === 'out' ? bi('نفد', 'Out') : bi('منخفض', 'Low'));
    return {
      intent: 'low_stock',
      title: bi('المخزون المنخفض', 'Low stock'),
      summary: items.length
        ? bi(`${items.length} مادة تحتاج إعادة طلب، منها ${out} نفدت تمامًا.`, `${items.length} materials need restocking, ${out} of them completely out.`)
        : bi('كل المواد فوق الحد الأدنى.', 'All materials are above their minimum level.'),
      table: items.length ? { head: [bi('المادة', 'Material'), bi('الكمية', 'Qty'), bi('الحد الأدنى', 'Min'), bi('الحالة', 'Level')], rows: items.slice(0, 10).map((k) => [k.name, `${num(k.qty)} ${k.unit}`, num(k.min), lvl(k)]) } : undefined,
      how: bi('المواد النشطة التي كميتها ≤ الحد الأدنى (منخفض) أو = 0 (نفد)، الأسوأ أولًا.', 'Active items with qty ≤ minimum (low) or = 0 (out), worst first.'),
    };
  }

  private profit(d: AssistantData, p: Period): Answer {
    const os = d.orders.filter((o) => within(o.createdAt, p.from, p.to));
    const s = profitStats(os, d.costs);
    const rows: Cell[][] = [
      [bi('الإيراد', 'Revenue'), money(s.revenue)],
      [bi('التكلفة', 'Cost'), money(s.cost)],
      [bi('الربح', 'Profit'), money(s.profit)],
      [bi('الهامش', 'Margin'), `${num(s.marginPct, 1)}%`],
    ];
    return {
      intent: 'profit', period: p.label,
      title: bi(`الربح — ${p.label.ar}`, `Profit — ${p.label.en}`),
      summary: s.ordersCosted
        ? bi(`الربح ${money(s.profit)} د.ك بهامش ${num(s.marginPct, 1)}% من إيراد ${money(s.revenue)} د.ك (${s.ordersCosted} طلب${s.ordersMissingCost ? `، ${s.ordersMissingCost} بلا تكلفة` : ''}).`,
             `Profit ${money(s.profit)} KWD at ${num(s.marginPct, 1)}% margin on ${money(s.revenue)} KWD revenue (${s.ordersCosted} orders${s.ordersMissingCost ? `, ${s.ordersMissingCost} without cost data` : ''}).`)
        : bi('لا توجد طلبات بتكلفة معروفة في هذه الفترة.', 'No costed orders in this period.'),
      table: s.ordersCosted ? { head: [bi('البند', 'Item'), bi('د.ك', 'KWD')], rows } : undefined,
      how: bi(
        `الربح = إيراد الطلبات − (تكلفة المواد + العمالة) × (1 + التكاليف العامة) لكل منتج، للطلبات المنشأة ${p.from} → ${p.to}. الطلبات بلا ملف تكلفة مستثناة.`,
        `Profit = order revenue − (material + labour) × (1 + overhead %) per product, for orders created ${p.from} → ${p.to}. Orders lacking a cost profile are excluded.`,
      ),
    };
  }

  private forecast(d: AssistantData): Answer {
    const act = d.orders.filter(isActive);
    const late = act.filter((o) => isLate(o, d.today));
    const upcoming = act.filter((o) => !isLate(o, d.today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const within7 = upcoming.filter((o) => diffDays(o.dueDate, d.today) <= 7);
    const within14 = upcoming.filter((o) => diffDays(o.dueDate, d.today) <= 14);
    const doors7 = within7.reduce((s, o) => s + doorCount(o), 0);
    return {
      intent: 'delivery_forecast',
      title: bi('توقع التسليم', 'Delivery forecast'),
      summary: bi(
        `خلال 7 أيام: ${within7.length} طلب (${num(doors7)} باب)، خلال 14 يومًا: ${within14.length} طلب؛ و${late.length} طلب متأخر بالفعل.`,
        `Next 7 days: ${within7.length} orders (${num(doors7)} doors); next 14 days: ${within14.length} orders; ${late.length} already late.`,
      ),
      table: upcoming.length ? { head: [H.order, H.customer, H.due, bi('المرحلة', 'Stage')], rows: upcoming.slice(0, 8).map((o) => [o.id, this.customerName(d, o.customerId), o.dueDate, STAGE_BI[o.stage] ?? '']) } : undefined,
      how: bi(`اعتمدت على تاريخ الاستحقاق للطلبات النشطة مقارنة بـ ${d.today}.`, `Based on the due dates of active orders relative to ${d.today}.`),
    };
  }

  private byStage(d: AssistantData): Answer {
    const act = d.orders.filter(isActive);
    const rows = STAGES.map((_, i) => {
      const os = act.filter((o) => o.stage === i);
      return [STAGE_BI[i], num(os.length), num(os.reduce((s, o) => s + doorCount(o), 0)), money(os.reduce((s, o) => s + orderDue(o), 0))] as Cell[];
    });
    return {
      intent: 'orders_by_stage',
      title: bi('الطلبات حسب المرحلة', 'Orders by stage'),
      summary: bi(`${act.length} طلب نشط موزعة على ${STAGES.length} مراحل.`, `${act.length} active orders spread across ${STAGES.length} stages.`),
      table: { head: [bi('المرحلة', 'Stage'), H.orders, bi('الأبواب', 'Doors'), bi('المتبقي (د.ك)', 'Outstanding (KWD)')], rows },
      how: bi('عددت الطلبات النشطة (قيد الانتظار/التنفيذ) حسب مرحلة الإنتاج الحالية.', 'Counted active (pending / in-progress) orders by current production stage.'),
    };
  }

  private help(): Answer {
    return {
      intent: 'help',
      title: bi('كيف أساعدك؟', 'How can I help?'),
      summary: bi(
        'لم أفهم سؤالك. جرّب: المبيعات هذا الشهر، أفضل العملاء، الطلبات المتأخرة، المخزون المنخفض، الربح آخر 30 يوم، توقع التسليم، أو الطلبات حسب المرحلة.',
        "I didn't catch that. Try: sales this month, top customers, late orders, low stock, profit last 30 days, delivery forecast, or orders by stage.",
      ),
      how: bi('أطابق الكلمات المفتاحية بالعربية والإنجليزية وأحلّل الفترة الزمنية من نص السؤال.', 'I match Arabic / English keywords and parse the time period from your question.'),
    };
  }
}
