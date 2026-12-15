import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { MediaItem, MediaKind, MediaVariant } from '../../domain/catalog/media';
import { ApiClient, ApiError, parseEtag } from './api-client';
import { ProgressFn, postForm, uploadContext } from './files.api';

/** a MediaResponse as the API sends it: no product id, the version a number */
type MediaResponseDto = Omit<MediaItem, 'productId' | 'version'> & { version: number | string };
const toItem = (productId: string, d: MediaResponseDto, etag?: string | null): MediaItem => ({ ...d, productId, version: etag ?? String(d.version) });

/** the optional fields of an upload; empty ones are not sent. `color` and `isCover` are for a photo, `tintMaterial` for a model (the server says `Media.Invalid` otherwise) */
export interface MediaUpload {
  kind: MediaKind;
  color?: string | null;
  altAr?: string | null;
  altEn?: string | null;
  tintMaterial?: string | null;
  isCover?: boolean;
}

/** a partial edit: a field left out stays as it is, `null` clears it */
export interface MediaChanges {
  color?: string | null;
  altAr?: string | null;
  altEn?: string | null;
  isCover?: boolean;
  tintMaterial?: string | null;
}
const CHANGE_FIELDS = ['color', 'altAr', 'altEn', 'isCover', 'tintMaterial'] as const satisfies readonly (keyof MediaChanges)[];

type MediaRef = Pick<MediaItem, 'id' | 'productId' | 'version'>;

/**
 * Photos and the 3D model of a product in the dashboard (docs/modules/28-product-media.md section 5). Writes need `catalog.edit`; a media change never changes
 * the product's version. The bytes come through `HttpClient` (the Bearer token, the product may be inactive) and are shown as `blob:` URLs cached for the session:
 * the files of a media id never change (a new upload is a new id).
 */
@Injectable({ providedIn: 'root' })
export class ProductMediaApi {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);
  private readonly blobs = new Map<string, Promise<string>>();

  private path(productId: string, rest = ''): string { return `/products/${productId}/media${rest}`; }

  /** the live media of the product, cover first then the order */
  async list(productId: string): Promise<MediaItem[]> {
    const r = await this.api.get<{ items: MediaResponseDto[] }>(this.path(productId));
    return r.items.map((d) => toItem(productId, d));
  }

  /** R1 to R10: the server reads the type from the bytes, re-encodes a photo (four variants, no EXIF) and checks a GLB; a new model replaces the old one */
  async upload(productId: string, file: Blob, name: string, opts: MediaUpload, onProgress?: ProgressFn): Promise<MediaItem> {
    const form = new FormData();
    form.append('kind', opts.kind);
    // alt texts are trimmed; a colour code and a GLB material name go as they are (a material name may carry spaces)
    const fields = { color: opts.color, altAr: opts.altAr?.trim(), altEn: opts.altEn?.trim(), tintMaterial: opts.tintMaterial };
    for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v);
    if (opts.isCover !== undefined) form.append('isCover', String(opts.isCover));
    form.append('file', file, name);
    const r = await postForm<MediaResponseDto>(this.http, this.api.url(this.path(productId)), form, onProgress);
    return toItem(productId, r.body!, parseEtag(r.headers.get('ETag')));
  }

  /** colour, alt texts, cover or tint material, with If-Match; only the fields given are sent */
  async patch(item: MediaRef, changes: MediaChanges): Promise<MediaItem> {
    const body = Object.fromEntries(CHANGE_FIELDS.filter((k) => changes[k] !== undefined).map((k) => [k, changes[k]]));
    const r = await this.api.request<MediaResponseDto>('PATCH', this.path(item.productId, `/${item.id}`), { body, ifMatch: item.version });
    return toItem(item.productId, r.body, r.etag);
  }

  /** R8: every live id of the product in the new order, no If-Match (the full set is the check); answers the list in its new order */
  async reorder(productId: string, ids: string[]): Promise<MediaItem[]> {
    const r = await this.api.put<{ items: MediaResponseDto[] }>(this.path(productId, '/order'), { ids });
    return r.items.map((d) => toItem(productId, d));
  }

  /** soft delete with If-Match; deleting the cover makes the first photo in the order the cover (R7) */
  remove(item: MediaRef): Promise<void> { return this.api.delete(this.path(item.productId, `/${item.id}`), { ifMatch: item.version }); }

  /** a `blob:` URL of one stored file (R13), fetched once per session; a failure is not cached */
  objectUrl(productId: string, mediaId: string, variant: MediaVariant): Promise<string> {
    const key = `${mediaId}:${variant}`;
    let p = this.blobs.get(key);
    if (!p) {
      p = new Promise<string>((resolve, reject) => {
        this.http.get(this.api.url(this.path(productId, `/${mediaId}/${variant}`)), { responseType: 'blob', context: uploadContext() }).subscribe({
          next: (b) => resolve(URL.createObjectURL(b)),
          error: (e: unknown) => { this.blobs.delete(key); reject(ApiError.from(e)); },
        });
      });
      this.blobs.set(key, p);
    }
    return p;
  }
}
