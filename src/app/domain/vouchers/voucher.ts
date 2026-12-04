import { IsoDate } from '../shared/dates';
export type VoucherStatus = 'draft' | 'issued' | 'cancelled';
export interface VoucherLine { itemId: string; qty: number; }
/** Issue voucher: materials released from stock to production for an order. */
export interface Voucher { id: string; no: string; orderId?: string; date: IsoDate; lines: VoucherLine[]; status: VoucherStatus; note?: string; issuedBy?: string; }
