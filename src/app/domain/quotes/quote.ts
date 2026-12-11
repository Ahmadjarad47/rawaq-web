import { IsoDate } from '../shared/dates';
import { FamilyId as DoorFamily, DoorType } from '../catalog/product';

export type QuoteStatus = 'new' | 'contacted' | 'converted' | 'lost';
export const QUOTE_STATUSES: QuoteStatus[] = ['new', 'contacted', 'converted', 'lost'];

export interface QuoteAccessory { id: string; price: number; }
export interface QuoteLine {
  productId: string;
  productName: string;
  productNameEn: string;
  type: DoorType;
  family: DoorFamily;
  color: string;
  width: number;
  height: number;
  qty: number;
  /** door price after size scaling (KWD) */
  unitPrice: number;
  accessories: QuoteAccessory[];
  /** (unitPrice + accessories) × qty */
  lineTotal: number;
}
export interface Quote {
  id: string;
  /** human number `Q-0001` (the server's `no`; the mock uses the id) */
  no: string;
  customerName: string;
  phone: string;
  email?: string;
  city?: string;
  notes?: string;
  lines: QuoteLine[];
  total: number;
  /** expected delivery date promised by the AI estimate (empty for plain contact leads) */
  eta?: IsoDate;
  status: QuoteStatus;
  createdAt: IsoDate;
  source: 'configurator' | 'contact' | 'survey';
  /** http: the site survey a `survey` quote was made from (spec 21) */
  survey?: { id: string; no: string };
  /** http: total door count of a list row (lines are only loaded with the detail) */
  doorCount?: number;
  /** http: the order this quote became (once converted) */
  orderId?: string;
  orderNo?: string;
  /** http: server version (If-Match) */
  version?: string;
}

export const quoteTotal = (lines: QuoteLine[]): number => lines.reduce((s, l) => s + l.lineTotal, 0);

/** 'Q-0001', 'Q-0002' … continues after the highest existing number. */
export const nextQuoteId = (existing: { id: string }[]): string => {
  const max = Math.max(0, ...existing.map((q) => (/^Q-(\d+)$/.test(q.id) ? +q.id.slice(2) : 0)));
  return 'Q-' + String(max + 1).padStart(4, '0');
};
