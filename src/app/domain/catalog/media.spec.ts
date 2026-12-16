import { describe, expect, it } from 'vitest';
import { ProductMediaSet, PublicPhoto, hasOwnPhotos, photosForColor } from './media';

const photo = (id: string, color: string | null): PublicPhoto => ({
  id, color, alt: { ar: 'باب', en: 'Door' }, width: 1200, height: 1600,
  src: { '480': `/m/${id}/480.webp`, '960': `/m/${id}/960.webp`, '1600': `/m/${id}/1600.webp`, jpg: `/m/${id}/1600.jpg` },
});
const set = (photos: PublicPhoto[]): ProductMediaSet => ({ cover: photos[0] ?? null, photos, model: null, hasModel: false, photoCount: photos.length });

describe('photosForColor', () => {
  it('puts the photos of the colour first, then the colourless ones, each in the server order; other colours are left out', () => {
    const s = set([photo('plain1', null), photo('walnut1', 'walnut'), photo('oak1', 'oak'), photo('walnut2', 'walnut'), photo('plain2', null)]);
    expect(photosForColor(s, 'walnut').map((p) => p.id)).toEqual(['walnut1', 'walnut2', 'plain1', 'plain2']);
  });

  it('gives only the colourless photos when the colour has none of its own', () => {
    const s = set([photo('walnut1', 'walnut'), photo('plain1', null), photo('plain2', null)]);
    expect(photosForColor(s, 'oak').map((p) => p.id)).toEqual(['plain1', 'plain2']);
    expect(photosForColor(set([photo('plain1', null)]), 'white').map((p) => p.id)).toEqual(['plain1']);
  });

  it('gives nothing without media, without photos, or when every photo is of another colour', () => {
    expect(photosForColor(undefined, 'walnut')).toEqual([]);
    expect(photosForColor(set([]), 'walnut')).toEqual([]);
    expect(photosForColor(set([photo('oak1', 'oak')]), 'walnut')).toEqual([]);
  });
});

describe('hasOwnPhotos', () => {
  it('is true only when a photo carries that colour (colourless photos do not count)', () => {
    const s = set([photo('walnut1', 'walnut'), photo('plain1', null)]);
    expect(hasOwnPhotos(s, 'walnut')).toBe(true);
    expect(hasOwnPhotos(s, 'oak')).toBe(false);
    expect(hasOwnPhotos(set([photo('plain1', null)]), 'white')).toBe(false);
    expect(hasOwnPhotos(undefined, 'walnut')).toBe(false);
  });
});
