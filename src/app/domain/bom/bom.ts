import { StockItem } from '../stock/stock';

export const PROCESS_STAGES = ['cutting', 'assembly', 'finishing', 'packing'] as const;
export type ProcessStage = (typeof PROCESS_STAGES)[number];

export interface BomLine {
  itemId: string; qtyPerDoor: number; wastePct: number;
  /** door colour code this line applies to; null/absent = every colour */
  color?: string | null;
  /** the quantity grows with the door area relative to the reference size */
  scalesWithArea?: boolean;
}
export interface Bom {
  /** `bom-<productId>` */
  id: string;
  productId: string;
  lines: BomLine[];
  /** minutes per door for each process stage */
  processMinutes: Record<ProcessStage, number>;
}
/** `color` known (an order line) ⇒ only that colour's lines + the all-colour lines; unknown ⇒ colour lines averaged over the product's colours */
export interface DemandLine { productId: string; qty: number; color?: string; }

export const bomIdFor = (productId: string): string => 'bom-' + productId;
export const emptyBom = (productId: string): Bom => ({
  id: bomIdFor(productId), productId, lines: [], processMinutes: { cutting: 0, assembly: 0, finishing: 0, packing: 0 },
});

/** quantity of the item consumed per finished door, waste included */
export const lineQty = (l: BomLine): number => Math.max(0, l.qtyPerDoor) * (1 + Math.max(0, l.wastePct) / 100);
export const lineCost = (l: BomLine, items: Pick<StockItem, 'id' | 'cost'>[]): number =>
  lineQty(l) * (items.find((k) => k.id === l.itemId)?.cost ?? 0);
/**
 * Share of a door that consumes the line: 1 for an all-colour line; for a colour line, 1 when the door colour is known and matches (0 otherwise),
 * else 1 / colours of the product (the average door — same rule as the API's BOM costing).
 */
export const lineWeight = (l: BomLine, colorCount: number, color?: string): number => {
  if (!l.color) return 1;
  if (color) return l.color === color ? 1 : 0;
  return 1 / Math.max(1, colorCount);
};
/** material cost of the average door (colour lines weighted by `lineWeight`) */
export const bomMaterialCost = (b: Bom, items: Pick<StockItem, 'id' | 'cost'>[], colorCount = 1): number =>
  b.lines.reduce((s, l) => s + lineCost(l, items) * lineWeight(l, colorCount), 0);
export const processTotal = (b: Bom): number => PROCESS_STAGES.reduce((s, st) => s + (b.processMinutes[st] || 0), 0);

export interface Requirement { itemId: string; required: number; onHand: number; shortage: number; cost: number; }
/** total material needed for the given demand; products without a BOM are returned in `missing` */
export const bomRequirements = (
  boms: Bom[], items: StockItem[], demand: DemandLine[], colorCount: (productId: string) => number = () => 1,
): Requirement[] => {
  const need = new Map<string, number>();
  for (const d of demand) {
    const b = boms.find((x) => x.productId === d.productId);
    if (!b || d.qty <= 0) continue;
    for (const l of b.lines) {
      const w = lineWeight(l, colorCount(d.productId), d.color);
      if (w > 0) need.set(l.itemId, (need.get(l.itemId) ?? 0) + lineQty(l) * d.qty * w);
    }
  }
  return [...need.entries()].map(([itemId, required]) => {
    const it = items.find((k) => k.id === itemId);
    const onHand = it?.qty ?? 0;
    return { itemId, required, onHand, shortage: Math.max(0, required - onHand), cost: required * (it?.cost ?? 0) };
  }).sort((a, b) => b.shortage - a.shortage || a.itemId.localeCompare(b.itemId, undefined, { numeric: true }));
};
/** products in the demand that have no BOM yet */
export const productsWithoutBom = (boms: Bom[], demand: DemandLine[]): string[] =>
  [...new Set(demand.filter((d) => d.qty > 0 && !boms.some((b) => b.productId === d.productId && b.lines.length)).map((d) => d.productId))];
