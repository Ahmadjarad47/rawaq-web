import { Injectable, signal } from '@angular/core';

/** The access token lives in memory only (never localStorage); the refresh token is an HttpOnly cookie. */
@Injectable({ providedIn: 'root' })
export class TokenStore {
  private readonly _token = signal<string | null>(null);
  readonly token = this._token.asReadonly();
  set(t: string | null): void { this._token.set(t); }
  clear(): void { this._token.set(null); }
}
