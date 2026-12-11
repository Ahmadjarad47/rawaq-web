import { FamilyId as DoorFamily, DoorType } from '../../domain/catalog/product';
import { Quote, QuoteLine, QuoteStatus } from '../../domain/quotes/quote';
import { dateOf } from './crm.mapper';

/** wire shapes of the quotes module (docs/modules/05-quotes.md); camelCase JSON (the quote statuses and sources are single words) */
export interface QuoteAccessoryDto { id: string; price: number; name?: string; nameEn?: string }
export interface QuoteLineDto {
  productId: string; productName: string; productNameEn: string; type: string; family: string; color: string; width: number; height: number;
  qty: number; unitPrice: number; accessories: QuoteAccessoryDto[]; lineTotal: number;
}
export interface QuoteListDto {
  id: string; no: string; customerName: string; phone: string; city?: string | null; source: 'configurator' | 'contact' | 'survey'; survey?: { id: string; no: string } | null; doorCount: number; total: number;
  eta?: string | null; status: QuoteStatus; createdAt: string; orderId?: string | null; version: number | string;
}
export interface QuoteDto extends Omit<QuoteListDto, 'doorCount'> {
  email?: string | null; notes?: string | null; doorCount?: number; order?: { id: string; no: string } | null; lines: QuoteLineDto[];
}
export interface PublicQuoteDto {
  id: string; no: string; status: QuoteStatus; source: 'configurator' | 'contact'; total: number; eta?: string | null; createdAt: string; lines: QuoteLineDto[];
}
export interface QuoteCountsDto { all: number; new: number; contacted: number; converted: number; lost: number; openValue: number }
/** POST /quotes/{id}/convert (200 + the quote's new ETag): the order the quote became, the customer it was matched with (or created by phone) and the quote's new version */
export interface ConvertDto { quoteId: string; quoteNo: string; orderId: string; orderNo: string; customerId: string; customerCreated: boolean; quoteVersion: number | string }

export function quoteLineFromDto(d: QuoteLineDto): QuoteLine {
  return {
    productId: d.productId, productName: d.productName, productNameEn: d.productNameEn, type: d.type as DoorType, family: d.family as DoorFamily, color: d.color,
    width: d.width, height: d.height, qty: d.qty, unitPrice: d.unitPrice, accessories: (d.accessories ?? []).map((a) => ({ id: a.id, price: a.price })), lineTotal: d.lineTotal,
  };
}

/** list row (no lines) or detail (with lines + the order it became) -> Quote */
export function quoteFromDto(d: QuoteListDto | QuoteDto): Quote {
  const full = d as QuoteDto;
  const lines = (full.lines ?? []).map(quoteLineFromDto);
  const q: Quote = {
    id: d.id, no: d.no, customerName: d.customerName, phone: d.phone, city: d.city || undefined, source: d.source, status: d.status,
    total: d.total, createdAt: dateOf(d.createdAt), lines, version: String(d.version),
    doorCount: d.doorCount ?? lines.reduce((s, l) => s + l.qty, 0),
  };
  if (full.email) q.email = full.email;
  if (full.notes) q.notes = full.notes;
  if (d.eta) q.eta = d.eta;
  if (d.orderId) q.orderId = d.orderId;
  if (d.survey) q.survey = d.survey;
  if (full.order) { q.orderId = full.order.id; q.orderNo = full.order.no; }
  return q;
}

export interface NewQuoteInput {
  customerName: string; phone: string; email?: string; city?: string; notes?: string; source: 'configurator' | 'contact'; eta?: string; total: number;
  lines: { productId: string; color: string; width: number; height: number; qty: number; accessories: { id: string }[] }[];
}

/** POST /public/quotes body: ids and dimensions only, the server prices everything (`total` rides along as `clientTotal`, informational) */
export function publicQuoteBody(q: NewQuoteInput, accessoryIds?: (lineIndex: number) => string[]): unknown {
  return {
    customerName: q.customerName.trim(), phone: q.phone.trim(), email: q.email?.trim() || null, city: q.city?.trim() || null, notes: q.notes?.trim() || null,
    source: q.source, eta: q.eta || null,
    lines: q.lines.map((l, i) => ({ productId: l.productId, color: l.color, width: l.width, height: l.height, qty: l.qty, accessoryIds: accessoryIds ? accessoryIds(i) : l.accessories.map((a) => a.id) })),
    clientTotal: q.total, website: '',
  };
}

/** the public response -> a Quote (what the confirmation shows: the server's number, total and prices) */
export function quoteFromPublicDto(d: PublicQuoteDto, q: NewQuoteInput): Quote {
  const lines = d.lines.map(quoteLineFromDto);
  const out: Quote = {
    id: d.id, no: d.no, customerName: q.customerName.trim(), phone: q.phone.trim(), source: d.source, status: d.status, total: d.total, createdAt: dateOf(d.createdAt),
    lines, doorCount: lines.reduce((s, l) => s + l.qty, 0),
  };
  if (q.email) out.email = q.email.trim();
  if (q.city) out.city = q.city.trim();
  if (q.notes) out.notes = q.notes.trim();
  if (d.eta) out.eta = d.eta;
  return out;
}
