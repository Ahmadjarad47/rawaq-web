import { Customer } from '../../domain/customers/customer';
import { Product } from '../../domain/catalog/product';
import { Order, OrderItem, Payment } from '../../domain/orders/order';
import { StockItem, StockMove } from '../../domain/stock/stock';
import { Voucher } from '../../domain/vouchers/voucher';
import { Contact } from '../../domain/contacts/contact';
import { CostProfile } from '../../domain/accounting/accounting';
import { Activity } from '../../domain/activity/activity';
import { isoDate } from '../../domain/shared/dates';

/** Deterministic pseudo-random so every fresh demo looks the same. */
const rng = (seed: number) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

export const seedCustomers = (): Customer[] => {
  const d = (n: number) => isoDate(-n);
  return [
    { id: 'c1', name: 'شركة الخليج للمقاولات', type: 'contractor', phone: '+965 2245 1100', email: 'info@gulf-contracting.example', city: 'الكويت', status: 'active', createdAt: d(300) },
    { id: 'c2', name: 'مجموعة الدار العقارية', type: 'developer', phone: '+965 2299 7788', email: 'projects@aldar.example', city: 'حولي', status: 'active', createdAt: d(280) },
    { id: 'c3', name: 'معرض النخيل للأبواب', type: 'showroom', phone: '+965 2431 6677', city: 'الفروانية', status: 'active', createdAt: d(240) },
    { id: 'c4', name: 'فهد محمد العجمي', type: 'individual', phone: '+965 9912 3456', city: 'صباح السالم', status: 'active', createdAt: d(200) },
    { id: 'c5', name: 'شركة البناء الحديث', type: 'contractor', phone: '+965 2262 4455', city: 'الجهراء', status: 'active', createdAt: d(190) },
    { id: 'c6', name: 'مؤسسة الواحة للمقاولات', type: 'contractor', phone: '+965 2234 9090', city: 'الأحمدي', status: 'active', createdAt: d(150) },
    { id: 'c7', name: 'سارة عبدالله الرشيد', type: 'individual', phone: '+965 6655 2211', city: 'مشرف', status: 'active', createdAt: d(120) },
    { id: 'c8', name: 'برج السالمية للتطوير', type: 'developer', phone: '+965 2573 1020', city: 'السالمية', status: 'active', createdAt: d(100) },
    { id: 'c9', name: 'معرض الفجر للديكور', type: 'showroom', phone: '+965 2471 8800', city: 'الري', status: 'active', createdAt: d(80) },
    { id: 'c10', name: 'يوسف خالد المطيري', type: 'individual', phone: '+965 5544 7788', city: 'القرين', status: 'active', createdAt: d(60) },
    { id: 'c11', name: 'شركة المدينة الذكية', type: 'developer', phone: '+965 2208 5566', city: 'الكويت', status: 'active', createdAt: d(40) },
    { id: 'c12', name: 'ورشة الإتقان', type: 'contractor', phone: '+965 2390 1212', city: 'الشويخ', status: 'inactive', createdAt: d(30) },
  ];
};

export const seedProducts = (): Product[] => [
  { id: 'p1', type: 'PVC', family: 'plain', name: 'باب PVC سادة', nameEn: 'PVC Plain Door', width: 90, height: 210, price: 38, colors: ['white', 'lightgrey', 'beige'], active: true, description: 'باب داخلي اقتصادي مقاوم للرطوبة' },
  { id: 'p2', type: 'PVC', family: 'engraved', name: 'باب PVC محفور', nameEn: 'PVC Engraved Door', width: 90, height: 210, price: 46, colors: ['white', 'beige', 'oak'], active: true },
  { id: 'p3', type: 'PVC', family: 'modern', name: 'باب PVC مودرن', nameEn: 'PVC Modern Door', width: 90, height: 210, price: 52, colors: ['white', 'lightgrey', 'black', 'walnut'], active: true },
  { id: 'p4', type: 'WPVC', family: 'plain', name: 'باب WPC سادة', nameEn: 'WPC Plain Door', width: 90, height: 210, price: 64, colors: ['white', 'beige', 'oak', 'walnut'], active: true, description: 'مقاوم للماء والنمل الأبيض' },
  { id: 'p5', type: 'WPVC', family: 'engraved', name: 'باب WPC محفور', nameEn: 'WPC Engraved Door', width: 90, height: 210, price: 78, colors: ['white', 'oak', 'walnut'], active: true },
  { id: 'p6', type: 'WPVC', family: 'modern', name: 'باب WPC مودرن', nameEn: 'WPC Modern Door', width: 100, height: 220, price: 89, colors: ['lightgrey', 'black', 'walnut', 'oak'], active: true },
  { id: 'p7', type: 'WPVC', family: 'concealed', name: 'باب WPC مخفي', nameEn: 'WPC Concealed Door', width: 90, height: 230, price: 112, colors: ['white', 'lightgrey', 'black'], active: true },
  { id: 'p8', type: 'WPVC', family: 'sliding', name: 'باب WPC سحاب', nameEn: 'WPC Sliding Door', width: 100, height: 220, price: 125, colors: ['white', 'oak', 'black'], active: true },
  { id: 'p9', type: 'WPVC', family: 'luxury', name: 'باب WPC فاخر', nameEn: 'WPC Luxury Door', width: 100, height: 230, price: 168, colors: ['walnut', 'oak', 'black'], active: true },
  { id: 'p10', type: 'WPVC', family: 'glass', name: 'باب WPC زجاج', nameEn: 'WPC Glass Door', width: 90, height: 210, price: 98, colors: ['white', 'lightgrey', 'black'], active: true },
];

export const seedStock = (): StockItem[] => [
  { id: 'k1', name: 'بروفايل PVC أبيض', category: 'profile', unit: 'متر', qty: 1850, min: 600, cost: 1.4, active: true, supplier: 'الخليج للبلاستيك' },
  { id: 'k2', name: 'بروفايل PVC رمادي', category: 'profile', unit: 'متر', qty: 420, min: 500, cost: 1.55, active: true, supplier: 'الخليج للبلاستيك' },
  { id: 'k3', name: 'لوح WPC خام 2.4م', category: 'board', unit: 'لوح', qty: 140, min: 60, cost: 14.5, active: true, supplier: 'شنغهاي WPC' },
  { id: 'k4', name: 'فيلم تكسية جوزي', category: 'finish', unit: 'متر', qty: 0, min: 150, cost: 2.9, active: true, supplier: 'ديكور بلس' },
  { id: 'k5', name: 'فيلم تكسية بلوط', category: 'finish', unit: 'متر', qty: 260, min: 150, cost: 2.9, active: true, supplier: 'ديكور بلس' },
  { id: 'k6', name: 'فيلم تكسية أسود', category: 'finish', unit: 'متر', qty: 95, min: 120, cost: 3.1, active: true, supplier: 'ديكور بلس' },
  { id: 'k7', name: 'مفصلات ستانلس', category: 'hardware', unit: 'قطعة', qty: 980, min: 400, cost: 0.65, active: true, supplier: 'أدوات الشرق' },
  { id: 'k8', name: 'قفل باب داخلي', category: 'hardware', unit: 'قطعة', qty: 310, min: 200, cost: 3.2, active: true, supplier: 'أدوات الشرق' },
  { id: 'k9', name: 'مقبض ألمنيوم', category: 'hardware', unit: 'قطعة', qty: 55, min: 150, cost: 2.4, active: true, supplier: 'أدوات الشرق' },
  { id: 'k10', name: 'زجاج مقسّى 6مم', category: 'glass', unit: 'م²', qty: 48, min: 30, cost: 9.8, active: true, supplier: 'زجاج الكويت' },
  { id: 'k11', name: 'حشوة عازلة رغوية', category: 'board', unit: 'لتر', qty: 220, min: 80, cost: 1.9, active: true },
  { id: 'k12', name: 'غراء صناعي', category: 'finish', unit: 'كجم', qty: 64, min: 40, cost: 3.5, active: true },
  { id: 'k13', name: 'كرتون تغليف', category: 'packaging', unit: 'قطعة', qty: 520, min: 200, cost: 0.55, active: true },
  { id: 'k14', name: 'شريط حافة PVC', category: 'finish', unit: 'متر', qty: 3400, min: 1000, cost: 0.18, active: true },
];

export const seedMoves = (): StockMove[] => [
  { id: 'm1', itemId: 'k1', kind: 'in', qty: 1000, date: isoDate(-14), ref: 'PO-0012', note: 'استلام مورد' },
  { id: 'm2', itemId: 'k3', kind: 'in', qty: 80, date: isoDate(-9), ref: 'PO-0013' },
  { id: 'm3', itemId: 'k4', kind: 'out', qty: 120, date: isoDate(-4), ref: 'ISS-0007' },
  { id: 'm4', itemId: 'k9', kind: 'out', qty: 80, date: isoDate(-3), ref: 'ISS-0008' },
];

export const seedVouchers = (): Voucher[] => [
  { id: 'v1', no: 'ISS-0007', orderId: 'ORD-2026-00004', date: isoDate(-4), lines: [{ itemId: 'k4', qty: 120 }], status: 'issued', issuedBy: 'مستودع' },
  { id: 'v2', no: 'ISS-0008', orderId: 'ORD-2026-00006', date: isoDate(-3), lines: [{ itemId: 'k9', qty: 80 }, { itemId: 'k7', qty: 160 }], status: 'issued', issuedBy: 'مستودع' },
  { id: 'v3', no: 'ISS-0009', orderId: 'ORD-2026-00011', date: isoDate(0), lines: [{ itemId: 'k3', qty: 12 }, { itemId: 'k5', qty: 40 }], status: 'draft' },
];

export const seedContacts = (): Contact[] => [
  { id: 't1', name: 'أبو سلطان', phone: '+965 9988 1234', role: 'مشرف موقع', company: 'شركة الخليج للمقاولات', createdAt: isoDate(-90) },
  { id: 't2', name: 'م. هدى الكندري', phone: '+965 6677 8899', role: 'مهندسة مشاريع', company: 'مجموعة الدار العقارية', createdAt: isoDate(-70) },
  { id: 't3', name: 'ناصر السعيد', phone: '+965 5522 3344', role: 'مندوب مورد', company: 'ديكور بلس', createdAt: isoDate(-50) },
  { id: 't4', name: 'جاسم الفضلي', phone: '+965 9900 4455', role: 'فني تركيب', createdAt: isoDate(-40) },
  { id: 't5', name: 'بدر الهاجري', phone: '+965 6612 7788', role: 'مورد زجاج', company: 'زجاج الكويت', createdAt: isoDate(-20) },
];

export const seedCosts = (): CostProfile[] =>
  seedProducts().map((p) => ({ id: 'cp-' + p.id, productId: p.id, materialCost: +(p.price * 0.42).toFixed(3), laborCost: +(p.price * 0.16).toFixed(3), overheadPct: 8 }));

export const seedOrders = (): Order[] => {
  const r = rng(7);
  const prods = seedProducts();
  const customers = seedCustomers().filter((c) => c.status === 'active');
  const sites = ['فيلا القرين', 'برج السالمية', 'مجمع الري', 'شاليه الخيران', 'مدرسة الجهراء', 'عمارة حولي', 'فيلا مشرف', 'مستشفى الأحمدي', 'مكاتب شرق', 'قسائم صباح السالم'];
  const payMethods: Payment['method'][] = ['cash', 'knet', 'transfer', 'cheque'];
  const out: Order[] = [];
  for (let n = 1; n <= 28; n++) {
    const created = -Math.floor(r() * 75) - 1;
    const lead = 12 + Math.floor(r() * 18);
    const itemCount = 1 + Math.floor(r() * 3);
    const items: OrderItem[] = Array.from({ length: itemCount }, () => {
      const p = prods[Math.floor(r() * prods.length)];
      return { productId: p.id, qty: 1 + Math.floor(r() * 14), unitPrice: p.price, color: p.colors[Math.floor(r() * p.colors.length)], width: p.width, height: p.height };
    });
    const total = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    const age = -created;
    const stage = Math.min(5, Math.floor((age / (lead + 6)) * 6 + r() * 1.2));
    const cancelled = r() < 0.06;
    const status = cancelled ? 'cancelled' : stage >= 5 ? 'completed' : stage === 0 ? 'pending' : 'in_progress';
    const paidFrac = status === 'completed' ? (r() < 0.85 ? 1 : 0.6) : r() < 0.25 ? 0 : 0.3 + r() * 0.5;
    const payments: Payment[] = paidFrac > 0 && !cancelled
      ? [{ amount: +(total * paidFrac).toFixed(3), date: isoDate(created + 2), method: payMethods[Math.floor(r() * 4)] }]
      : [];
    out.push({
      id: `ORD-2026-${String(n).padStart(5, '0')}`,
      customerId: customers[Math.floor(r() * customers.length)].id,
      site: sites[Math.floor(r() * sites.length)],
      items, payments, status, stage: cancelled ? 0 : status === 'completed' ? 5 : stage,
      createdAt: isoDate(created), dueDate: isoDate(created + lead),
    });
  }
  // Recent orders at the front of the pipeline so the demo shows a loaded factory (pending + queue + capacity pressure).
  out.slice(-7).forEach((o, i) => {
    const age = 1 + (i % 4);
    const lead = 12 + ((i * 3) % 9);
    o.createdAt = isoDate(-age);
    o.dueDate = isoDate(-age + lead);
    o.stage = i % 3 === 2 ? 1 : 0;
    o.status = o.stage === 0 ? 'pending' : 'in_progress';
    o.items = o.items.map((it) => ({ ...it, qty: 2 + ((i * 3 + it.qty) % 5) }));
    const total = o.items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);
    if (i < 2) { // two overdue orders for the late-orders demo
      o.createdAt = isoDate(-22 + i * 4); o.dueDate = isoDate(-4 + i * 3); o.stage = 1; o.status = 'in_progress';
    }
    o.payments = i % 2 === 0 ? [{ amount: +(total * 0.3).toFixed(3), date: isoDate(-age), method: 'transfer' }] : [];
  });
  return out.sort((a, b) => b.id.localeCompare(a.id));
};

export const seedActivities = (): Activity[] => [
  { id: 'a1', at: Date.now() - 36e5, kind: 'order', text: 'طلب جديد ORD-2026-00028', textEn: 'New order ORD-2026-00028' },
  { id: 'a2', at: Date.now() - 4 * 36e5, kind: 'stage', text: 'ORD-2026-00021 انتقل إلى فحص الجودة', textEn: 'ORD-2026-00021 moved to Quality check' },
  { id: 'a3', at: Date.now() - 20 * 36e5, kind: 'stock', text: 'سند صرف ISS-0009 (مسودة)', textEn: 'Issue voucher ISS-0009 (draft)' },
  { id: 'a4', at: Date.now() - 30 * 36e5, kind: 'pay', text: 'دفعة جديدة على ORD-2026-00017', textEn: 'New payment on ORD-2026-00017' },
];
