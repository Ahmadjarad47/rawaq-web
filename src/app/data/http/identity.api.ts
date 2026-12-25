import { Injectable, inject } from '@angular/core';
import { AuditEntry, Me, OverrideState, Role, Session, User } from '../../domain/users/user';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { CursorPage } from './http-repository';
import {
  AuditDto, CreatedUserDto, MeDto, MfaSetupDto, PermissionCatalogDto, ResetPasswordDto, RoleDto, SessionDto, SignInDto, UserDto,
  auditFromDto, meFromDto, roleFromDto, roleToBody, sessionFromDto, userFromDto, userToBody, userToCreateBody,
} from './identity.mapper';

export interface SignIn { accessToken: string; expiresIn: number; me: Me }
export interface AuditQuery { actorId?: string; action?: string; category?: string; from?: string; to?: string; q?: string; after?: string | null; limit?: number }
export interface AuditPage { items: AuditEntry[]; nextCursor: string | null; hasMore: boolean }

/** Raw identity endpoints (docs/modules/01-identity.md) -> domain objects. Facades and AuthService call this; pages never do. */
@Injectable({ providedIn: 'root' })
export class IdentityApi {
  private readonly docs = inject(DocumentService);
  private readonly api = inject(ApiClient);

  // ---- auth ----
  private signIn(d: SignInDto): SignIn { return { accessToken: d.accessToken, expiresIn: d.expiresIn, me: meFromDto(d.user) }; }
  async login(email: string, password: string, code?: string): Promise<SignIn> {
    return this.signIn(await this.api.post<SignInDto>('/auth/login', code ? { email, password, code } : { email, password }, { withCredentials: true }));
  }
  /** the refresh token is the HttpOnly cookie: no body */
  async refresh(): Promise<SignIn> { return this.signIn(await this.api.post<SignInDto>('/auth/refresh', undefined, { withCredentials: true })); }
  async logout(): Promise<void> { await this.api.post<void>('/auth/logout', undefined, { withCredentials: true }); }
  async me(): Promise<Me> { return meFromDto(await this.api.get<MeDto>('/auth/me')); }
  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.api.post<void>('/auth/change-password', { currentPassword, newPassword });
  }
  /** two-step sign-in: a new secret to scan. `code` is needed when an app is already linked (moving to another phone) */
  startMfaSetup(password: string, code?: string): Promise<MfaSetupDto> { return this.api.post<MfaSetupDto>('/auth/mfa/setup', { password, code }); }
  /** the first code of the app switches it on; the recovery codes come back this one time */
  async confirmMfaSetup(code: string): Promise<string[]> { return (await this.api.post<{ recoveryCodes: string[] }>('/auth/mfa/confirm', { code })).recoveryCodes; }
  async newRecoveryCodes(password: string, code: string): Promise<string[]> {
    return (await this.api.post<{ recoveryCodes: string[] }>('/auth/mfa/recovery-codes', { password, code })).recoveryCodes;
  }
  async disableMfa(password: string, code: string): Promise<void> { await this.api.post<void>('/auth/mfa/disable', { password, code }); }
  async mySessions(): Promise<Session[]> { return (await this.api.get<SessionDto[]>('/auth/sessions')).map(sessionFromDto); }
  permissions(): Promise<PermissionCatalogDto> { return this.api.get<PermissionCatalogDto>('/permissions'); }

  // ---- users ----
  async user(id: string): Promise<User> { return userFromDto(await this.api.get<UserDto>(`/users/${id}`)); }
  async createUser(u: User, invite: boolean): Promise<{ user: User; tempPassword: string }> {
    const r = await this.api.post<CreatedUserDto>('/users', userToCreateBody(u, invite));
    return { user: userFromDto(r.user), tempPassword: r.tempPassword };
  }
  private async write(method: 'POST' | 'PUT', path: string, u: Pick<User, 'version'>, body?: unknown): Promise<User> {
    const r = await this.api.request<UserDto>(method, path, { body, ifMatch: u.version });
    return userFromDto(r.body);
  }
  updateUser(u: User): Promise<User> { return this.write('PUT', `/users/${u.id}`, u, userToBody(u)); }
  async archiveUser(u: User): Promise<void> { await this.api.delete(`/users/${u.id}`, { ifMatch: u.version }); }
  suspend(u: User, reason: string): Promise<User> { return this.write('POST', `/users/${u.id}/suspend`, u, { reason }); }
  activate(u: User): Promise<User> { return this.write('POST', `/users/${u.id}/activate`, u); }
  unlock(u: User): Promise<User> { return this.write('POST', `/users/${u.id}/unlock`, u); }
  /** the temp password is returned once; the caller re-reads the user (status, flags, version all change) */
  async resetPassword(u: User): Promise<string> {
    const r = await this.api.request<ResetPasswordDto>('POST', `/users/${u.id}/reset-password`, { ifMatch: u.version });
    return r.body.tempPassword;
  }
  forcePasswordChange(u: User, value: boolean): Promise<User> { return this.write('PUT', `/users/${u.id}/force-password-change`, u, { value }); }
  /** on = the person must use two-step sign-in; off = reset it (lost phone) */
  setMfa(u: User, enabled: boolean): Promise<User> { return this.write('PUT', `/users/${u.id}/mfa`, u, { enabled }); }
  setOverride(u: User, perm: string, state: OverrideState): Promise<User> { return this.write('PUT', `/users/${u.id}/permission-overrides`, u, { perm, state }); }

  // ---- sessions ----
  async sessions(userId?: string): Promise<Session[]> { return (await this.api.get<SessionDto[]>('/sessions', { userId })).map(sessionFromDto); }
  async revokeSession(id: string): Promise<void> { await this.api.delete(`/sessions/${id}`); }
  async revokeAllSessions(userId: string): Promise<number> {
    return (await this.api.post<{ revoked: number }>(`/users/${userId}/sessions/revoke-all`)).revoked;
  }

  // ---- roles ----
  async roles(): Promise<Role[]> { return (await this.api.get<RoleDto[]>('/roles')).map(roleFromDto); }
  async createRole(r: Role): Promise<Role> { return roleFromDto(await this.api.post<RoleDto>('/roles', roleToBody(r))); }
  async updateRole(r: Role): Promise<Role> { return roleFromDto(await this.api.put<RoleDto>(`/roles/${r.id}`, roleToBody(r), { ifMatch: r.version })); }
  async duplicateRole(id: string): Promise<Role> { return roleFromDto(await this.api.post<RoleDto>(`/roles/${id}/duplicate`)); }
  async deleteRole(r: Role, reassignTo?: string): Promise<void> {
    await this.api.delete(`/roles/${r.id}`, { ifMatch: r.version, params: { reassignTo } });
  }

  // ---- audit ----
  async audit(q: AuditQuery): Promise<AuditPage> {
    const r = await this.api.get<CursorPage<AuditDto>>('/audit', { ...q });
    return { items: r.items.map(auditFromDto), nextCursor: r.nextCursor, hasMore: r.hasMore };
  }
  auditCsv(q: Omit<AuditQuery, 'after' | 'limit'>): Promise<string> { return this.api.getText('/audit/export', { ...q }); }
  /** the styled Excel (`format=xlsx`) of the same audit filter (the server needs from + to); resolves the saved file name */
  auditXlsx(q: Omit<AuditQuery, 'after' | 'limit'>): Promise<string> { return this.docs.download('/audit/export', { ...q, format: 'xlsx' }, 'audit-log.xlsx'); }
  /** the styled Excel of the users list (`GET /users/export?format=xlsx`) with the screen's filters */
  usersXlsx(f: { q?: string; roleId?: string; status?: string; department?: string } = {}): Promise<string> {
    return this.docs.download('/users/export', { ...f, format: 'xlsx' }, 'users.xlsx');
  }
}
