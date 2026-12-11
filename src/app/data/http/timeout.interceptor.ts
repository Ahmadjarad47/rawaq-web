import { HttpContextToken, HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { TimeoutError, catchError, throwError, timeout } from 'rxjs';

/** every API call gives up after this long: a hung API (cold start, dead upstream behind nginx's 60 s proxy timeout) must not freeze a page */
export const DEFAULT_TIMEOUT_MS = 20_000;
/** the silent session restore blocks the admin guards: fail fast to the login screen instead */
export const REFRESH_TIMEOUT_MS = 10_000;
/** generated files (PDF / Excel / CSV) are built on demand and may legitimately take longer */
export const FILE_TIMEOUT_MS = 60_000;

/** per-request override: `{ context: new HttpContext().set(REQUEST_TIMEOUT, 60_000) }`; 0 disables the timeout */
export const REQUEST_TIMEOUT = new HttpContextToken<number | null>(() => null);

const isRefresh = (url: string): boolean => /\/auth\/refresh(\?|$)/.test(url);

/** the budget of one request: its own override, else the refresh or default budget */
export const timeoutFor = (req: HttpRequest<unknown>): number =>
  req.context.get(REQUEST_TIMEOUT) ?? (isRefresh(req.url) ? REFRESH_TIMEOUT_MS : DEFAULT_TIMEOUT_MS);

/**
 * Bounds each request on the wire (it sits after the auth interceptor, so a 401 → refresh → retry gets a fresh budget per call).
 * A timeout surfaces as a status-0 `HttpErrorResponse` (statusText `Timeout`, no body): `ApiError.from` turns it into
 * `Network.Unreachable`, so every error map shows its translated "server unreachable" message and login reports `network`.
 */
export const timeoutInterceptor: HttpInterceptorFn = (req, next) => {
  const ms = timeoutFor(req);
  if (!ms) return next(req);
  return next(req).pipe(
    // `each`, not `first`: HttpClient emits a `Sent` event at once, so the budget must also cover the gap until the response
    // (progress events, when a request asks for them, restart it: a transfer that is still moving is not hung)
    timeout({ each: ms }),
    catchError((e: unknown) =>
      throwError(() =>
        e instanceof TimeoutError
          ? new HttpErrorResponse({ url: req.urlWithParams, status: 0, statusText: 'Timeout' })
          : e,
      ),
    ),
  );
};
