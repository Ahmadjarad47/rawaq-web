import { PurchaseOrder } from '../../domain/purchasing/purchase-order';
import { isoDate } from '../../domain/shared/dates';

export const seedPurchaseOrders = (): PurchaseOrder[] => [
  { id: 'PO-0003', supplier: 'ديكور بلس', date: isoDate(-1), expectedDate: isoDate(6), status: 'draft',
    lines: [{ itemId: 'k4', qty: 300, unitCost: 2.9 }, { itemId: 'k6', qty: 145, unitCost: 3.1 }] },
  { id: 'PO-0002', supplier: 'أدوات الشرق', date: isoDate(-5), expectedDate: isoDate(2), status: 'sent',
    lines: [{ itemId: 'k9', qty: 250, unitCost: 2.4 }, { itemId: 'k8', qty: 200, unitCost: 3.2 }] },
  { id: 'PO-0001', supplier: 'الخليج للبلاستيك', date: isoDate(-20), expectedDate: isoDate(-13), status: 'received',
    lines: [{ itemId: 'k2', qty: 400, unitCost: 1.55 }], notes: 'تم الاستلام كاملاً' },
];
