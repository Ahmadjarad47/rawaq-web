import { CostProfile } from '../../domain/accounting/accounting';
import { Bom, BomLine, ProcessStage, bomIdFor } from '../../domain/bom/bom';
import { Product } from '../../domain/catalog/product';

/* ---------- wire shapes (docs/modules/03-catalog.md) ---------- */

/** GET /public/products: the active catalogue, no version */
export interface PublicProductDto {
  id: string; slug: string; type: string; family: string; name: string; nameEn: string; width: number; height: number; price: number;
  colors: string[]; description: string | null;
}
/** GET /products (PagedList item) and the single-product responses */
export interface ProductDto extends PublicProductDto { active: boolean; version: number | string; hasBom?: boolean; hasCostProfile?: boolean }

export interface CostRowDto {
  productId: string; hasProfile?: boolean; materialCost: number; laborCost: number; overheadPct: number; version: number | string | null;
}
export interface CostProfileDto { productId: string; materialCost: number; laborCost: number; overheadPct: number; unitCost?: number; version: number | string }

export interface ProcessMinutesDto { cutting: number; assembly: number; finishing: number; packing: number }
export interface BomLineDto { lineNo?: number; itemId: string; itemName?: string | null; unit?: string | null; qtyPerDoor: number | string; wastePct: number | string; color?: string | null; scalesWithArea?: boolean }
export interface BomDto { productId: string; lines: BomLineDto[]; processMinutes: ProcessMinutesDto; version: number | string }
/** GET /boms row; `lines` is null without `?include=lines` (the list reads them in the same call) */
export interface BomSummaryDto { productId: string; lineCount: number; processMinutes: ProcessMinutesDto; version: number | string; lines?: BomLineDto[] | null }

/* ---------- products ---------- */

export const productFromDto = (d: PublicProductDto | ProductDto): Product => ({
  id: d.id, slug: d.slug, type: d.type, family: d.family, name: d.name, nameEn: d.nameEn, width: d.width, height: d.height,
  price: Number(d.price), colors: [...d.colors],
  // the public endpoint only returns active products and carries no flag
  active: 'active' in d ? d.active : true,
  description: d.description ?? undefined,
});

/** `slug` is never sent: a missing one keeps the old slug on update and is derived from `nameEn` on create (R5) */
export const productToBody = (p: Product): Record<string, unknown> => ({
  type: p.type, family: p.family, name: p.name, nameEn: p.nameEn, width: p.width, height: p.height, price: p.price,
  colors: p.colors, active: p.active, description: p.description ?? null,
});

/* ---------- cost profiles ---------- */

export const costProfileIdFor = (productId: string): string => 'cp-' + productId;
export const productIdOfCost = (id: string): string => id.replace(/^cp-/, '');

export const costFromDto = (d: CostRowDto | CostProfileDto): CostProfile => ({
  id: costProfileIdFor(d.productId), productId: d.productId,
  materialCost: Number(d.materialCost), laborCost: Number(d.laborCost), overheadPct: Number(d.overheadPct),
});
export const costToBody = (c: CostProfile): Record<string, number> => ({ materialCost: c.materialCost, laborCost: c.laborCost, overheadPct: c.overheadPct });

/* ---------- BOMs ---------- */

const minutes = (m: ProcessMinutesDto): Record<ProcessStage, number> => ({
  cutting: Number(m.cutting) || 0, assembly: Number(m.assembly) || 0, finishing: Number(m.finishing) || 0, packing: Number(m.packing) || 0,
});
export const productIdOfBom = (id: string): string => id.replace(/^bom-/, '');

export const bomFromDto = (d: BomDto | BomSummaryDto): Bom => ({
  id: bomIdFor(d.productId), productId: d.productId,
  lines: (d.lines ?? []).map((l): BomLine => ({ itemId: l.itemId, qtyPerDoor: Number(l.qtyPerDoor), wastePct: Number(l.wastePct), color: l.color ?? null, scalesWithArea: !!l.scalesWithArea })),
  processMinutes: minutes(d.processMinutes),
});
export const bomToBody = (b: Bom): {
  lines: { itemId: string; qtyPerDoor: number; wastePct: number; color: string | null; scalesWithArea: boolean }[]; processMinutes: Record<ProcessStage, number>;
} => ({
  lines: b.lines.map((l) => ({ itemId: l.itemId, qtyPerDoor: l.qtyPerDoor, wastePct: l.wastePct || 0, color: l.color || null, scalesWithArea: !!l.scalesWithArea })),
  processMinutes: { ...b.processMinutes },
});
