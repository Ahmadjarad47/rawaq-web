import { AssistantData, AssistantEngine } from './assistant-engine';
import { matchIntent } from './intent';
import { parsePeriod } from './period';
import { normalize } from './text';
import { Order } from '../orders/order';

const TODAY = '2026-12-09'; // Wednesday

describe('normalize', () => {
  it('unifies Arabic letter variants and digits', () => {
    expect(normalize('آخر ٣٠ يوم؟')).toBe('اخر 30 يوم');
    expect(normalize('المتأخرة')).toBe('المتاخره');
  });
});

describe('parsePeriod', () => {
  it('today / yesterday', () => {
    expect(parsePeriod('sales today', TODAY)).toMatchObject({ key: 'today', from: TODAY, to: TODAY });
    expect(parsePeriod('مبيعات اليوم', TODAY)?.key).toBe('today');
    expect(parsePeriod('sales yesterday', TODAY)).toMatchObject({ key: 'yesterday', from: '2026-12-08', to: '2026-12-08' });
  });
  it('this week starts on Sunday', () => {
    expect(parsePeriod('sales this week', TODAY)).toMatchObject({ key: 'this_week', from: '2026-12-06', to: TODAY });
    expect(parsePeriod('هذا الأسبوع', TODAY)?.from).toBe('2026-12-06');
  });
  it('this month (EN + AR)', () => {
    expect(parsePeriod('sales this month', TODAY)).toMatchObject({ key: 'this_month', from: '2026-12-01', to: TODAY });
    expect(parsePeriod('المبيعات هذا الشهر', TODAY)?.key).toBe('this_month');
    expect(parsePeriod('مبيعات الشهر الحالي', TODAY)?.key).toBe('this_month');
  });
  it('last month', () => {
    expect(parsePeriod('profit last month', TODAY)).toMatchObject({ key: 'last_month', from: '2026-11-01', to: '2026-11-30' });
    expect(parsePeriod('الشهر الماضي', '2026-01-15')).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
  });
  it('last N days', () => {
    expect(parsePeriod('profit last 30 days', TODAY)).toMatchObject({ key: 'last_n_days', days: 30, from: '2026-11-10', to: TODAY });
    expect(parsePeriod('الربح آخر 30 يوم', TODAY)).toMatchObject({ days: 30, from: '2026-11-10' });
    expect(parsePeriod('اخر ٧ ايام', TODAY)?.days).toBe(7);
    expect(parsePeriod('past 90 days', TODAY)?.days).toBe(90);
  });
  it('this year', () => {
    expect(parsePeriod('sales this year', TODAY)).toMatchObject({ key: 'this_year', from: '2026-01-01' });
    expect(parsePeriod('مبيعات هذه السنة', TODAY)?.key).toBe('this_year');
    expect(parsePeriod('مبيعات هذا العام', TODAY)?.key).toBe('this_year');
  });
  it('returns null without a period', () => {
    expect(parsePeriod('top customers', TODAY)).toBeNull();
    expect(parsePeriod('أفضل العملاء', TODAY)).toBeNull();
  });
});

describe('matchIntent', () => {
  const cases: [string, string][] = [
    ['sales this month', 'sales'], ['المبيعات هذا الشهر', 'sales'], ['what is our revenue', 'sales'],
    ['top customers', 'top_customers'], ['أفضل العملاء', 'top_customers'], ['who are the biggest customers?', 'top_customers'],
    ['late orders', 'late_orders'], ['الطلبات المتأخرة', 'late_orders'], ['which orders are overdue', 'late_orders'],
    ['low stock', 'low_stock'], ['المخزون المنخفض', 'low_stock'], ['what materials are running out', 'low_stock'],
    ['profit last 30 days', 'profit'], ['الربح آخر 30 يوم', 'profit'], ['what is the margin', 'profit'],
    ['delivery forecast', 'delivery_forecast'], ['توقع التسليم', 'delivery_forecast'],
    ['orders by stage', 'orders_by_stage'], ['الطلبات حسب المرحلة', 'orders_by_stage'],
    ['hello there', 'help'], ['', 'help'],
  ];
  for (const [q, intent] of cases) it(`"${q}" → ${intent}`, () => expect(matchIntent(q).intent).toBe(intent));
});

describe('AssistantEngine', () => {
  const order = (id: string, customerId: string, createdAt: string, dueDate: string, qty: number, price: number, stage = 1, status: Order['status'] = 'in_progress'): Order => ({
    id, customerId, site: 's', items: [{ productId: 'p1', qty, unitPrice: price }], payments: [], status, stage, createdAt, dueDate,
  });
  const data: AssistantData = {
    today: TODAY,
    customers: [
      { id: 'c1', name: 'Gulf', type: 'contractor', phone: '1', status: 'active', createdAt: '2026-01-01' },
      { id: 'c2', name: 'Dar', type: 'developer', phone: '2', status: 'active', createdAt: '2026-01-01' },
    ],
    products: [],
    stock: [
      { id: 'k1', name: 'A', category: 'board', unit: 'm', qty: 0, min: 10, cost: 1, active: true },
      { id: 'k2', name: 'B', category: 'board', unit: 'm', qty: 5, min: 10, cost: 1, active: true },
      { id: 'k3', name: 'C', category: 'board', unit: 'm', qty: 50, min: 10, cost: 1, active: true },
    ],
    costs: [{ id: 'cp', productId: 'p1', materialCost: 40, laborCost: 10, overheadPct: 0 }],
    orders: [
      order('O1', 'c1', '2026-12-02', '2026-12-20', 10, 100),            // 1000, this month
      order('O2', 'c2', '2026-12-05', '2026-12-05', 2, 50),              // 100, late
      order('O3', 'c1', '2026-11-20', '2026-12-12', 5, 100, 0, 'pending'), // 500, last month
      order('O4', 'c2', '2026-12-04', '2026-12-30', 3, 100, 1, 'cancelled'),
    ],
  };
  const engine = new AssistantEngine(() => data);

  it('sales this month excludes cancelled and other months', async () => {
    const a = await engine.ask('sales this month');
    expect(a.intent).toBe('sales');
    expect(a.summary.en).toContain('2 orders');
    expect(a.summary.en).toContain('1,100.000 KWD');
    expect(a.table?.rows.length).toBe(2);
    expect(a.how.en).toContain('2026-12-01');
  });
  it('Arabic question answered in both languages', async () => {
    const a = await engine.ask('المبيعات هذا الشهر');
    expect(a.summary.ar).toContain('1,100.000');
    expect(a.title.ar).toContain('هذا الشهر');
  });
  it('top customers ranked by revenue', async () => {
    const a = await engine.ask('top customers');
    expect(a.table?.rows[0][0]).toBe('Gulf');
    expect(a.table?.rows[0][2]).toBe('1,500.000');
  });
  it('late orders', async () => {
    const a = await engine.ask('late orders');
    expect(a.summary.en).toContain('1 late orders');
    expect(a.table?.rows[0][0]).toBe('O2');
    expect(a.table?.rows[0][3]).toBe('4');
  });
  it('low stock lists out + low items, worst first', async () => {
    const a = await engine.ask('low stock');
    expect(a.table?.rows.map((r) => r[0])).toEqual(['A', 'B']);
    expect(a.summary.en).toContain('2 materials');
  });
  it('profit defaults to last 30 days and uses cost profiles', async () => {
    const a = await engine.ask('profit');
    // O1 + O2 + O3 (all created within last 30 days of 2026-12-09 → from 2026-11-10); revenue 1600, cost 17*50 = 850
    expect(a.summary.en).toContain('750.000 KWD');
    expect(a.period?.en).toBe('Last 30 days');
    const b = await engine.ask('profit this month');
    expect(b.summary.en).toContain('Profit 500.000 KWD');
  });
  it('orders by stage counts only active orders', async () => {
    const a = await engine.ask('orders by stage');
    expect(a.table?.rows[0][1]).toBe('1'); // stage 0: O3
    expect(a.table?.rows[1][1]).toBe('2'); // stage 1: O1, O2
  });
  it('delivery forecast', async () => {
    const a = await engine.ask('delivery forecast');
    expect(a.summary.en).toContain('1 already late');
  });
  it('unknown question falls back to help', async () => {
    expect((await engine.ask('xyz')).intent).toBe('help');
  });
});
