import { Injectable, computed, inject, signal } from '@angular/core';
import { newId } from '../../domain/shared/dates';
import { ALL_PERMS, DEMO_PASSWORD, MAX_FAILED_LOGINS, PermKey, Session, User, effectivePermissions } from '../../domain/users/user';
import { I18n } from '../i18n/i18n.service';
import { MESSAGES } from './auth.i18n';
import { AuditStore, RolesStore, SessionsStore, UsersStore } from './users.stores';

const KEY_USER = 'rawaq:v1:auth-user';
const KEY_SESSION = 'rawaq:v1:auth-session';
const DEFAULT_USER = 'u-owner';
const store = {
  get: (k: string): string | null => { try { return typeof window === 'undefined' ? null : localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string): void => { try { if (typeof window !== 'undefined') localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

export type LoginResult = { ok: true; user: User } | { ok: false; reason: 'invalid' | 'locked' | 'suspended' };

/** Mock auth: signal store over the users repository. Replace internals with the .NET API later. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  private readonly auditStore = inject(AuditStore);
  private readonly sessionsStore = inject(SessionsStore);
  private readonly i18n = inject(I18n);
  private ready?: Promise<void>;

  /** null = logged out. Defaults to the Owner so the dashboard opens without a login (demo). */
  private readonly userId = signal<string | null>(store.get(KEY_USER) === null ? DEFAULT_USER : store.get(KEY_USER) || null);
  private readonly sessionId = signal<string | null>(store.get(KEY_SESSION) || null);
  readonly currentSessionId = this.sessionId.asReadonly();

  readonly currentUser = computed(() => this.usersStore.byId(this.userId() ?? undefined));
  readonly currentRole = computed(() => this.rolesStore.byId(this.currentUser()?.roleId));
  readonly isLoggedIn = computed(() => !!this.currentUser());
  /** system roles (Owner) always hold every permission, including modules added after they were stored */
  readonly permissions = computed(() => { const r = this.currentRole(); return effectivePermissions(this.currentUser(), r?.system ? { permissions: ALL_PERMS } : r); });

  constructor() { this.i18n.add(MESSAGES); }

  /** loads users/roles/audit/sessions once; guards await it */
  init(): Promise<void> {
    return (this.ready ??= Promise.all([this.usersStore.load(), this.rolesStore.load(), this.auditStore.load(), this.sessionsStore.load()]).then(() => undefined));
  }

  can(key: PermKey): boolean { return this.permissions().has(key); }

  async login(email: string, password: string): Promise<LoginResult> {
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

  async logout(): Promise<void> {
    const u = this.currentUser();
    if (u) await this.record('logout', u.name, this.i18n.t('auth.d.logout'), u.id);
    const sid = this.sessionId();
    if (sid) await this.sessionsStore.remove(sid);
    this.sessionId.set(null); store.set(KEY_SESSION, '');
    this.setUser(null);
  }

  /** demo impersonation: act as another (active) user without a password */
  async switchUser(id: string): Promise<void> {
    const target = this.usersStore.byId(id);
    if (!target || target.status !== 'active') return;
    const from = this.currentUser();
    await this.record('user.switch', target.name, this.i18n.t('auth.d.switch', { from: from?.name ?? '-' }), from?.id);
    this.setUser(id);
  }

  /** write an audit entry (actor defaults to the current user) */
  async record(action: string, target: string, details = '', actorId?: string): Promise<void> {
    await this.auditStore.save({ id: newId('a'), at: new Date().toISOString(), actorId: actorId ?? this.currentUser()?.id ?? 'anonymous', action, target, details });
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
