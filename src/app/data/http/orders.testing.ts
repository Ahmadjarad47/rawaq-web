import { OrderDto, OrderListDto } from './orders.mapper';

/** test fixtures: the API's order list row and detail */
export const listRow = (over: Partial<OrderListDto> = {}): OrderListDto => ({
  id: 'o1', no: 'ORD-2026-00001', customerId: 'c1', customerName: 'منى', site: 'فيلا القرين', status: 'in-progress', statusKey: 'overdue', stage: 2, stageKey: 'quality',
  orderDate: '2026-11-20', dueDate: '2026-12-01', lateDays: 6, doorCount: 3, total: 181.5, paid: 100, due: 81.5, paymentState: 'partial', version: 7, ...over,
});
export const detail = (over: Partial<OrderDto> = {}): OrderDto => ({
  ...listRow(), customerPhone: '+965 9977 1020', notes: 'ملاحظة',
  items: [{ id: 'i1', lineNo: 1, productId: 'p1', productName: 'باب', productNameEn: 'Door', color: 'oak', width: 90, height: 210, qty: 3, unitPrice: 60.5, lineTotal: 181.5 }],
  payments: [{ id: 'pay1', amount: 100, paidOn: '2026-11-25', method: 'knet', note: null, createdAt: '2026-11-25T08:00:00Z' }],
  quote: { id: 'q1', no: 'Q-0001' }, ...over,
});

