import { AuditEntry, Me, PermKey, Role, Session, User, UserStatus } from '../../domain/users/user';

/** wire shapes of the identity module (docs/modules/01-identity.md); camelCase JSON, kebab enums */
export interface RoleSummaryDto { id: string; code: string; name: string; nameEn: string; color: string; system: boolean }
export interface MeDto {
  id: string; name: string; nameEn?: string | null; email: string; phone?: string | null; avatarColor: string; status: UserStatus;
  role: RoleSummaryDto; permissions: string[]; mustChangePassword: boolean; mfaEnabled: boolean; mfaMandatory?: boolean; sessionId: string | null;
}
export interface MfaSetupDto { secret: string; otpauthUri: string; qrSvg: string }
export interface SignInDto { accessToken: string; expiresIn: number; user: MeDto }
export interface UserDto {
  id: string; name: string; nameEn?: string | null; email: string; phone?: string | null; avatarColor: string;
  roleId: string; roleCode?: string; status: UserStatus; statusReason?: string | null; department?: string | null; jobTitle?: string | null;
  notes?: string | null; mfaEnabled: boolean; mfaRequired?: boolean; failedLogins: number; mustChangePassword: boolean; lastLoginAt?: string | null; createdAt: string;
  version: number | string;
  /** detail only */
  overrides?: Record<string, boolean>;
  effectivePermissions?: string[];
}
export interface CreatedUserDto { user: UserDto; tempPassword: string }
export interface ResetPasswordDto { tempPassword: string; version: number | string }
export interface RoleDto {
  id: string; code: string; name: string; nameEn: string; description?: string | null; color: string; system: boolean;
  permissions: string[]; memberCount: number; version: number | string;
}
export interface SessionDto {
  id: string; userId: string; userName?: string; device: string; browser: string; ip?: string | null; location?: string | null;
  startedAt: string; lastSeenAt: string; expiresAt?: string; current: boolean;
}
export interface AuditDto {
  id: string; at: string; actorId?: string | null; actorName?: string | null; action: string; target?: string | null; details?: string | null; category: string;
}
export interface PermissionCatalogDto { modules: string[]; actions: string[] }

// ---- DTO -> SPA ----
export function userFromDto(d: UserDto): User {
  return {
    id: d.id, name: d.name, nameEn: d.nameEn || undefined, email: d.email, phone: d.phone ?? '', avatarColor: d.avatarColor,
    roleId: d.roleId, status: d.status, statusReason: d.statusReason || undefined, department: d.department ?? '', jobTitle: d.jobTitle ?? '',
    lastLoginAt: d.lastLoginAt || undefined,
    /** the SPA shows a date, not an instant */
    createdAt: d.createdAt.slice(0, 10),
    mfaEnabled: d.mfaEnabled, mfaRequired: d.mfaRequired, failedLogins: d.failedLogins, permissionOverrides: { ...(d.overrides ?? {}) },
    notes: d.notes || undefined, mustChangePassword: d.mustChangePassword, version: String(d.version),
  };
}

export function roleFromDto(d: RoleDto): Role {
  return {
    id: d.id, code: d.code, name: d.name, nameEn: d.nameEn, description: d.description ?? '', color: d.color, system: d.system,
    permissions: d.permissions as PermKey[], memberCount: d.memberCount, version: String(d.version),
  };
}

export function meFromDto(d: MeDto): Me {
  const permissions = d.permissions as PermKey[];
  const role: Role = { id: d.role.id, code: d.role.code, name: d.role.name, nameEn: d.role.nameEn, description: '', color: d.role.color, system: d.role.system, permissions };
  const user: User = {
    id: d.id, name: d.name, nameEn: d.nameEn || undefined, email: d.email, phone: d.phone ?? '', avatarColor: d.avatarColor, roleId: d.role.id,
    status: d.status, department: '', jobTitle: '', createdAt: '', mfaEnabled: d.mfaEnabled, failedLogins: 0, permissionOverrides: {},
    mustChangePassword: d.mustChangePassword,
  };
  return { user, role, permissions, mfaMandatory: !!d.mfaMandatory, sessionId: d.sessionId ?? null };
}

export function sessionFromDto(d: SessionDto): Session {
  return { id: d.id, userId: d.userId, device: d.device, browser: d.browser, ip: d.ip ?? '', location: d.location ?? '', startedAt: d.startedAt, lastSeenAt: d.lastSeenAt, current: d.current };
}

export function auditFromDto(d: AuditDto): AuditEntry {
  return { id: d.id, at: d.at, actorId: d.actorId ?? '', actorName: d.actorName || undefined, action: d.action, target: d.target ?? '', details: d.details ?? '', category: d.category };
}

// ---- SPA -> request bodies ----
export interface UserBody {
  name: string; nameEn?: string; email: string; phone?: string; department?: string; jobTitle?: string; roleId: string; notes?: string; avatarColor?: string;
}
export function userToBody(u: User): UserBody {
  return {
    name: u.name, nameEn: u.nameEn || undefined, email: u.email, phone: u.phone || undefined, department: u.department || undefined,
    jobTitle: u.jobTitle || undefined, roleId: u.roleId, notes: u.notes || undefined, avatarColor: u.avatarColor || undefined,
  };
}
export const userToCreateBody = (u: User, invite: boolean): UserBody & { invite: boolean } => ({ ...userToBody(u), invite });

export interface RoleBody { name: string; nameEn: string; description: string; color: string; permissions: string[] }
export const roleToBody = (r: Role): RoleBody => ({ name: r.name, nameEn: r.nameEn, description: r.description, color: r.color, permissions: [...r.permissions] });
