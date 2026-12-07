import { PoDto, PoListDto, StockItemDto, StockMoveDto, VoucherDto, VoucherListDto } from './inventory.mapper';

/** test fixtures: the API's inventory rows */
export const stockRow = (over: Partial<StockItemDto> = {}): StockItemDto => ({
  id: 'k1', name: 'بروفايل PVC أبيض', category: 'profile', unit: 'متر', qty: 100, minQty: 60, cost: 1.4, active: true, supplier: 'الخليج للبلاستيك',
  materialKey: 'profile_white', level: 'ok', value: 140, version: 3, ...over,
});
export const moveRow = (over: Partial<StockMoveDto> = {}): StockMoveDto => ({
  id: 'm1', itemId: 'k1', itemName: 'بروفايل PVC أبيض', unit: 'متر', kind: 'out', qty: 12, delta: -12, balanceAfter: 88, date: '2026-12-07', at: '2026-12-07T08:00:00Z',
  ref: 'ISS-0009', note: 'ORD-2026-00004', source: 'voucher-issue', sourceId: 'v1', createdBy: 'owner', ...over,
});
export const voucherRow = (over: Partial<VoucherListDto> = {}): VoucherListDto => ({
  id: 'v1', no: 'ISS-0009', orderId: 'o1', orderNo: 'ORD-2026-00004', date: '2026-12-07', status: 'draft', issuedBy: null, lineCount: 2, qty: 52, value: 100.5, version: 5, ...over,
});
export const voucherDetail = (over: Partial<VoucherDto> = {}): VoucherDto => ({
  ...voucherRow(), note: 'صرف', issuedAt: null, cancelledAt: null,
  lines: [
    { itemId: 'k1', itemName: 'بروفايل PVC أبيض', unit: 'متر', cost: 1.4, qty: 12, value: 16.8 },
    { itemId: 'k2', itemName: 'بروفايل PVC رمادي', unit: 'متر', cost: 1.55, qty: 40, value: 62 },
  ], ...over,
});
export const poRow = (over: Partial<PoListDto> = {}): PoListDto => ({
  id: 'po1', no: 'PO-0003', supplier: 'ديكور بلس', date: '2026-12-07', expectedDate: '2026-12-14', status: 'draft', total: 1160.5, lineCount: 2, version: 2, ...over,
});
export const poDetail = (over: Partial<PoDto> = {}): PoDto => ({
  ...poRow(), notes: null, lines: [
    { itemId: 'k1', itemName: 'بروفايل PVC أبيض', unit: 'متر', qty: 300, unitCost: 2.9, lineTotal: 870 },
    { itemId: 'k2', itemName: 'بروفايل PVC رمادي', unit: 'متر', qty: 145, unitCost: 2, lineTotal: 290 },
  ], ...over,
});
