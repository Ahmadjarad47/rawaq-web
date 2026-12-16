import { CostProfile } from '../../domain/accounting/accounting';
import { Bom, BomLine, ProcessStage, bomIdFor } from '../../domain/bom/bom';
import { ProductMediaSet, PublicModel, PublicPhoto } from '../../domain/catalog/media';
import { Product } from '../../domain/catalog/product';

/* ---------- wire shapes (docs/modules/03-catalog.md) ---------- */

/** a photo on a product response (docs/modules/28-product-media.md section 5); relative URLs `/api/v1/public/media/{id}/{hash8}/{variant}` */
export interface PublicPhotoDto {
  id: string; color?: string | null; alt: { ar: string; en: string }; width: number; height: number;
  src: { '480': string; '960': string; '1600': string; jpg: string };
}
export interface PublicModelDto { src: string; size: number; tintMaterial?: string | null }
/** list rows send the summary (`cover`, `hasModel`, `photoCount`), a single product the detail (`photos` cover first, `model`) */
export interface ProductMediaDto {
  cover?: PublicPhotoDto | null; hasModel?: boolean; photoCount?: number;
  photos?: PublicPhotoDto[]; model?: PublicModelDto | null;
}

/** GET /public/products: the active catalogue, no version */
export interface PublicProductDto {
  id: string; slug: string; type: string; family: string; name: string; nameEn: string; width: number; height: number; price: number;
  colors: string[]; description: string | null;
  /** part 28; absent from an older API and from the prerender's seed fallback */
  media?: ProductMediaDto;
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

/* ---------- product media (part 28) ---------- */

const photoFromDto = (p: PublicPhotoDto): PublicPhoto => ({
  id: p.id, color: p.color ?? null, alt: { ar: p.alt.ar, en: p.alt.en }, width: p.width, height: p.height,
  src: { '480': p.src['480'], '960': p.src['960'], '1600': p.src['1600'], jpg: p.src.jpg },
});

/** one shape for both answers: a summary has no photo list and no model; a detail's cover is its first photo (the server lists the cover first) */
export const mediaSetFromDto = (d: ProductMediaDto): ProductMediaSet => {
  const photos = (d.photos ?? []).map(photoFromDto);
  const model: PublicModel | null = d.model ? { src: d.model.src, size: Number(d.model.size), tintMaterial: d.model.tintMaterial ?? null } : null;
  return {
    cover: d.cover !== undefined ? (d.cover ? photoFromDto(d.cover) : null) : (photos[0] ?? null),
    photos,
    model,
    hasModel: d.hasModel ?? model !== null,
    photoCount: d.photoCount ?? photos.length,
  };
};

/* ---------- products ---------- */

export const productFromDto = (d: PublicProductDto | ProductDto): Product => ({
  id: d.id, slug: d.slug, type: d.type, family: d.family, name: d.name, nameEn: d.nameEn, width: d.width, height: d.height,
  price: Number(d.price), colors: [...d.colors],
  // the public endpoint only returns active products and carries no flag
  active: 'active' in d ? d.active : true,
  description: d.description ?? undefined,
  media: d.media ? mediaSetFromDto(d.media) : undefined,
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
