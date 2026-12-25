import { Injectable, Injector, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { identityErrorKey, isStale } from '../../../core/auth/identity-errors';
import { AuditStore, RolesStore, SessionsStore, UsersStore } from '../../../core/auth/users.stores';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { DocumentsUnavailableError } from '../../../data/http/document.service';
import { IdentityApi } from '../../../data/http/identity.api';
import { newId } from '../../../domain/shared/dates';
import {
  AuditEntry, AuditFilter, OverrideState, PermKey, Role, User, UserStatus, generateTempPassword, isProtectedUser, otherActiveOwners,
  ownerRoleIds, setOverride,
} from '../../../domain/users/user';
import { MESSAGES } from './users.i18n';

/** Result of a guarded operation: null = ok, otherwise an i18n key explaining why it was refused. */
export type Refusal = string | null;

/** build-time constant: the demo/share builds compile the mock branches only */
const HTTP = DATA_MODE === 'http';
const AUDIT_PAGE = 50;

/** a one-time password the server generated (new account / admin reset): shown once in a dialog, never stored */
export interface IssuedPassword { kind: 'created' | 'reset'; name: string; email: string; password: string }

/**
 * Orchestrates user/role/session/audit operations. Pages stay thin and inject only this.
 * mock mode: protections + local audit trail over the localStorage repositories (as before).
 * http mode: every write is a command on the API (If-Match with the entity version; the server enforces the rules and writes the audit);
 * a 412 reloads the data and reports `idn.err.stale`, every other failure maps its problem code to an i18n key.
 */
@Injectable({ providedIn: 'root' })
export class UsersFacade {
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  private readonly auditStore = inject(AuditStore);
  private readonly sessionsStore = inject(SessionsStore);
  readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);
  private readonly injector = inject(Injector);
  private api(): IdentityApi { return this.injector.get(IdentityApi); }

  /** true when talking to the real API (pages hide mock-only affordances) */
  readonly http = HTTP;

  readonly users = this.usersStore.items;
  readonly roles = this.rolesStore.items;
  private readonly httpAudit = signal<AuditEntry[]>([]);
  readonly audit = HTTP ? this.httpAudit.asReadonly() : this.auditStore.items;
  readonly sessions = this.sessionsStore.items;
  readonly me = this.auth.currentUser;

  /** http audit paging (keyset: `after=<nextCursor>`) */
  readonly auditHasMore = signal(false);
  readonly auditLoading = signal(false);
  private auditCursor: string | null = null;
  private auditFilter: AuditFilter = {};
  private auditSeq = 0;
  /** one-time password to show in the dialog (http) */
  readonly issued = signal<IssuedPassword | null>(null);

  readonly canCreate = computed(() => this.auth.can('users.create'));
  readonly canEdit = computed(() => this.auth.can('users.edit'));
  readonly canDelete = computed(() => this.auth.can('users.delete'));
  readonly canManageRoles = computed(() => this.auth.can('users.approve'));
  readonly canExport = computed(() => this.auth.can('users.export'));

  constructor() { this.i18n.add(MESSAGES); }

  /** mock: loads everything via the auth service. http: users + roles + sessions + first audit page (or just my sessions without users.view) */
  async load(): Promise<void> {
    await this.auth.init();
    if (!HTTP || !this.auth.isLoggedIn()) return;
    if (!this.auth.can('users.view')) {
      this.sessionsStore.setLocal(await this.api().mySessions().catch(() => []));
      return;
    }
    await Promise.all([this.usersStore.refresh(), this.rolesStore.refresh(), this.sessionsStore.refresh(), this.loadAudit(this.auditFilter)]).catch(() => undefined);
  }
  /** after a 412 (or any doubt): re-read what the pages show */
  async reload(): Promise<void> {
    if (!HTTP || !this.auth.can('users.view')) return;
    await Promise.all([this.usersStore.refresh(), this.rolesStore.refresh(), this.sessionsStore.refresh()]).catch(() => undefined);
  }
  private async refreshRoles(): Promise<void> {
    if (HTTP && this.auth.can('users.view')) await this.rolesStore.refresh().catch(() => undefined);
  }

  /** http: runs a command, maps failures to an i18n key and reloads on a stale version */
  private async run(fn: () => Promise<void>): Promise<Refusal> {
    try { await fn(); return null; }
    catch (e) {
      if (isStale(e)) await this.reload();
      return identityErrorKey(e);
    }
  }
  /** keeps the user as the server now holds it (overrides included) */
  private adopt(u: User): void { this.usersStore.upsertLocal(u); }

  userById(id: string | undefined): User | undefined {
    const u = this.usersStore.byId(id);
    if (u || !HTTP) return u;
    const me = this.auth.currentUser();
    return me && id === me.id ? me : undefined;
  }
  roleById(id: string | undefined): Role | undefined {
    const r = this.rolesStore.byId(id);
    if (r || !HTTP) return r;
    const mine = this.auth.currentRole();
    return mine && id === mine.id ? mine : undefined;
  }
  roleName(id: string | undefined): string { const r = this.roleById(id); return r ? this.i18n.pick(r.name, r.nameEn) : '—'; }
  userName(id: string): string { const u = this.userById(id); return u ? this.i18n.pick(u.name, u.nameEn) : id; }
  memberCount(roleId: string): number { return this.roleById(roleId)?.memberCount ?? this.users().filter((u) => u.roleId === roleId).length; }
  /** formatted date-time of an ISO timestamp */
  dt(iso: string | undefined): string {
    return iso ? this.i18n.date(Date.parse(iso), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  }
  d(iso: string | undefined): string { return iso ? this.i18n.date(Date.parse(iso), { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }

  private log(action: string, target: string, details = ''): Promise<void> { return this.auth.record(action, target, details); }
  private owners(): string[] { return ownerRoleIds(this.roles()); }
  private protect(u: User): Refusal {
    const p = isProtectedUser(this.users(), u, this.me()?.id, this.owners());
    return p === 'self' ? 'users.err.self' : p === 'lastOwner' ? 'users.err.lastOwner' : null;
  }

  // ---- users ----
  /** http: the server assigns the id and returns the one-time password (see `issued`) */
  async createUser(u: User): Promise<{ id: string; refusal: Refusal }> {
    if (HTTP) {
      let id = '';
      const refusal = await this.run(async () => {
        const r = await this.api().createUser(u, u.status === 'invited');
        id = r.user.id;
        this.adopt(r.user);
        this.issued.set({ kind: 'created', name: r.user.name, email: r.user.email, password: r.tempPassword });
        void this.refreshRoles();
      });
      return { id, refusal };
    }
    await this.usersStore.save(u);
    await this.log('user.create', u.name, this.i18n.t('users.d.created', { role: this.roleName(u.roleId) }));
    if (u.status === 'invited') await this.log('user.invite', u.email, this.i18n.t('users.d.invited'));
    return { id: u.id, refusal: null };
  }
  async updateUser(u: User): Promise<Refusal> {
    const prev = this.userById(u.id);
    const owners = this.owners();
    if (prev && owners.includes(prev.roleId) && !owners.includes(u.roleId) && otherActiveOwners(this.users(), prev.id, owners) === 0) return 'users.err.lastOwner';
    if (HTTP) {
      const roleChanged = !!prev && prev.roleId !== u.roleId;
      return this.run(async () => { this.adopt(await this.api().updateUser(u)); if (roleChanged) void this.refreshRoles(); });
    }
    await this.usersStore.save(u);
    const changed = prev && prev.roleId !== u.roleId ? this.i18n.t('users.d.roleChanged', { from: this.roleName(prev.roleId), to: this.roleName(u.roleId) }) : this.i18n.t('users.d.updated');
    await this.log('user.update', u.name, changed);
    return null;
  }
  /** `reason` is required by the API when suspending (a default text is used for bulk actions) */
  async setStatus(u: User, status: UserStatus, reason?: string): Promise<Refusal> {
    if (status === 'suspended') { const r = this.protect(u); if (r) return r; }
    if (HTTP) {
      return this.run(async () => {
        const next = status === 'suspended'
          ? await this.api().suspend(u, (reason ?? '').trim() || this.i18n.t('users.d.suspendDefault'))
          : await this.api().activate(u);
        this.adopt(next);
        if (status === 'suspended') await this.sessionsStore.refresh().catch(() => undefined);
      });
    }
    await this.usersStore.save({ ...u, status, failedLogins: status === 'active' ? 0 : u.failedLogins });
    await this.log(status === 'suspended' ? 'user.suspend' : 'user.activate', u.name, this.i18n.t('users.status.' + status));
    return null;
  }
  async changeRole(u: User, roleId: string): Promise<Refusal> { return this.updateUser({ ...u, roleId }); }
  async removeUser(u: User): Promise<Refusal> {
    const r = this.protect(u); if (r) return r;
    if (HTTP) {
      return this.run(async () => {
        await this.api().archiveUser(u);
        this.usersStore.removeLocal(u.id);
        this.sessionsStore.setLocal(this.sessions().filter((s) => s.userId !== u.id));
        void this.refreshRoles();
      });
    }
    await this.usersStore.remove(u.id);
    for (const s of this.sessions().filter((x) => x.userId === u.id)) await this.sessionsStore.remove(s.id);
    await this.log('user.delete', u.name, u.email);
    return null;
  }
  async setOverride(u: User, key: PermKey, state: OverrideState): Promise<Refusal> {
    if (HTTP) return this.run(async () => this.adopt(await this.api().setOverride(u, key, state)));
    await this.usersStore.save({ ...u, permissionOverrides: setOverride(u.permissionOverrides, key, state) });
    await this.log('perm.override', u.name, `${key} = ${this.i18n.t('users.ov.' + state)}`);
    return null;
  }
  /** mock: returns the generated temp password (shown inline once). http: the password goes to the `issued` dialog and `temp` is empty */
  async resetPassword(u: User): Promise<{ temp: string; refusal: Refusal }> {
    if (HTTP) {
      const refusal = await this.run(async () => {
        const password = await this.api().resetPassword(u);
        this.issued.set({ kind: 'reset', name: u.name, email: u.email, password });
        // status (locked -> active), flags and version all changed: re-read the user and the revoked sessions
        this.adopt(await this.api().user(u.id));
        await this.sessionsStore.refresh().catch(() => undefined);
      });
      return { temp: '', refusal };
    }
    const temp = generateTempPassword();
    await this.usersStore.save({ ...u, password: temp, mustChangePassword: true, failedLogins: 0, status: u.status === 'locked' ? 'active' : u.status });
    await this.log('password.reset', u.name, this.i18n.t('users.d.pwdReset'));
    return { temp, refusal: null };
  }
  async setForceChange(u: User, v: boolean): Promise<Refusal> {
    if (HTTP) return this.run(async () => this.adopt(await this.api().forcePasswordChange(u, v)));
    await this.usersStore.save({ ...u, mustChangePassword: v });
    await this.log('password.force', u.name, this.i18n.t(v ? 'users.d.forceOn' : 'users.d.forceOff'));
    return null;
  }
  async setMfa(u: User, on: boolean): Promise<Refusal> {
    if (HTTP) return this.run(async () => this.adopt(await this.api().setMfa(u, on)));
    await this.usersStore.save({ ...u, mfaRequired: on, mfaEnabled: on && u.mfaEnabled });
    await this.log(on ? 'mfa.require' : 'mfa.reset', u.name, this.i18n.t(on ? 'users.d.mfaOn' : 'users.d.mfaOff'));
    return null;
  }
  async unlock(u: User): Promise<Refusal> {
    if (HTTP) return this.run(async () => this.adopt(await this.api().unlock(u)));
    await this.usersStore.save({ ...u, status: 'active', failedLogins: 0 });
    await this.log('user.unlock', u.name, this.i18n.t('users.d.unlocked'));
    return null;
  }
  /** http: re-reads one user with its overrides (the list items carry none) */
  async loadUser(id: string): Promise<void> {
    if (!HTTP) return;
    try { this.adopt(await this.api().user(id)); } catch { /* the list data stays on screen */ }
  }

  // ---- sessions (the signed-in session of the current browser is never revoked from here) ----
  async revokeSession(id: string): Promise<Refusal> {
    const s = this.sessions().find((x) => x.id === id);
    if (!s || s.id === this.auth.currentSessionId()) return null;
    if (HTTP) return this.run(async () => { await this.api().revokeSession(id); this.sessionsStore.removeLocal(id); });
    await this.sessionsStore.remove(id);
    await this.log('session.revoke', this.userName(s.userId), `${s.device} / ${s.browser}`);
    return null;
  }
  async revokeUserSessions(userId: string): Promise<Refusal> {
    if (HTTP) return this.run(async () => { await this.api().revokeAllSessions(userId); await this.sessionsStore.refresh(); });
    const list = this.sessions().filter((s) => s.userId === userId && s.id !== this.auth.currentSessionId());
    for (const s of list) await this.sessionsStore.remove(s.id);
    if (list.length) await this.log('session.revoke', this.userName(userId), this.i18n.t('users.d.revokedN', { n: list.length }));
    return null;
  }

  // ---- roles ----
  async saveRole(r: Role, isNew: boolean): Promise<Refusal> {
    if (HTTP) {
      return this.run(async () => {
        const saved = isNew ? await this.api().createRole(r) : await this.api().updateRole(r);
        this.rolesStore.upsertLocal(saved);
        // a role change moves the effective permissions of every holder, possibly mine
        await this.auth.reloadMe().catch(() => undefined);
      });
    }
    await this.rolesStore.save(r);
    await this.log(isNew ? 'role.create' : 'role.update', r.name, this.i18n.t('users.d.permCount', { n: r.permissions.length }));
    return null;
  }
  async duplicateRole(r: Role): Promise<{ role?: Role; refusal: Refusal }> {
    if (HTTP) {
      let role: Role | undefined;
      const refusal = await this.run(async () => { role = await this.api().duplicateRole(r.id); this.rolesStore.upsertLocal(role); });
      return { role, refusal };
    }
    const copy: Role = { ...r, id: newId('r-'), name: `${r.name} (${this.i18n.t('users.copy.suffix')})`, nameEn: `${r.nameEn} (copy)`, system: false, permissions: [...r.permissions] };
    await this.saveRole(copy, true);
    return { role: copy, refusal: null };
  }
  /** system roles cannot be deleted; roles with members need a reassignment target */
  async deleteRole(r: Role, reassignTo?: string): Promise<Refusal> {
    if (r.system) return 'users.err.systemRole';
    const members = this.memberCount(r.id);
    if (members && (!reassignTo || reassignTo === r.id || !this.roleById(reassignTo))) return 'users.err.reassign';
    if (HTTP) {
      return this.run(async () => {
        await this.api().deleteRole(r, members ? reassignTo : undefined);
        this.rolesStore.removeLocal(r.id);
        // members moved to the replacement role in the same transaction
        await Promise.all([this.usersStore.refresh(), this.rolesStore.refresh()]);
      });
    }
    const list = this.users().filter((u) => u.roleId === r.id);
    for (const m of list) await this.usersStore.save({ ...m, roleId: reassignTo! });
    await this.rolesStore.remove(r.id);
    await this.log('role.delete', r.name, list.length ? this.i18n.t('users.d.reassigned', { n: list.length, role: this.roleName(reassignTo) }) : '');
    return null;
  }

  // ---- audit (http: server filters + keyset paging; mock: local list) ----
  private auditQuery(f: AuditFilter): { category: string; actorId?: string; action?: string; from?: string; to?: string; q?: string } {
    return { category: 'security', actorId: f.actorId || undefined, action: f.action || undefined, from: f.from || undefined, to: f.to || undefined, q: f.q?.trim() || undefined };
  }
  /** (re)loads the first page with these filters */
  async loadAudit(filter: AuditFilter = {}): Promise<Refusal> {
    if (!HTTP) return null;
    this.auditFilter = filter;
    const seq = ++this.auditSeq;
    this.auditLoading.set(true);
    try {
      const page = await this.api().audit({ ...this.auditQuery(filter), limit: AUDIT_PAGE });
      if (seq !== this.auditSeq) return null; // a newer filter won
      this.httpAudit.set(page.items);
      this.auditCursor = page.nextCursor;
      this.auditHasMore.set(page.hasMore && !!page.nextCursor);
      return null;
    } catch (e) {
      return identityErrorKey(e);
    } finally {
      if (seq === this.auditSeq) this.auditLoading.set(false);
    }
  }
  /** appends the next page (`after=<nextCursor>`) */
  async loadMoreAudit(): Promise<Refusal> {
    if (!HTTP || !this.auditHasMore() || !this.auditCursor || this.auditLoading()) return null;
    const seq = this.auditSeq;
    this.auditLoading.set(true);
    try {
      const page = await this.api().audit({ ...this.auditQuery(this.auditFilter), after: this.auditCursor, limit: AUDIT_PAGE });
      if (seq !== this.auditSeq) return null;
      this.httpAudit.update((l) => [...l, ...page.items.filter((e) => !l.some((x) => x.id === e.id))]);
      this.auditCursor = page.nextCursor;
      this.auditHasMore.set(page.hasMore && !!page.nextCursor);
      return null;
    } catch (e) {
      return identityErrorKey(e);
    } finally {
      if (seq === this.auditSeq) this.auditLoading.set(false);
    }
  }
  /** the entries of one user (as actor, or as the target in the mock) for the profile's activity tab */
  async loadActivity(userId: string): Promise<AuditEntry[]> {
    if (!HTTP) return [];
    try { return (await this.api().audit({ actorId: userId, category: 'security', limit: AUDIT_PAGE })).items; } catch { return []; }
  }
  /** http: the styled Excel of the users list with the screen's filters (users.export); the demo has no server */
  exportUsersXlsx(f: { q?: string; roleId?: string; status?: string; department?: string }): Promise<string> {
    if (!HTTP) throw new DocumentsUnavailableError();
    return this.api().usersXlsx({ q: f.q?.trim() || undefined, roleId: f.roleId || undefined, status: f.status || undefined, department: f.department || undefined });
  }
  /** http: the styled Excel of the audit log; like the CSV the server needs both dates (`false` = pick a range first) */
  async exportAuditXlsx(f: AuditFilter): Promise<string | false> {
    if (!HTTP) throw new DocumentsUnavailableError();
    if (!f.from || !f.to) return false;
    return this.api().auditXlsx(this.auditQuery(f));
  }
  /** http: server-side CSV (needs from + to); null = not available, the caller exports the loaded rows */
  async exportAuditCsv(f: AuditFilter): Promise<string | null> {
    if (!HTTP || !f.from || !f.to) return null;
    try { return await this.api().auditCsv(this.auditQuery(f)); } catch { return null; }
  }
}
