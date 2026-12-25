/** User management domain: types + pure functions (no Angular). */
import { csvCell } from '../../shared/util/csv';

export const PERM_MODULES = [
  'dashboard', 'quotes', 'orders', 'customers', 'catalog', 'contacts', 'stock', 'bom',
  'purchasing', 'vouchers', 'production', 'quality', 'delivery', 'accounting', 'assistant', 'users', 'setup',
  'aftersales',
] as const;
export const PERM_ACTIONS = ['view', 'create', 'edit', 'delete', 'approve', 'export'] as const;
export type PermModule = (typeof PERM_MODULES)[number];
export type PermAction = (typeof PERM_ACTIONS)[number];
export type PermKey = `${PermModule}.${PermAction}`;

export const permKey = (m: PermModule, a: PermAction): PermKey => `${m}.${a}`;
export const ALL_PERMS: PermKey[] = PERM_MODULES.flatMap((m) => PERM_ACTIONS.map((a) => permKey(m, a)));

export type UserStatus = 'active' | 'invited' | 'suspended' | 'locked';
export const USER_STATUSES: UserStatus[] = ['active', 'invited', 'suspended', 'locked'];

export interface User {
  id: string;
  name: string;
  nameEn?: string;
  email: string;
  phone: string;
  avatarColor: string;
  roleId: string;
  status: UserStatus;
  department: string;
  jobTitle: string;
  lastLoginAt?: string;
  createdAt: string;
  /** two-step sign-in: an authenticator app is linked */
  mfaEnabled: boolean;
  /** an administrator asked for it (the owner and managers must have it anyway) */
  mfaRequired?: boolean;
  failedLogins: number;
  /** per-permission override: true = allow, false = deny, absent = inherit from role */
  permissionOverrides: Record<string, boolean>;
  notes?: string;
  /** force a password change at next login */
  mustChangePassword?: boolean;
  /** MOCK ONLY: stands in for a server-side password hash. Default demo password applies when absent. */
  password?: string;
  /** HTTP only: why the account is suspended / locked */
  statusReason?: string;
  /** HTTP only: server version (ETag) used for If-Match */
  version?: string;
}

export interface Role {
  id: string;
  name: string;
  nameEn: string;
  description: string;
  color: string;
  system: boolean;
  permissions: PermKey[];
  /** HTTP only: stable role code (`owner`, `sales`, ...); ids are UUIDs there */
  code?: string;
  /** HTTP only: number of (non archived) users holding the role */
  memberCount?: number;
  /** HTTP only: server version (ETag) used for If-Match */
  version?: string;
}

export interface AuditEntry {
  id: string; at: string; actorId: string; action: string; target: string; details: string;
  /** HTTP only: the server resolves the actor's name (the user may not be in the list) */
  actorName?: string;
  category?: string;
}

export interface Session {
  id: string; userId: string; device: string; browser: string; ip: string; location: string; startedAt: string; lastSeenAt: string;
  /** HTTP only: the session the caller is using */
  current?: boolean;
}

/** The signed-in identity as the API reports it (GET /auth/me): profile, role, effective permissions. */
export interface Me {
  user: User;
  role: Role;
  permissions: PermKey[];
  /** two-step sign-in is mandatory for this account (owner, managers, or asked by an administrator) */
  mfaMandatory?: boolean;
  sessionId: string | null;
}

export const DEMO_PASSWORD = 'rawaq123';
export const MAX_FAILED_LOGINS = 5;

/** role permissions with the user's overrides applied (true adds, false removes) */
export function effectivePermissions(user: Pick<User, 'permissionOverrides'> | undefined, role: Pick<Role, 'permissions'> | undefined): Set<PermKey> {
  const set = new Set<PermKey>(role?.permissions ?? []);
  for (const [k, v] of Object.entries(user?.permissionOverrides ?? {})) {
    if (v) set.add(k as PermKey); else set.delete(k as PermKey);
  }
  return set;
}

export function can(user: Pick<User, 'roleId' | 'permissionOverrides'> | null | undefined, roles: readonly Role[], key: PermKey): boolean {
  if (!user) return false;
  return effectivePermissions(user, roles.find((r) => r.id === user.roleId)).has(key);
}

export type OverrideState = 'inherit' | 'allow' | 'deny';
export const overrideOf = (user: Pick<User, 'permissionOverrides'>, key: string): OverrideState =>
  key in user.permissionOverrides ? (user.permissionOverrides[key] ? 'allow' : 'deny') : 'inherit';
/** returns new overrides map with `key` set to `state`; overrides equal to the role default are dropped */
export function setOverride(overrides: Record<string, boolean>, key: string, state: OverrideState): Record<string, boolean> {
  const next = { ...overrides };
  if (state === 'inherit') delete next[key]; else next[key] = state === 'allow';
  return next;
}

// ---- password policy ----
export type PasswordRule = 'length' | 'upper' | 'lower' | 'digit' | 'symbol';
export const PASSWORD_MIN = 8;
/** returns the rules that FAIL (empty = valid) */
export function validatePassword(pw: string): PasswordRule[] {
  const bad: PasswordRule[] = [];
  if (pw.length < PASSWORD_MIN) bad.push('length');
  if (!/[A-Z]/.test(pw)) bad.push('upper');
  if (!/[a-z]/.test(pw)) bad.push('lower');
  if (!/\d/.test(pw)) bad.push('digit');
  if (!/[^A-Za-z0-9]/.test(pw)) bad.push('symbol');
  return bad;
}
/** temp password that always satisfies the policy; `rnd` injectable for tests */
export function generateTempPassword(rnd: () => number = Math.random, length = 12): string {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnpqrstuvwxyz', '23456789', '!@#$%&*?'];
  const pick = (s: string) => s[Math.floor(rnd() * s.length) % s.length];
  const chars = sets.map(pick);
  const all = sets.join('');
  while (chars.length < Math.max(length, PASSWORD_MIN)) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)) % (i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
  return chars.join('');
}

// ---- validation ----
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const isValidEmail = (e: string): boolean => EMAIL_RE.test(e.trim());
export const isEmailTaken = (users: readonly User[], email: string, exceptId?: string): boolean =>
  users.some((u) => u.id !== exceptId && u.email.trim().toLowerCase() === email.trim().toLowerCase());

// ---- guards for dangerous operations ----
/** the Owner is the one system role (the API ids roles by UUID, so `id === 'owner'` is not enough: use `system`) */
export const isOwnerRole = (role: Pick<Role, 'system'> | undefined): boolean => !!role?.system;
/** ids of the owner roles in `roles` (falls back to the mock id) */
export const ownerRoleIds = (roles: readonly Pick<Role, 'id' | 'system'>[]): string[] => {
  const ids = roles.filter(isOwnerRole).map((r) => r.id);
  return ids.length ? ids : ['owner'];
};
/** number of other active owners besides `userId` */
export const otherActiveOwners = (users: readonly User[], userId: string, ownerIds: readonly string[] = ['owner']): number =>
  users.filter((u) => u.id !== userId && ownerIds.includes(u.roleId) && u.status === 'active').length;
/** true if suspending/deleting/demoting `target` is forbidden: yourself or the last active Owner */
export function isProtectedUser(users: readonly User[], target: User, actorId: string | undefined, ownerIds: readonly string[] = ['owner']): 'self' | 'lastOwner' | null {
  if (target.id === actorId) return 'self';
  if (ownerIds.includes(target.roleId) && otherActiveOwners(users, target.id, ownerIds) === 0) return 'lastOwner';
  return null;
}

// ---- filter / sort ----
export interface UserFilter { q?: string; roleId?: string; status?: string; department?: string; }
export function filterUsers(users: readonly User[], f: UserFilter): User[] {
  const q = (f.q ?? '').trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  return users.filter((u) =>
    (!f.roleId || u.roleId === f.roleId) && (!f.status || u.status === f.status) && (!f.department || u.department === f.department) &&
    (!q || [u.name, u.nameEn, u.email, u.jobTitle, u.department].some((s) => s?.toLowerCase().includes(q)) || (digits.length > 2 && u.phone.replace(/\D/g, '').includes(digits))));
}
export type UserSortKey = 'name' | 'role' | 'status' | 'lastLogin' | 'createdAt';
export function sortUsers(users: readonly User[], key: UserSortKey, dir: 'asc' | 'desc' = 'asc', roles: readonly Role[] = [], locale = 'ar'): User[] {
  const roleName = (u: User) => roles.find((r) => r.id === u.roleId)?.name ?? '';
  const cmp = (a: User, b: User): number => {
    switch (key) {
      case 'name': return a.name.localeCompare(b.name, locale);
      case 'role': return roleName(a).localeCompare(roleName(b), locale);
      case 'status': return USER_STATUSES.indexOf(a.status) - USER_STATUSES.indexOf(b.status);
      case 'lastLogin': return (a.lastLoginAt ?? '').localeCompare(b.lastLoginAt ?? '');
      case 'createdAt': return a.createdAt.localeCompare(b.createdAt);
    }
  };
  return users.slice().sort((a, b) => (dir === 'asc' ? cmp(a, b) : -cmp(a, b)));
}
export function departmentsOf(users: readonly User[]): string[] { return [...new Set(users.map((u) => u.department).filter(Boolean))].sort(); }

export interface AuditFilter { actorId?: string; action?: string; from?: string; to?: string; q?: string; }
/** from/to are yyyy-mm-dd, inclusive */
export function filterAudit(list: readonly AuditEntry[], f: AuditFilter): AuditEntry[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return list.filter((e) => {
    const day = e.at.slice(0, 10);
    return (!f.actorId || e.actorId === f.actorId) && (!f.action || e.action === f.action) && (!f.from || day >= f.from) && (!f.to || day <= f.to) &&
      (!q || e.target.toLowerCase().includes(q) || e.details.toLowerCase().includes(q));
  }).sort((a, b) => b.at.localeCompare(a.at));
}

// ---- CSV ----
const esc = csvCell;
const csv = (header: string[], rows: (string | number | undefined)[][]): string =>
  '﻿' + [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n');
export const usersCsv = (users: readonly User[], roles: readonly Role[], header: string[]): string =>
  csv(header, users.map((u) => [u.name, u.nameEn, u.email, u.phone, roles.find((r) => r.id === u.roleId)?.name, u.status, u.department, u.jobTitle, u.lastLoginAt, u.mfaEnabled ? 'Y' : 'N']));
export const auditCsv = (list: readonly AuditEntry[], users: readonly User[], header: string[]): string =>
  csv(header, list.map((e) => [e.at, users.find((u) => u.id === e.actorId)?.name ?? e.actorId, e.action, e.target, e.details]));

export const initialsOf = (name: string): string => {
  /** drop the Arabic definite article so "العجمي" yields "ع" */
  const parts = name.trim().split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/^ال/, '') : w));
  if (!parts.length) return '?';
  return parts.length === 1 ? parts[0].charAt(0) : parts[0].charAt(0) + parts[parts.length - 1].charAt(0);
};
