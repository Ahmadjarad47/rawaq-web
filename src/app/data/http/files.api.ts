import { HttpClient, HttpContext, HttpEvent, HttpEventType, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Subject } from 'rxjs';
import { Attachment, AttachmentKind, AttachmentOwner, PublicFileLimits, SignerRole } from '../../domain/files/files';
import { API_BASE_URL, ApiClient, ApiError, parseEtag } from './api-client';
import { FILE_TIMEOUT_MS, REQUEST_TIMEOUT } from './timeout.interceptor';

type WithVersion<T> = Omit<T, 'version'> & { version: number | string };
const withVersion = (a: WithVersion<Attachment>, etag?: string | null): Attachment => ({ ...a, version: etag ?? String(a.version) });

/** an upload that may run long (a big photo on a slow line): the timeout restarts with every progress event, this is only the floor */
export const uploadContext = (): HttpContext => new HttpContext().set(REQUEST_TIMEOUT, FILE_TIMEOUT_MS);

/** the progress of one upload, 0..100 */
export type ProgressFn = (pct: number) => void;

/** posts a multipart form with progress (shared by the office and the public uploads, and the product media) and resolves with the JSON body */
export function postForm<T>(http: HttpClient, url: string, form: FormData, onProgress?: ProgressFn): Promise<HttpResponse<T>> {
  return new Promise<HttpResponse<T>>((resolve, reject) => {
    http.post<T>(url, form, { observe: 'events', reportProgress: true, context: uploadContext() }).subscribe({
      next: (e: HttpEvent<T>) => {
        if (e.type === HttpEventType.UploadProgress && e.total) onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
        if (e.type === HttpEventType.Response) { onProgress?.(100); resolve(e); }
      },
      error: (err: unknown) => reject(ApiError.from(err)),
    });
  });
}

/**
 * Attachments of the office (docs/modules/15-files.md): the permission is the OWNER's (orders.view for an order's photos, delivery.edit to sign a job…), so a 403 is normal for a screen
 * that shows a record the user may read but not edit. The bytes come through `HttpClient` (the Bearer token) and are shown as `blob:` URLs, cached for the session (an attachment never changes).
 */
@Injectable({ providedIn: 'root' })
export class FilesApi {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);
  private readonly blobs = new Map<string, Promise<string>>();
  /** owners whose attachments changed (the `files` live topic carries the owner id); open galleries reload */
  readonly changed$ = new Subject<string[]>();

  private url(path: string): string { return this.base.replace(/\/$/, '') + path; }

  async list(owner: AttachmentOwner, kind?: AttachmentKind): Promise<Attachment[]> {
    const r = await this.api.get<{ items: WithVersion<Attachment>[] }>('/files', { ownerType: owner.type, ownerId: owner.id, kind });
    return r.items.map((a) => withVersion(a));
  }

  /** R1 to R9: a photo or a document; the server reads the type from the bytes and re-encodes images without EXIF */
  async upload(owner: AttachmentOwner, kind: 'photo' | 'document', file: Blob, name: string, onProgress?: ProgressFn, caption?: string): Promise<Attachment> {
    const form = new FormData();
    form.append('ownerType', owner.type);
    form.append('ownerId', owner.id);
    form.append('kind', kind);
    if (caption?.trim()) form.append('caption', caption.trim());
    form.append('file', file, name);
    const r = await postForm<WithVersion<Attachment>>(this.http, this.url('/files'), form, onProgress);
    return withVersion(r.body!, parseEtag(r.headers.get('ETag')));
  }

  /** R12: a PNG from the pad (a data URL), with the signer; the time is the server's */
  async sign(owner: AttachmentOwner, signerName: string, signerRole: SignerRole, pngDataUrl: string): Promise<Attachment> {
    const r = await this.api.request<WithVersion<Attachment>>('POST', '/files/signatures', {
      body: { ownerType: owner.type, ownerId: owner.id, signerName: signerName.trim(), signerRole, image: pngDataUrl },
    });
    return withVersion(r.body, r.etag);
  }

  remove(a: Pick<Attachment, 'id' | 'version'>): Promise<void> { return this.api.delete(`/files/${a.id}`, { ifMatch: a.version }); }

  /** a `blob:` URL of the content or the thumbnail, fetched once per session */
  objectUrl(id: string, variant: 'content' | 'thumbnail' = 'thumbnail'): Promise<string> {
    const key = `${id}:${variant}`;
    let p = this.blobs.get(key);
    if (!p) {
      p = new Promise<string>((resolve, reject) => {
        this.http.get(this.url(`/files/${id}/${variant}`), { responseType: 'blob', context: uploadContext() }).subscribe({
          next: (b) => resolve(URL.createObjectURL(b)),
          error: (e: unknown) => { this.blobs.delete(key); reject(ApiError.from(e)); },
        });
      });
      this.blobs.set(key, p);
    }
    return p;
  }

  /** saves the original under its name (a plain link cannot carry the Bearer token) */
  async download(a: Pick<Attachment, 'id' | 'originalName'>): Promise<void> {
    const href = await this.objectUrl(a.id, 'content');
    const link = document.createElement('a');
    link.href = href;
    link.download = a.originalName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }
}

/** a customer's photos from the public door page and review page: anonymous, rate limited; the answer has no ids (R18) */
@Injectable({ providedIn: 'root' })
export class PublicFilesApi {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);
  private readonly base = inject(API_BASE_URL);

  limits(): Promise<PublicFileLimits> { return this.api.get<PublicFileLimits>('/public/files/limits'); }

  /** R15: on the live service request of the door (send the request first) */
  doorPhoto(token: string, file: Blob, name: string, onProgress?: ProgressFn): Promise<{ count: number; limit: number }> {
    return this.send(`/public/doors/${encodeURIComponent(token)}/photos`, file, name, onProgress);
  }

  /** R16: on the review, within a day of its submit */
  reviewPhoto(token: string, file: Blob, name: string, onProgress?: ProgressFn): Promise<{ count: number; limit: number }> {
    return this.send(`/public/reviews/${encodeURIComponent(token)}/photos`, file, name, onProgress);
  }

  private async send(path: string, file: Blob, name: string, onProgress?: ProgressFn): Promise<{ count: number; limit: number }> {
    const form = new FormData();
    form.append('file', file, name);
    form.append('website', '');
    const r = await postForm<{ count: number; limit: number }>(this.http, this.base.replace(/\/$/, '') + path, form, onProgress);
    return r.body ?? { count: 0, limit: 0 };
  }
}

