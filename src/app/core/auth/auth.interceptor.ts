import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, from, switchMap, throwError } from 'rxjs';
import { API_BASE_URL } from '../../data/http/api-client';
import { HARD_NAVIGATE } from './hard-navigate';
import { TokenStore } from './token-store';

/** the API holds an account until it finishes this first (403 on every route): code -> the screen that does it */
const HELD: Record<string, string> = { 'Auth.PasswordChangeRequired': '/admin/change-password', 'Auth.MfaSetupRequired': '/admin/two-step' };
/** a token only ever goes to our own API: same-origin (/api/v1/...) or the configured API base URL; never to a foreign origin that merely contains /api/v1/ */
const sameOrigin = (url: string): boolean => {
  try { return new URL(url, location.origin).origin === location.origin; } catch { return false; }
};
const isApi = (url: string, base: string): boolean =>
  (sameOrigin(url) && url.includes('/api/v1/')) || (/^https?:\/\//.test(base) && url.startsWith(base.replace(/\/$/, '') + '/'));
/** no Bearer (and no refresh-on-401) for sign-in, refresh and the anonymous public API */
const isAnonymous = (url: string): boolean => /\/api\/v1\/(auth\/(login|refresh)(\?|$)|public\/)/.test(url);

/** Single-flight refresh: concurrent 401s share one POST /auth/refresh. */
@Injectable({ providedIn: 'root' })
export class TokenRefresher {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenStore);
  private readonly router = inject(Router);
  private readonly base = inject(API_BASE_URL);
  private readonly hardNavigate = inject(HARD_NAVIGATE);
  private inflight: Promise<string | null> | null = null;

  refresh(): Promise<string | null> {
    return (this.inflight ??= this.run().finally(() => (this.inflight = null)));
  }
  private async run(): Promise<string | null> {
    try {
      const r = await firstValueFrom(
        this.http.post<{ accessToken: string }>(`${this.base.replace(/\/$/, '')}/auth/refresh`, null, { withCredentials: true }),
      );
      this.tokens.set(r.accessToken);
      return r.accessToken;
    } catch (e) {
      // no network: the session may still be fine, keep the token and let the call fail as offline
      if (e instanceof HttpErrorResponse && e.status === 0) return null;
      this.tokens.clear();
      // a full reload, not a router change: the root stores still hold the previous user's data and the next person on this tab must not see it.
      // A technician goes back to the technician sign-in.
      const url = this.router.url ?? '';
      this.hardNavigate(url.startsWith('/tech') ? `/tech/login?returnUrl=${encodeURIComponent(url)}` : '/admin/login');
      return null;
    }
  }
}

const heldAt = (err: HttpErrorResponse): string | undefined => HELD[(err.error as { code?: string } | null)?.code ?? ''];

const withToken = (req: HttpRequest<unknown>, t: string | null): HttpRequest<unknown> =>
  t ? req.clone({ setHeaders: { Authorization: `Bearer ${t}` } }) : req;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  // server render: only anonymous public GETs run there, nothing to authenticate
  if (!isPlatformBrowser(inject(PLATFORM_ID)) || !isApi(req.url, inject(API_BASE_URL)) || isAnonymous(req.url)) return next(req);
  const tokens = inject(TokenStore);
  const refresher = inject(TokenRefresher);
  const router = inject(Router);
  return next(withToken(req, tokens.token())).pipe(
    catchError((err: unknown) => {
      const held = err instanceof HttpErrorResponse && err.status === 403 ? heldAt(err) : undefined;
      if (held) {
        if (!(router.url ?? '').startsWith(held)) void router.navigate([held]);
        return throwError(() => err);
      }
      if (!(err instanceof HttpErrorResponse) || err.status !== 401) return throwError(() => err);
      return from(refresher.refresh()).pipe(
        switchMap((t) => (t ? next(withToken(req, t)) : throwError(() => err))),
      );
    }),
  );
};
