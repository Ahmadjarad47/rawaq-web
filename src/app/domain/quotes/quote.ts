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
  /** http (spec 27 addendum): the key of the public tracking page `/track/{token}`, returned once to the visitor who sent the request */
  trackingToken?: string;
  /** http: the order this quote became (once converted) */
  orderId?: string;
  orderNo?: string;
  /** http (spec 22): the last day the offer holds, the day to get back to the customer (open quotes only), the last contact, whether it is open and past its validity */
  validUntil?: IsoDate;
  followUpAt?: IsoDate;
  lastContactAt?: string;
  expired?: boolean;
  /** http: the `lost-reason` code and note of a lost quote (absent for one lost before part 22) */
  lostReason?: string;
  lostNote?: string;
  remindersSent?: number;
  /** http (detail only): the messages sent to the customer about this quote */
  messages?: QuoteMessage[];
  /** http: server version (If-Match) */
  version?: string;
}

export const quoteTotal = (lines: QuoteLine[]): number => lines.reduce((s, l) => s + l.lineTotal, 0);

/** 'Q-0001', 'Q-0002' … continues after the highest existing number. */
export const nextQuoteId = (existing: { id: string }[]): string => {
  const max = Math.max(0, ...existing.map((q) => (/^Q-(\d+)$/.test(q.id) ? +q.id.slice(2) : 0)));
  return 'Q-' + String(max + 1).padStart(4, '0');
};

/** a message to the customer about a quote (part 18 outbound messages by their subject), as the quote detail lists them */
export interface QuoteMessage { id: string; status: 'queued' | 'sent' | 'failed' | 'cancelled'; channel: 'manual' | 'whatsapp' | 'email'; queuedAt: string; sentAt: string | null }
