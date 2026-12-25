import { isPlatformBrowser } from '@angular/common';
import { Injectable, Injector, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DATA_MODE } from '../../data/data.config';
import { ApiError } from '../../data/http/api-client';
import { IdentityApi, SignIn } from '../../data/http/identity.api';
import { clearTechDb } from '../../data/tech/idb-kv';
import { newId } from '../../domain/shared/dates';
import { ALL_PERMS, DEMO_PASSWORD, MAX_FAILED_LOGINS, Me, PermKey, Session, User, effectivePermissions } from '../../domain/users/user';
import { I18n } from '../i18n/i18n.service';
import { HARD_NAVIGATE } from './hard-navigate';
import { MESSAGES } from './auth.i18n';
import { failedRules, identityErrorKey } from './identity-errors';
import { TokenStore } from './token-store';
import { AuditStore, RolesStore, SessionsStore, UsersStore } from './users.stores';

export { HARD_NAVIGATE } from './hard-navigate';

const KEY_USER = 'rawaq:v1:auth-user';
const KEY_SESSION = 'rawaq:v1:auth-session';
const DEFAULT_USER = 'u-owner';
/** build-time constant: the demo/share builds compile the mock branches only */
const HTTP = DATA_MODE === 'http';
const store = {
  get: (k: string): string | null => { try { return typeof window === 'undefined' ? null : localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string): void => { try { if (typeof window !== 'undefined') localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

/** `code`: the password was right, the account asks for the code of the authenticator app; `badCode`: that code was wrong */
export type LoginFailure = 'invalid' | 'locked' | 'suspended' | 'code' | 'badCode' | 'rate' | 'network' | 'error';
export type LoginResult = { ok: true; user: User } | { ok: false; reason: LoginFailure };
export type ChangePasswordResult = { ok: true } | { ok: false; key: string; rules: string[] };

/**
 * Auth. http mode: real login / refresh / logout / me against the .NET API (access token in memory, refresh token = HttpOnly cookie,
 * session restored with a silent POST /auth/refresh, permissions from the server). Mock mode (demo/share builds): signal store over the
 * users repository with the u-owner auto-login, exactly as before.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  private readonly auditStore = inject(AuditStore);
  private readonly sessionsStore = inject(SessionsStore);
  private readonly i18n = inject(I18n);
  private readonly tokens = inject(TokenStore);
  private readonly injector = inject(Injector);
  private readonly platformId = inject(PLATFORM_ID);
  private ready?: Promise<void>;
  /** the HTTP stack only exists in http builds: resolved lazily so the demo build never constructs it */
  private api(): IdentityApi { return this.injector.get(IdentityApi); }

  /** http: the server identity (profile + role + permissions); only visible while an access token is held */
  private readonly meSig = signal<Me | null>(null);
  readonly me = computed(() => (this.tokens.token() ? this.meSig() : null));

  /** mock: null = logged out. Defaults to the Owner so the dashboard opens without a login (demo). http: always starts logged out. */
  private readonly userId = signal<string | null>(HTTP ? null : store.get(KEY_USER) === null ? DEFAULT_USER : store.get(KEY_USER) || null);
  private readonly sessionId = signal<string | null>(store.get(KEY_SESSION) || null);
  readonly currentSessionId = computed(() => (HTTP ? this.me()?.sessionId ?? null : this.sessionId()));

  readonly currentUser = computed<User | undefined>(() => (HTTP ? this.me()?.user : this.usersStore.byId(this.userId() ?? undefined)));
  readonly currentRole = computed(() => (HTTP ? this.me()?.role : this.rolesStore.byId(this.currentUser()?.roleId)));
  readonly isLoggedIn = computed(() => !!this.currentUser());
  /** http: the server's effective permissions. mock: system roles (Owner) always hold every permission, including modules added after they were stored */
  readonly permissions = computed(() => {
    if (HTTP) return new Set<PermKey>(this.me()?.permissions ?? []);
    const r = this.currentRole();
    return effectivePermissions(this.currentUser(), r?.system ? { permissions: ALL_PERMS } : r);
  });
  /** http: the account must pick a new password before anything else (admin reset, invite, forced) */
  readonly mustChangePassword = computed(() => HTTP && !!this.me()?.user.mustChangePassword);
  /** http: two-step sign-in is mandatory for this account and no app is linked yet: everything else answers 403 */
  readonly mustSetupMfa = computed(() => HTTP && !!this.me()?.mfaMandatory && !this.me()?.user.mfaEnabled);

  constructor() { this.i18n.add(MESSAGES); }

  /** http: restores the session once (silent refresh). mock: loads users/roles/audit/sessions. Guards await it */
  init(): Promise<void> {
    if (HTTP) return (this.ready ??= this.restore());
    return (this.ready ??= Promise.all([this.usersStore.load(), this.rolesStore.load(), this.auditStore.load(), this.sessionsStore.load()]).then(() => undefined));
  }

  can(key: PermKey): boolean { return this.permissions().has(key); }

  async login(email: string, password: string, code?: string): Promise<LoginResult> {
    if (HTTP) return this.loginHttp(email, password, code);
    await this.init();
    const e = email.trim().toLowerCase();
    const u = this.usersStore.items().find((x) => x.email.toLowerCase() === e);
    if (!u) { await this.record('login.failed', e, this.i18n.t('auth.d.unknown'), 'anonymous'); return { ok: false, reason: 'invalid' }; }
    if (u.status === 'suspended') { await this.record('login.failed', u.name, this.i18n.t('auth.d.suspended'), u.id); return { ok: false, reason: 'suspended' }; }
    if (u.status === 'locked') { await this.record('login.failed', u.name, this.i18n.t('auth.d.locked'), u.id); return { ok: false, reason: 'locked' }; }
    if (password !== (u.password ?? DEMO_PASSWORD)) {
      const failed = u.failedLogins + 1;
      const lock = failed >= MAX_FAILED_LOGINS;
      await this.usersStore.save({ ...u, failedLogins: failed, status: lock ? 'locked' : u.status });
      await this.record('login.failed', u.name, this.i18n.t(lock ? 'auth.d.lockedNow' : 'auth.d.failed', { n: failed, max: MAX_FAILED_LOGINS }), u.id);
      return { ok: false, reason: lock ? 'locked' : 'invalid' };
    }
    const next: User = { ...u, failedLogins: 0, status: u.status === 'invited' ? 'active' : u.status, lastLoginAt: new Date().toISOString() };
    await this.usersStore.save(next);
    await this.startSession(next);
    this.setUser(next.id);
    await this.record('login', next.name, this.i18n.t('auth.d.ok'), next.id);
    return { ok: true, user: next };
  }

  private readonly hardNavigate = inject(HARD_NAVIGATE);

  /**
   * Signs out. http: the server session ends first (POST /auth/logout, sent even when no access token is held: the refresh cookie is the session).
   * If the server cannot be reached the user stays signed in and this returns false, so the caller can say so. Otherwise the token, the identity,
   * the cached directory and this device's technician data are dropped and the page reloads at `to`.
   */
  async logout(to = '/admin/login'): Promise<boolean> {
    if (HTTP) return this.logoutHttp(to);
    const u = this.currentUser();
    if (u) await this.record('logout', u.name, this.i18n.t('auth.d.logout'), u.id);
    const sid = this.sessionId();
    if (sid) await this.sessionsStore.remove(sid);
    this.sessionId.set(null); store.set(KEY_SESSION, '');
    this.setUser(null);
    return true;
  }

  /** demo impersonation: act as another (active) user without a password */
  async switchUser(id: string): Promise<void> {
    if (HTTP) return; // no impersonation against the real API
    const target = this.usersStore.byId(id);
    if (!target || target.status !== 'active') return;
    const from = this.currentUser();
    await this.record('user.switch', target.name, this.i18n.t('auth.d.switch', { from: from?.name ?? '-' }), from?.id);
    this.setUser(id);
  }

  /** write an audit entry (actor defaults to the current user) */
  async record(action: string, target: string, details = '', actorId?: string): Promise<void> {
    if (HTTP) return; // the server writes the audit trail
    await this.auditStore.save({ id: newId('a'), at: new Date().toISOString(), actorId: actorId ?? this.currentUser()?.id ?? 'anonymous', action, target, details });
  }

  // ---- http ----
  private adopt(s: SignIn): void {
    this.tokens.set(s.accessToken); // token first: `me` is only visible while a token exists
    this.meSig.set(s.me);
  }
  private async restore(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) return; // admin is client rendered; the cookie never reaches a server render
    try { this.adopt(await this.api().refresh()); } catch { this.tokens.clear(); this.meSig.set(null); }
  }
  private async loginHttp(email: string, password: string, code?: string): Promise<LoginResult> {
    try {
      const s = await this.api().login(email.trim(), password, code);
      this.adopt(s);
      return { ok: true, user: s.me.user };
    } catch (e) {
      const a = ApiError.from(e);
      const reason: LoginFailure =
        a.code === 'Auth.InvalidCredentials' ? 'invalid' : a.code === 'Auth.AccountLocked' ? 'locked' : a.code === 'Auth.AccountSuspended' ? 'suspended'
          : a.code === 'Auth.MfaRequired' ? 'code' : a.code === 'Auth.MfaInvalid' ? 'badCode'
          : a.status === 429 || a.code === 'RateLimit.Exceeded' ? 'rate' : a.status === 0 ? 'network' : 'error';
      return { ok: false, reason };
    }
  }
  /** a sign-out is in progress: the server's own session-revoked event for it must not show "your session was ended" */
  private leaving = false;
  private async logoutHttp(to: string): Promise<boolean> {
    this.leaving = true;
    try {
      await this.api().logout();
    } catch (e) {
      // 401: no live session is left behind the cookie, so signing out locally is enough. Anything else (no network, 5xx, 429): the session
      // may still be live, and the next person on this device would be restored into it, so stay signed in.
      if (ApiError.from(e).status !== 401) { this.leaving = false; return false; }
    }
    this.tokens.clear();
    this.meSig.set(null);
    // the next person to sign in must not see this one's cached directory, jobs or queued writes
    this.usersStore.setLocal([]); this.rolesStore.setLocal([]); this.sessionsStore.setLocal([]);
    await clearTechDb();
    this.hardNavigate(to);
    return true;
  }
  /** http: the server already ended this session (revoked): drop the token and the cached directory without a network call */
  expireSession(): void {
    if (!HTTP || this.leaving) return;
    this.tokens.clear();
    this.meSig.set(null);
    this.usersStore.setLocal([]); this.rolesStore.setLocal([]); this.sessionsStore.setLocal([]);
    this.hardNavigate('/admin/login?reason=revoked');
  }
  /** re-reads GET /auth/me (after a password change, or when permissions may have moved) */
  async reloadMe(): Promise<void> {
    if (!HTTP || !this.tokens.token()) return;
    this.meSig.set(await this.api().me());
  }
  /** http: POST /auth/change-password; clears mustChangePassword on success */
  async changePassword(currentPassword: string, newPassword: string): Promise<ChangePasswordResult> {
    try {
      await this.api().changePassword(currentPassword, newPassword);
      await this.reloadMe();
      return { ok: true };
    } catch (e) {
      return { ok: false, key: identityErrorKey(e), rules: failedRules(e) };
    }
  }

  private setUser(id: string | null): void { this.userId.set(id); store.set(KEY_USER, id ?? ''); }

  private async startSession(u: User): Promise<void> {
    const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const device = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : 'Desktop';
    const now = new Date().toISOString();
    const s: Session = { id: newId('s'), userId: u.id, device, browser, ip: '127.0.0.1', location: 'Kuwait', startedAt: now, lastSeenAt: now };
    await this.sessionsStore.save(s);
    this.sessionId.set(s.id); store.set(KEY_SESSION, s.id);
  }
}
