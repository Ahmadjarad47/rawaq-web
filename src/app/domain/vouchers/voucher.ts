import { IsoDate } from '../shared/dates';
export type VoucherStatus = 'draft' | 'issued' | 'cancelled';
/** `itemName`/`unit`/`cost` come with the server detail (the print sheet) */
export interface VoucherLine { itemId: string; qty: number; itemName?: string; unit?: string; cost?: number; }
/** Issue voucher: materials released from stock to production for an order. */
export interface Voucher {
  id: string; no: string; orderId?: string; date: IsoDate; lines: VoucherLine[]; status: VoucherStatus; note?: string; issuedBy?: string;
  /** http: the human order number (`orderId` is the server uuid) */
  orderNo?: string;
  /** http: ETag (If-Match) */
  version?: string;
  /** http list rows carry no lines: the server's totals (lines are read with the detail) */
  server?: { lineCount: number; qty: number; value: number };
}
