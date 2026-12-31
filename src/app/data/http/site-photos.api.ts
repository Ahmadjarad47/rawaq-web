import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SitePhoto } from '../../domain/site/site-content';
import { shrinkImage } from '../../shared/util/image-shrink';
import { ApiClient, ApiError } from './api-client';
import { ProgressFn, postForm } from './files.api';
import { I18n } from '../../core/i18n/i18n.service';
import { mediaErrorText } from './product-media.errors';

/** a site photo as the dashboard edits it: of a fixed place (`slot`) or of a project's album (`projectId`) */
export interface SitePhotoItem extends SitePhoto {
  slot: string | null;
  projectId: string | null;
  sortOrder: number;
  originalName: string;
  size: number;
  createdAt: string;
}
export type SitePhotoTarget = { slot: string } | { projectId: string };

/** The writes of the public site's photos in the dashboard (the list is `MasterDataApi.sitePhotos`) (rawaq-api docs/modules/29-site-photos.md). Writes need `setup.edit`; the content of a photo never changes, so there is no If-Match. */
@Injectable({ providedIn: 'root' })
export class SitePhotosApi {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  /** a place holds one photo (the new one replaces it), an album takes it last; a large or HEIC photo is made a smaller JPEG first */
  async upload(target: SitePhotoTarget, file: File, onProgress?: ProgressFn): Promise<SitePhotoItem> {
    const ready = await shrinkImage(file);
    const form = new FormData();
    for (const [k, v] of Object.entries(target)) form.append(k, v);
    form.append('file', ready.blob, ready.name);
    return (await postForm<SitePhotoItem>(this.http, this.api.url('/site-photos'), form, onProgress)).body!;
  }

  remove(id: string): Promise<void> { return this.api.delete(`/site-photos/${id}`); }

  /** every photo of the album in the new order; the first one is the cover */
  reorder(projectId: string, ids: string[]): Promise<SitePhotoItem[]> { return this.api.put<SitePhotoItem[]>(`/site-projects/${projectId}/photos/order`, { ids }); }
}

export const SITE_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif';
export const ALBUM_LIMIT = 12;

/** the words of a failure: the file rules are those of the product photos, except the limit and the permission */
export const sitePhotoErrorText = (e: unknown, i18n: I18n): string => {
  const a = ApiError.from(e);
  if (a.code === 'Media.LimitReached') return i18n.t('setup.photos.limit', { n: ALBUM_LIMIT });
  if (a.status === 403) return i18n.t('setup.photos.readonly');
  return mediaErrorText(e, i18n);
};
