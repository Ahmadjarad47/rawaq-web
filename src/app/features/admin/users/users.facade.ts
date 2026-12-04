import { Injectable, computed, inject } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { AuditStore, RolesStore, SessionsStore, UsersStore } from '../../../core/auth/users.stores';
import { I18n } from '../../../core/i18n/i18n.service';
import { newId } from '../../../domain/shared/dates';
import {
  OverrideState, PermKey, Role, User, UserStatus, generateTempPassword, isProtectedUser, otherActiveOwners, setOverride,
} from '../../../domain/users/user';
import { MESSAGES } from './users.i18n';

/** Result of a guarded operation: null = ok, otherwise an i18n key explaining why it was refused. */
export type Refusal = string | null;

/** Orchestrates user/role mutations: protections + audit trail. Pages stay thin. */
@Injectable({ providedIn: 'root' })
export class UsersFacade {
  private readonly usersStore = inject(UsersStore);
  private readonly rolesStore = inject(RolesStore);
  private readonly auditStore = inject(AuditStore);
  private readonly sessionsStore = inject(SessionsStore);
  readonly auth = inject(AuthService);
  private readonly i18n = inject(I18n);

  readonly users = this.usersStore.items;
  readonly roles = this.rolesStore.items;
  readonly audit = this.auditStore.items;
  readonly sessions = this.sessionsStore.items;
  readonly me = this.auth.currentUser;

  readonly canCreate = computed(() => this.auth.can('users.create'));
  readonly canEdit = computed(() => this.auth.can('users.edit'));
  readonly canDelete = computed(() => this.auth.can('users.delete'));
  readonly canManageRoles = computed(() => this.auth.can('users.approve'));
  readonly canExport = computed(() => this.auth.can('users.export'));

  constructor() { this.i18n.add(MESSAGES); }
  load(): Promise<void> { return this.auth.init(); }

  userById(id: string | undefined): User | undefined { return this.usersStore.byId(id); }
  roleById(id: string | undefined): Role | undefined { return this.rolesStore.byId(id); }
  roleName(id: string | undefined): string { const r = this.roleById(id); return r ? this.i18n.pick(r.name, r.nameEn) : '—'; }
  userName(id: string): string { const u = this.userById(id); return u ? this.i18n.pick(u.name, u.nameEn) : id; }
  memberCount(roleId: string): number { return this.users().filter((u) => u.roleId === roleId).length; }
  /** formatted date-time of an ISO timestamp */
  dt(iso: string | undefined): string {
    return iso ? this.i18n.date(Date.parse(iso), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
  }
  d(iso: string | undefined): string { return iso ? this.i18n.date(Date.parse(iso), { day: '2-digit', month: 'short', year: 'numeric' }) : '—'; }

  private log(action: string, target: string, details = ''): Promise<void> { return this.auth.record(action, target, details); }
  private protect(u: User): Refusal {
    const p = isProtectedUser(this.users(), u, this.me()?.id);
    return p === 'self' ? 'users.err.self' : p === 'lastOwner' ? 'users.err.lastOwner' : null;
  }

  // ---- users ----
  async createUser(u: User): Promise<void> {
    await this.usersStore.save(u);
    await this.log('user.create', u.name, this.i18n.t('users.d.created', { role: this.roleName(u.roleId) }));
    if (u.status === 'invited') await this.log('user.invite', u.email, this.i18n.t('users.d.invited'));
  }
  async updateUser(u: User): Promise<Refusal> {
    const prev = this.userById(u.id);
    if (prev && prev.roleId === 'owner' && u.roleId !== 'owner' && otherActiveOwners(this.users(), prev.id) === 0) return 'users.err.lastOwner';
    await this.usersStore.save(u);
    const changed = prev && prev.roleId !== u.roleId ? this.i18n.t('users.d.roleChanged', { from: this.roleName(prev.roleId), to: this.roleName(u.roleId) }) : this.i18n.t('users.d.updated');
    await this.log('user.update', u.name, changed);
    return null;
  }
  async setStatus(u: User, status: UserStatus): Promise<Refusal> {
    if (status === 'suspended') { const r = this.protect(u); if (r) return r; }
    await this.usersStore.save({ ...u, status, failedLogins: status === 'active' ? 0 : u.failedLogins });
    await this.log(status === 'suspended' ? 'user.suspend' : 'user.activate', u.name, this.i18n.t('users.status.' + status));
    return null;
  }
  async changeRole(u: User, roleId: string): Promise<Refusal> { return this.updateUser({ ...u, roleId }); }
  async removeUser(u: User): Promise<Refusal> {
    const r = this.protect(u); if (r) return r;
    await this.usersStore.remove(u.id);
    for (const s of this.sessions().filter((x) => x.userId === u.id)) await this.sessionsStore.remove(s.id);
    await this.log('user.delete', u.name, u.email);
    return null;
  }
  async setOverride(u: User, key: PermKey, state: OverrideState): Promise<void> {
    await this.usersStore.save({ ...u, permissionOverrides: setOverride(u.permissionOverrides, key, state) });
    await this.log('perm.override', u.name, `${key} = ${this.i18n.t('users.ov.' + state)}`);
  }
  /** returns the generated temp password (shown once) */
  async resetPassword(u: User): Promise<string> {
    const temp = generateTempPassword();
    await this.usersStore.save({ ...u, password: temp, mustChangePassword: true, failedLogins: 0, status: u.status === 'locked' ? 'active' : u.status });
    await this.log('password.reset', u.name, this.i18n.t('users.d.pwdReset'));
    return temp;
  }
  async setForceChange(u: User, v: boolean): Promise<void> {
    await this.usersStore.save({ ...u, mustChangePassword: v });
    await this.log('password.force', u.name, this.i18n.t(v ? 'users.d.forceOn' : 'users.d.forceOff'));
  }
  async setMfa(u: User, on: boolean): Promise<void> {
    await this.usersStore.save({ ...u, mfaEnabled: on });
    await this.log(on ? 'mfa.enable' : 'mfa.disable', u.name, this.i18n.t(on ? 'users.d.mfaOn' : 'users.d.mfaOff'));
  }
  async unlock(u: User): Promise<void> {
    await this.usersStore.save({ ...u, status: 'active', failedLogins: 0 });
    await this.log('user.unlock', u.name, this.i18n.t('users.d.unlocked'));
  }

  // ---- sessions (the signed-in session of the current browser is never revoked from here) ----
  async revokeSession(id: string): Promise<void> {
    const s = this.sessions().find((x) => x.id === id);
    if (!s || s.id === this.auth.currentSessionId()) return;
    await this.sessionsStore.remove(id);
    await this.log('session.revoke', this.userName(s.userId), `${s.device} / ${s.browser}`);
  }
  async revokeUserSessions(userId: string): Promise<number> {
    const list = this.sessions().filter((s) => s.userId === userId && s.id !== this.auth.currentSessionId());
    for (const s of list) await this.sessionsStore.remove(s.id);
    if (list.length) await this.log('session.revoke', this.userName(userId), this.i18n.t('users.d.revokedN', { n: list.length }));
    return list.length;
  }

  // ---- roles ----
  async saveRole(r: Role, isNew: boolean): Promise<void> {
    await this.rolesStore.save(r);
    await this.log(isNew ? 'role.create' : 'role.update', r.name, this.i18n.t('users.d.permCount', { n: r.permissions.length }));
  }
  async duplicateRole(r: Role): Promise<Role> {
    const copy: Role = { ...r, id: newId('r-'), name: `${r.name} (${this.i18n.t('users.copy.suffix')})`, nameEn: `${r.nameEn} (copy)`, system: false, permissions: [...r.permissions] };
    await this.saveRole(copy, true);
    return copy;
  }
  /** system roles cannot be deleted; roles with members need a reassignment target */
  async deleteRole(r: Role, reassignTo?: string): Promise<Refusal> {
    if (r.system) return 'users.err.systemRole';
    const members = this.users().filter((u) => u.roleId === r.id);
    if (members.length && (!reassignTo || reassignTo === r.id || !this.roleById(reassignTo))) return 'users.err.reassign';
    for (const m of members) await this.usersStore.save({ ...m, roleId: reassignTo! });
    await this.rolesStore.remove(r.id);
    await this.log('role.delete', r.name, members.length ? this.i18n.t('users.d.reassigned', { n: members.length, role: this.roleName(reassignTo) }) : '');
    return null;
  }
}
