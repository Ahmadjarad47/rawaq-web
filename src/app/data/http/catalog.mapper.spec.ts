import { describe, expect, it } from 'vitest';
import { Bom } from '../../domain/bom/bom';
import {
  BomDto, ProductDto, PublicPhotoDto, PublicProductDto,
  bomFromDto, bomToBody, costFromDto, costToBody, productFromDto, productIdOfBom, productIdOfCost, productToBody,
} from './catalog.mapper';

const pub: PublicProductDto = {
  id: 'p-uuid', slug: 'wpc-luxury-door', type: 'WPVC', family: 'luxury', name: 'باب فاخر', nameEn: 'Luxury', width: 90, height: 210, price: 120.5,
  colors: ['walnut', 'oak'], description: null,
};

describe('catalog.mapper products', () => {
  it('maps a public product: slug kept, active implied, null description dropped', () => {
    expect(productFromDto(pub)).toEqual({
      id: 'p-uuid', slug: 'wpc-luxury-door', type: 'WPVC', family: 'luxury', name: 'باب فاخر', nameEn: 'Luxury', width: 90, height: 210, price: 120.5,
      colors: ['walnut', 'oak'], active: true, description: undefined,
    });
  });
  it('maps an admin product with its active flag and description', () => {
    const d: ProductDto = { ...pub, active: false, description: 'وصف', version: 4, hasBom: true, hasCostProfile: false };
    expect(productFromDto(d)).toMatchObject({ active: false, description: 'وصف' });
  });
  it('builds the body without id/slug/version and with a null empty description', () => {
    const p = productFromDto(pub);
    expect(productToBody(p)).toEqual({
      type: 'WPVC', family: 'luxury', name: 'باب فاخر', nameEn: 'Luxury', width: 90, height: 210, price: 120.5, colors: ['walnut', 'oak'], active: true, description: null,
    });
  });
});

describe('catalog.mapper product media (part 28)', () => {
  const photo = (id: string, color: string | null = null): PublicPhotoDto => ({
    id, color, alt: { ar: 'باب فاخر', en: 'Luxury' }, width: 1200, height: 1600,
    src: {
      '480': `/api/v1/public/media/${id}/0a1b2c3d/480.webp`, '960': `/api/v1/public/media/${id}/0a1b2c3d/960.webp`,
      '1600': `/api/v1/public/media/${id}/0a1b2c3d/1600.webp`, jpg: `/api/v1/public/media/${id}/0a1b2c3d/1600.jpg`,
    },
  });

  it('leaves media undefined when the DTO has none (an older API, the prerender fallback)', () => {
    expect(productFromDto(pub).media).toBeUndefined();
  });

  it('maps a list summary: the cover, the model flag and the photo count; no photo list and no model', () => {
    const d: ProductDto = { ...pub, active: true, version: 1, media: { cover: photo('c1', 'walnut'), hasModel: true, photoCount: 3 } };
    const m = productFromDto(d).media!;
    expect(m.cover).toEqual(photo('c1', 'walnut'));
    expect(m).toMatchObject({ photos: [], model: null, hasModel: true, photoCount: 3 });
  });

  it('maps a summary without a cover to a null cover', () => {
    expect(productFromDto({ ...pub, media: { cover: null, hasModel: false, photoCount: 0 } }).media).toEqual({ cover: null, photos: [], model: null, hasModel: false, photoCount: 0 });
  });

  it('maps a detail: the photos in the server order (cover first), a colour left out of the JSON as null, and the model', () => {
    const noColor = { ...photo('p2') } as Partial<PublicPhotoDto>;
    delete noColor.color;
    const d: PublicProductDto = { ...pub, media: { photos: [photo('p1', 'walnut'), noColor as PublicPhotoDto], model: { src: '/api/v1/public/media/m1/0a1b2c3d/model.glb', size: 2048 } } };
    const m = productFromDto(d).media!;
    expect(m.photos.map((p) => [p.id, p.color])).toEqual([['p1', 'walnut'], ['p2', null]]);
    expect(m.cover?.id).toBe('p1');
    expect(m.model).toEqual({ src: '/api/v1/public/media/m1/0a1b2c3d/model.glb', size: 2048, tintMaterial: null });
    expect(m).toMatchObject({ hasModel: true, photoCount: 2 });
  });

  it('never sends media back on a product save', () => {
    const p = productFromDto({ ...pub, media: { cover: photo('c1'), hasModel: false, photoCount: 1 } });
    expect(productToBody(p)).not.toHaveProperty('media');
  });
});

describe('catalog.mapper cost profiles and BOMs', () => {
  it('derives the cp-<productId> id and round-trips the id', () => {
    const c = costFromDto({ productId: 'p1', materialCost: 10, laborCost: 4, overheadPct: 8, version: 2 });
    expect(c).toEqual({ id: 'cp-p1', productId: 'p1', materialCost: 10, laborCost: 4, overheadPct: 8 });
    expect(productIdOfCost(c.id)).toBe('p1');
    expect(costToBody(c)).toEqual({ materialCost: 10, laborCost: 4, overheadPct: 8 });
  });

  const dto: BomDto = {
    productId: 'p1', version: 3,
    lines: [{ lineNo: 1, itemId: 'i1', itemName: 'بروفايل', unit: 'م', qtyPerDoor: 9.4, wastePct: 5 }, { lineNo: 2, itemId: 'i2', qtyPerDoor: '2.5', wastePct: '0', color: 'oak', scalesWithArea: true }],
    processMinutes: { cutting: 10, assembly: 20, finishing: 5, packing: 3 },
  };
  it('maps a BOM to bom-<productId> with lines and minutes', () => {
    const b = bomFromDto(dto);
    expect(b).toEqual({ id: 'bom-p1', productId: 'p1', lines: [
      { itemId: 'i1', qtyPerDoor: 9.4, wastePct: 5, color: null, scalesWithArea: false },
      { itemId: 'i2', qtyPerDoor: 2.5, wastePct: 0, color: 'oak', scalesWithArea: true },
    ], processMinutes: dto.processMinutes });
    expect(productIdOfBom(b.id)).toBe('p1');
  });
  it('maps a header-only summary to an empty BOM', () => {
    expect(bomFromDto({ productId: 'p2', lineCount: 0, version: 1, processMinutes: { cutting: 1, assembly: 2, finishing: 3, packing: 4 } }).lines).toEqual([]);
  });
  it('builds the PUT body: lines without ids, waste defaulting to 0', () => {
    const b: Bom = { id: 'bom-p1', productId: 'p1', lines: [{ itemId: 'i1', qtyPerDoor: 2, wastePct: NaN }], processMinutes: dto.processMinutes };
    expect(bomToBody(b)).toEqual({ lines: [{ itemId: 'i1', qtyPerDoor: 2, wastePct: 0, color: null, scalesWithArea: false }], processMinutes: dto.processMinutes });
  });
  it('sends colour and scalesWithArea on the PUT body (empty colour = every colour = null)', () => {
    const b: Bom = { id: 'bom-p1', productId: 'p1', processMinutes: dto.processMinutes, lines: [
      { itemId: 'i1', qtyPerDoor: 1, wastePct: 2, color: 'walnut', scalesWithArea: true }, { itemId: 'i2', qtyPerDoor: 1, wastePct: 2, color: '' },
    ] };
    expect(bomToBody(b).lines).toEqual([
      { itemId: 'i1', qtyPerDoor: 1, wastePct: 2, color: 'walnut', scalesWithArea: true },
      { itemId: 'i2', qtyPerDoor: 1, wastePct: 2, color: null, scalesWithArea: false },
    ]);
  });
});
