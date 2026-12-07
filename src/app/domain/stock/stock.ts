import { IsoDate } from '../shared/dates';
/** id of a stock category (master data; label key `stock.cat.<id>`) */
export type StockCategory = string;
/** active stock categories in display order; refreshed in place from master data */
export const STOCK_CATEGORIES: StockCategory[] = ['profile', 'board', 'hardware', 'glass', 'finish', 'packaging'];
export interface StockItem {
  id: string; name: string; category: StockCategory; unit: string;
  qty: number; min: number; cost: number; active: boolean; supplier?: string;
  /** ETA engine material key (server) */
  materialKey?: string;
  /** supplier lead time in working days for the ETA engine; absent = the planning default */
  leadDays?: number;
  /** server version (ETag) used as If-Match; absent on mock data */
  version?: string;
}
export type StockLevel = 'ok' | 'low' | 'out';
export const stockLevel = (k: StockItem): StockLevel => (k.qty <= 0 ? 'out' : k.qty <= k.min ? 'low' : 'ok');
export interface StockMove {
  id: string; itemId: string; kind: 'in' | 'out' | 'adjust'; qty: number; date: IsoDate; ref?: string; note?: string;
  /** ledger fields filled by the server: the signed change actually applied, the balance after it, the posting time and where it came from */
  delta?: number; balanceAfter?: number; at?: string; source?: string; createdBy?: string; itemName?: string; unit?: string;
}
