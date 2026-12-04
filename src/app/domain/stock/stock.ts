import { IsoDate } from '../shared/dates';
export type StockCategory = 'profile' | 'board' | 'hardware' | 'glass' | 'finish' | 'packaging';
export const STOCK_CATEGORIES: StockCategory[] = ['profile', 'board', 'hardware', 'glass', 'finish', 'packaging'];
export interface StockItem {
  id: string; name: string; category: StockCategory; unit: string;
  qty: number; min: number; cost: number; active: boolean; supplier?: string;
}
export type StockLevel = 'ok' | 'low' | 'out';
export const stockLevel = (k: StockItem): StockLevel => (k.qty <= 0 ? 'out' : k.qty <= k.min ? 'low' : 'ok');
export interface StockMove { id: string; itemId: string; kind: 'in' | 'out' | 'adjust'; qty: number; date: IsoDate; ref?: string; note?: string; }
