import { StockItem } from './stock';

/** Suggested purchase quantity to bring an item back to twice its minimum. */
export const suggestedReorderQty = (k: Pick<StockItem, 'qty' | 'min'>): number => Math.max(k.min * 2 - k.qty, 0);

/** Items at or below their minimum that are still active. */
export const needsReorder = (k: StockItem): boolean => k.active && k.qty <= k.min;

/** Total inventory value (qty × cost). */
export const stockValue = (items: StockItem[]): number => items.reduce((s, k) => s + k.qty * k.cost, 0);
