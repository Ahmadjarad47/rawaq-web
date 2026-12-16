import { FamilyId as DoorFamily, DoorType } from '../../domain/catalog/product';
import { Quote, QuoteLine, QuoteMessage, QuoteStatus } from '../../domain/quotes/quote';
import { WinLoss, winRatePct } from '../../domain/quotes/followup';
import { dateOf } from './crm.mapper';
import { botTrap } from './bot-trap';

/** wire shapes of the quotes module (docs/modules/05-quotes.md); camelCase JSON (the quote statuses and sources are single words) */
export interface QuoteAccessoryDto { id: string; price: number; name?: string; nameEn?: string }
export interface QuoteLineDto {
  productId: string; productName: string; productNameEn: string; type: string; family: string; color: string; width: number; height: number;
  qty: number; unitPrice: number; accessories: QuoteAccessoryDto[]; lineTotal: number;
}
export interface QuoteListDto {
  id: string; no: string; customerName: string; phone: string; city?: string | null; source: 'configurator' | 'contact' | 'survey'; survey?: { id: string; no: string } | null; doorCount: number; total: number;
  eta?: string | null; status: QuoteStatus; createdAt: string; orderId?: string | null; version: number | string;
  /** part 22 */
  validUntil?: string | null; followUpAt?: string | null; lastContactAt?: string | null; expired?: boolean; lostReason?: string | null; remindersSent?: number;
}
export interface QuoteDto extends Omit<QuoteListDto, 'doorCount'> {
  email?: string | null; notes?: string | null; doorCount?: number; order?: { id: string; no: string } | null; lines: QuoteLineDto[];
  /** part 22 */
  lostNote?: string | null; messages?: QuoteMessage[];
}
export interface PublicQuoteDto {
  id: string; no: string; status: QuoteStatus; source: 'configurator' | 'contact'; total: number; eta?: string | null; createdAt: string; lines: QuoteLineDto[];
  /** spec 27 addendum: the tracking page key of the new request */
  trackingToken?: string | null;
}
/** part 22 adds the follow-up counters (open quotes): follow-up due, ending within the settings window, past their validity */
export interface QuoteCountsDto { all: number; new: number; contacted: number; converted: number; lost: number; openValue: number; followUpDue?: number; expiring?: number; expired?: number }
/** POST /quotes/{id}/convert (200 + the quote's new ETag): the order the quote became, the customer it was matched with (or created by phone) and the quote's new version */
export interface ConvertDto { quoteId: string; quoteNo: string; orderId: string; orderNo: string; customerId: string; customerCreated: boolean; wasExpired?: boolean; quoteVersion: number | string }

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
  if (d.validUntil) q.validUntil = d.validUntil;
  if (d.followUpAt) q.followUpAt = d.followUpAt;
  if (d.lastContactAt) q.lastContactAt = d.lastContactAt;
  if (d.expired !== undefined) q.expired = d.expired;
  if (d.lostReason) q.lostReason = d.lostReason;
  if (d.remindersSent !== undefined) q.remindersSent = d.remindersSent;
  if (full.lostNote) q.lostNote = full.lostNote;
  if (full.messages) q.messages = full.messages.map((m) => ({ id: m.id, status: m.status, channel: m.channel, queuedAt: m.queuedAt, sentAt: m.sentAt ?? null }));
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
    clientTotal: q.total, website: botTrap(),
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
  if (d.trackingToken) out.trackingToken = d.trackingToken;
  return out;
}

/** `GET /insights/quotes/win-loss`: the server's report with the numbers coerced and the lists defaulted (a missing rate is recomputed from the counts) */
export interface WinLossDto {
  from: string; to: string;
  totals?: Partial<WinLoss['totals']>;
  byReason?: WinLoss['byReason']; bySource?: WinLoss['bySource']; byMonth?: WinLoss['byMonth'];
}
export function winLossFromDto(d: WinLossDto): WinLoss {
  const t = d.totals ?? {};
  const converted = Number(t.converted ?? 0);
  const lost = Number(t.lost ?? 0);
  return {
    from: d.from, to: d.to,
    totals: {
      created: Number(t.created ?? 0), converted, lost, open: Number(t.open ?? 0), expired: Number(t.expired ?? 0), winRatePct: Number(t.winRatePct ?? winRatePct(converted, lost)),
      convertedValue: Number(t.convertedValue ?? 0), lostValue: Number(t.lostValue ?? 0), avgDaysToConvert: Number(t.avgDaysToConvert ?? 0),
    },
    byReason: (d.byReason ?? []).map((r) => ({ code: r.code, ar: r.ar, en: r.en, count: r.count, value: r.value, pct: r.pct })),
    bySource: (d.bySource ?? []).map((s) => ({ source: s.source, created: s.created, converted: s.converted, lost: s.lost, winRatePct: s.winRatePct ?? winRatePct(s.converted, s.lost) })),
    byMonth: (d.byMonth ?? []).map((m) => ({ month: m.month, created: m.created, converted: m.converted, lost: m.lost, winRatePct: m.winRatePct ?? winRatePct(m.converted, m.lost) })),
  };
}
