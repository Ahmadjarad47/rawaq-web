/**
 * Door photos per colour and the optional 3D model of a product (docs/modules/28-product-media.md). Pure types and rules, no Angular.
 * The public site reads `PublicPhoto` / `PublicModel` from the product responses (relative URLs with a content hash, cached for a year);
 * the dashboard edits `MediaItem`s and reads their bytes through `GET /products/{id}/media/{mediaId}/{variant}` with its token.
 */

export type MediaKind = 'photo' | 'model';
/** the stored files of one media row: three WebP sizes and a JPEG for a photo, the GLB as uploaded for a model */
export type MediaVariant = '480.webp' | '960.webp' | '1600.webp' | '1600.jpg' | 'model.glb';

/** a photo as the product responses carry it; `color` null = shown with every colour */
export interface PublicPhoto {
  id: string;
  color: string | null;
  /** the server falls back to the product name when the photo has no alt text */
  alt: { ar: string; en: string };
  width: number;
  height: number;
  src: { '480': string; '960': string; '1600': string; jpg: string };
}

/** the uploaded GLB; `tintMaterial` = the material the viewer recolours with the chosen colour (null: shown in its own colours) */
export interface PublicModel { src: string; size: number; tintMaterial: string | null }

/**
 * The media of a product, one shape for both server answers:
 * - a list row sends a summary (`cover`, `hasModel`, `photoCount`): `photos` is empty and `model` null;
 * - a single product sends the detail (`photos` cover first, `model`): `cover` is the first photo.
 */
export interface ProductMediaSet {
  cover: PublicPhoto | null;
  photos: PublicPhoto[];
  model: PublicModel | null;
  hasModel: boolean;
  photoCount: number;
}

/** one photo or the model of a product as the dashboard edits it; `version` is the ETag for If-Match */
export interface MediaItem {
  id: string;
  /** not in the server answer: the API client sets it from the URL, so `patch(item)` / `remove(item)` need nothing else */
  productId: string;
  kind: MediaKind;
  color: string | null;
  isCover: boolean;
  sortOrder: number;
  altAr: string | null;
  altEn: string | null;
  tintMaterial: string | null;
  originalName: string;
  size: number;
  width: number | null;
  height: number | null;
  triangles: number | null;
  textureCount: number | null;
  /** false when the photo's colour was taken off the product since: hidden from the public site, kept here with a warning */
  colorOnProduct: boolean;
  createdAt: string;
  uploadedByName: string | null;
  version: string;
}

/**
 * The photos to show for a chosen colour: that colour's own photos first, then the colourless ones, each group in the server order.
 * Photos of other colours never show; when the colour has no photo of its own, only the colourless ones are left.
 */
export const photosForColor = (set: ProductMediaSet | undefined, color: string): PublicPhoto[] => {
  const photos = set?.photos ?? [];
  return [...photos.filter((p) => p.color === color), ...photos.filter((p) => p.color === null)];
};

/** true when at least one photo carries that colour (colourless photos do not count) */
export const hasOwnPhotos = (set: ProductMediaSet | undefined, color: string): boolean => !!set?.photos.some((p) => p.color === color);
