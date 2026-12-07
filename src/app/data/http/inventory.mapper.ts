import { PoLine, PoStatus, PoSuggestion, PoSummary, PurchaseOrder } from '../../domain/purchasing/purchase-order';
import { StockItem, StockMove } from '../../domain/stock/stock';
import { Voucher, VoucherLine, VoucherStatus } from '../../domain/vouchers/voucher';
import { Shortage } from '../../domain/vouchers/voucher-rules';
import { dateOf } from './crm.mapper';

/** wire shapes of the inventory module (docs/modules/07-inventory.md); camelCase JSON, SPA `min` <-> API `minQty` */
export interface StockItemDto {
  id: string; name: string; category: string; unit: string; qty: number; minQty: number; cost: number; active: boolean;
  supplier?: string | null; materialKey?: string | null; leadDays?: number | string | null; level?: string; value?: number; version: number | string;
}
export interface StockSummary { count: number; value: number; low: number; out: number }
export interface StockMoveDto {
  id: string; itemId: string; itemName?: string; unit?: string; kind: 'in' | 'out' | 'adjust'; qty: number; delta: number; balanceAfter: number;
  date: string; at: string; ref?: string | null; note?: string | null; source?: string; sourceId?: string | null; createdBy?: string | null;
}
/** POST /stock-moves answer: the ledger row, the item's new balance + version, and whether an `out` was cut at zero */
export interface PostMoveDto { move: StockMoveDto; item: { id: string; qty: number; level: string; version: number | string }; clamped: boolean }
export interface PostMoveResult { move: StockMove; qty: number; version: string; clamped: boolean }

export interface VoucherListDto {
  id: string; no: string; orderId?: string | null; orderNo?: string | null; date: string; status: VoucherStatus; issuedBy?: string | null;
  lineCount: number; qty: number; value: number; version: number | string;
}
export interface VoucherLineDto { itemId: string; itemName?: string; unit?: string; cost?: number; qty: number; value?: number }
export interface VoucherDto extends VoucherListDto { note?: string | null; issuedAt?: string | null; cancelledAt?: string | null; lines: VoucherLineDto[]; createdAt?: string }

export interface PoListDto {
  id: string; no: string; supplier?: string | null; date: string; expectedDate: string; status: PoStatus; total: number; lineCount: number; version: number | string;
}
export interface PoLineDto { itemId: string; itemName?: string; unit?: string; qty: number; unitCost: number; lineTotal?: number }
export interface PoDto extends PoListDto { notes?: string | null; lines: PoLineDto[]; sentAt?: string | null; receivedAt?: string | null; cancelledAt?: string | null; createdAt?: string }
export interface PoSummaryDto { openCount: number; openValue: number; byStatus: Partial<Record<PoStatus, number>> }

const ver = (etag: string | null | undefined, v: number | string | undefined | null): string | undefined => etag ?? (v === undefined || v === null ? undefined : String(v));

// ---- stock items ----
export function stockFromDto(d: StockItemDto, etag?: string | null): StockItem {
  const k: StockItem = { id: d.id, name: d.name, category: d.category, unit: d.unit, qty: Number(d.qty), min: Number(d.minQty), cost: Number(d.cost), active: d.active };
  if (d.supplier) k.supplier = d.supplier;
  if (d.materialKey) k.materialKey = d.materialKey;
  if (d.leadDays !== null && d.leadDays !== undefined && d.leadDays !== '' && Number.isFinite(Number(d.leadDays))) k.leadDays = Number(d.leadDays);
  const v = ver(etag, d.version);
  if (v !== undefined) k.version = v;
  return k;
}
const stockFields = (k: StockItem) => ({
  name: k.name.trim(), category: k.category, unit: k.unit.trim(), minQty: k.min, cost: k.cost,
  supplier: k.supplier?.trim() || null, materialKey: k.materialKey || null, leadDays: k.leadDays ?? null, active: k.active,
});
/** POST body (`openingQty` posts the opening `adjust` move) */
export const stockToCreateBody = (k: StockItem, openingQty = 0): unknown => ({ ...stockFields(k), ...(openingQty > 0 ? { openingQty } : {}) });
/** PUT body: never carries the quantity (the server answers 400 `StockItem.QtyNotEditable`; only moves change it) */
export const stockToUpdateBody = (k: StockItem): unknown => stockFields(k);

// ---- ledger ----
export function moveFromDto(d: StockMoveDto): StockMove {
  const m: StockMove = { id: d.id, itemId: d.itemId, kind: d.kind, qty: Number(d.qty), date: dateOf(d.date), delta: Number(d.delta), balanceAfter: Number(d.balanceAfter), at: d.at };
  if (d.ref) m.ref = d.ref;
  if (d.note) m.note = d.note;
  if (d.source) m.source = d.source;
  if (d.createdBy) m.createdBy = d.createdBy;
  if (d.itemName) m.itemName = d.itemName;
  if (d.unit) m.unit = d.unit;
  return m;
}
export const moveToBody = (m: Pick<StockMove, 'itemId' | 'kind' | 'qty' | 'date' | 'ref' | 'note'>): unknown => ({
  itemId: m.itemId, kind: m.kind, qty: m.qty, date: m.date, ref: m.ref?.trim() || null, note: m.note?.trim() || null,
});
export const postMoveFromDto = (d: PostMoveDto): PostMoveResult => ({ move: moveFromDto(d.move), qty: Number(d.item.qty), version: String(d.item.version), clamped: d.clamped });

// ---- vouchers ----
export const voucherLineFromDto = (l: VoucherLineDto): VoucherLine => {
  const o: VoucherLine = { itemId: l.itemId, qty: Number(l.qty) };
  if (l.itemName) o.itemName = l.itemName;
  if (l.unit) o.unit = l.unit;
  if (l.cost !== undefined && l.cost !== null) o.cost = Number(l.cost);
  return o;
};
/** list row (no lines) or detail -> Voucher; the header ETag wins over the body `version` */
export function voucherFromDto(d: VoucherListDto | VoucherDto, etag?: string | null): Voucher {
  const full = d as VoucherDto;
  const v: Voucher = {
    id: d.id, no: d.no, date: dateOf(d.date), status: d.status, lines: (full.lines ?? []).map(voucherLineFromDto),
    server: { lineCount: d.lineCount, qty: Number(d.qty), value: Number(d.value) },
  };
  if (d.orderId) v.orderId = d.orderId;
  if (d.orderNo) v.orderNo = d.orderNo;
  if (d.issuedBy) v.issuedBy = d.issuedBy;
  if (full.note) v.note = full.note;
  const x = ver(etag, d.version);
  if (x !== undefined) v.version = x;
  return v;
}
export const needsVoucherDetail = (v: Voucher): boolean => v.lines.length === 0 && (v.server?.lineCount ?? 0) > 0;
export interface VoucherBodyOptions { issueNow?: boolean; issuedBy?: string }
/** POST/PUT body (`issueNow` is POST only) */
export const voucherToBody = (v: Pick<Voucher, 'orderId' | 'date' | 'note' | 'lines'>, o: VoucherBodyOptions = {}): unknown => ({
  orderId: v.orderId || null, date: v.date, note: v.note?.trim() || null,
  lines: v.lines.map((l) => ({ itemId: l.itemId, qty: l.qty })),
  ...(o.issueNow ? { issueNow: true } : {}), ...(o.issuedBy ? { issuedBy: o.issuedBy } : {}),
});
/** the lines of a 422 `Voucher.Shortage` (problem body `shortages`, or under `extensions`) */
export function shortagesFromError(body: unknown): (Shortage & { itemName?: string })[] {
  const b = body as { shortages?: unknown; extensions?: { shortages?: unknown } } | undefined;
  const raw = b?.shortages ?? b?.extensions?.shortages;
  if (!Array.isArray(raw)) return [];
  return raw.map((s: { itemId: string; itemName?: string; need: number; have: number; short: number }) => ({
    itemId: s.itemId, itemName: s.itemName, need: Number(s.need), have: Number(s.have), short: Number(s.short),
  }));
}

// ---- purchase orders ----
export const poLineFromDto = (l: PoLineDto): PoLine => {
  const o: PoLine = { itemId: l.itemId, qty: Number(l.qty), unitCost: Number(l.unitCost) };
  if (l.itemName) o.itemName = l.itemName;
  if (l.unit) o.unit = l.unit;
  return o;
};
export function poFromDto(d: PoListDto | PoDto, etag?: string | null): PurchaseOrder {
  const full = d as PoDto;
  const p: PurchaseOrder = {
    id: d.id, no: d.no, supplier: d.supplier ?? '', date: dateOf(d.date), expectedDate: dateOf(d.expectedDate), status: d.status,
    lines: (full.lines ?? []).map(poLineFromDto), server: { total: Number(d.total), lineCount: d.lineCount },
  };
  if (full.notes) p.notes = full.notes;
  const v = ver(etag, d.version);
  if (v !== undefined) p.version = v;
  return p;
}
export const needsPoDetail = (p: PurchaseOrder): boolean => p.lines.length === 0 && (p.server?.lineCount ?? 0) > 0;
export const poToBody = (p: Pick<PurchaseOrder, 'supplier' | 'date' | 'expectedDate' | 'notes' | 'lines'>): unknown => ({
  supplier: p.supplier.trim(), date: p.date, expectedDate: p.expectedDate, notes: p.notes?.trim() || null,
  lines: p.lines.map((l) => ({ itemId: l.itemId, qty: l.qty, unitCost: l.unitCost })),
});
export const poSummaryFromDto = (d: PoSummaryDto): PoSummary => ({
  openCount: d.openCount, openValue: Number(d.openValue),
  byStatus: { draft: d.byStatus?.draft ?? 0, sent: d.byStatus?.sent ?? 0, received: d.byStatus?.received ?? 0, cancelled: d.byStatus?.cancelled ?? 0 },
});
export const suggestionsFromDto = (d: PoSuggestion[]): PoSuggestion[] =>
  d.map((s) => ({ supplier: s.supplier ?? '', total: Number(s.total), lines: s.lines.map((l) => ({ ...l, qty: Number(l.qty), unitCost: Number(l.unitCost) })) }));
