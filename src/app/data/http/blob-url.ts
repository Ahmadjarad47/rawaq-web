import { HttpClient, HttpContext } from '@angular/common/http';
import { ApiError } from './api-client';

/**
 * A `blob:` URL of a GET answer (the Bearer token rides `HttpClient`, which a plain `<img src>` cannot do), fetched once per `key` and kept in `cache`
 * for the session: the caller keys it by something whose bytes never change. A failure is not cached (the next call fetches again) and rejects as an `ApiError`.
 */
export function cachedBlobUrl(http: HttpClient, cache: Map<string, Promise<string>>, key: string, url: string, context?: HttpContext): Promise<string> {
  let p = cache.get(key);
  if (!p) {
    p = new Promise<string>((resolve, reject) => {
      http.get(url, { responseType: 'blob', context }).subscribe({
        next: (b) => resolve(URL.createObjectURL(b)),
        error: (e: unknown) => { cache.delete(key); reject(ApiError.from(e)); },
      });
    });
    cache.set(key, p);
  }
  return p;
}
