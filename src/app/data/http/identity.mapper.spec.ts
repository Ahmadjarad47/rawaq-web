import { describe, expect, it } from 'vitest';
import { isOwnerRole, otherActiveOwners, ownerRoleIds, isProtectedUser } from '../../domain/users/user';
import {
  AuditDto, MeDto, RoleDto, SessionDto, UserDto, auditFromDto, meFromDto, roleFromDto, roleToBody, sessionFromDto, userFromDto, userToBody, userToCreateBody,
} from './identity.mapper';

const userDto = (over: Partial<UserDto> = {}): UserDto => ({
  id: 'u1', name: 'سعد', nameEn: 'Saad', email: 'saad@rawaq.example', phone: '+965 5000 1234', avatarColor: '#2f8a62', roleId: 'r-sales', roleCode: 'sales',
  status: 'invited', statusReason: null, department: 'المبيعات', jobTitle: 'مندوب', notes: '', mfaEnabled: false, failedLogins: 0, mustChangePassword: true,
  lastLoginAt: null, createdAt: '2026-12-01T08:30:00+00:00', version: 7, ...over,
});

describe('identity mapper', () => {
  it('userFromDto keeps the version as a string, a date-only createdAt and turns nulls into SPA defaults', () => {
    const u = userFromDto(userDto());
    expect(u).toMatchObject({ id: 'u1', roleId: 'r-sales', status: 'invited', version: '7', createdAt: '2026-12-01', department: 'المبيعات', permissionOverrides: {} });
    expect(u.lastLoginAt).toBeUndefined();
    expect(u.notes).toBeUndefined();
    expect(u.statusReason).toBeUndefined();
    expect(userFromDto(userDto({ nameEn: null, phone: null, department: null, jobTitle: null })).phone).toBe('');
  });

  it('userFromDto reads the detail overrides', () => {
    const u = userFromDto(userDto({ overrides: { 'orders.delete': true, 'stock.delete': false }, effectivePermissions: ['orders.delete'] }));
    expect(u.permissionOverrides).toEqual({ 'orders.delete': true, 'stock.delete': false });
  });

  it('userToBody / userToCreateBody drop read-only fields and send the invite flag', () => {
    const u = userFromDto(userDto({ notes: 'ملاحظة' }));
    const body = userToBody(u);
    expect(body).toEqual({
      name: 'سعد', nameEn: 'Saad', email: 'saad@rawaq.example', phone: '+965 5000 1234', department: 'المبيعات', jobTitle: 'مندوب', roleId: 'r-sales', notes: 'ملاحظة', avatarColor: '#2f8a62',
    });
    expect('version' in body).toBe(false);
    expect(userToCreateBody(u, true)).toEqual({ ...body, invite: true });
    expect(userToBody({ ...u, nameEn: '', notes: '' }).nameEn).toBeUndefined();
  });

  it('roleFromDto maps code, memberCount and version; roleToBody sends the editable fields', () => {
    const dto: RoleDto = { id: 'r1', code: 'sales', name: 'مبيعات', nameEn: 'Sales', description: null, color: '#d69a2d', system: false, permissions: ['orders.view', 'orders.edit'], memberCount: 3, version: 4 };
    const r = roleFromDto(dto);
    expect(r).toMatchObject({ id: 'r1', code: 'sales', description: '', memberCount: 3, version: '4', system: false, permissions: ['orders.view', 'orders.edit'] });
    expect(roleToBody(r)).toEqual({ name: 'مبيعات', nameEn: 'Sales', description: '', color: '#d69a2d', permissions: ['orders.view', 'orders.edit'] });
  });

  it('meFromDto builds the signed-in user, role (permissions from the server list) and session id', () => {
    const dto: MeDto = {
      id: 'u1', name: 'مالك', nameEn: 'Owner', email: 'o@x.co', phone: '', avatarColor: '#111111', status: 'active',
      role: { id: 'r-owner', code: 'owner', name: 'مالك', nameEn: 'Owner', color: '#000000', system: true },
      permissions: ['users.view', 'dashboard.view'], mustChangePassword: true, mfaEnabled: true, sessionId: 's9',
    };
    const me = meFromDto(dto);
    expect(me.user).toMatchObject({ id: 'u1', roleId: 'r-owner', mustChangePassword: true, mfaEnabled: true });
    expect(me.role).toMatchObject({ id: 'r-owner', code: 'owner', system: true, permissions: ['users.view', 'dashboard.view'] });
    expect(me.permissions).toEqual(['users.view', 'dashboard.view']);
    expect(me.sessionId).toBe('s9');
    expect(meFromDto({ ...dto, sessionId: null }).sessionId).toBeNull();
  });

  it('sessionFromDto / auditFromDto fill nullable fields', () => {
    const s: SessionDto = { id: 's1', userId: 'u1', userName: 'x', device: 'Windows', browser: 'Chrome', ip: null, location: null, startedAt: '2026-12-01T10:00:00Z', lastSeenAt: '2026-12-01T11:00:00Z', current: true };
    expect(sessionFromDto(s)).toEqual({ id: 's1', userId: 'u1', device: 'Windows', browser: 'Chrome', ip: '', location: '', startedAt: s.startedAt, lastSeenAt: s.lastSeenAt, current: true });
    const a: AuditDto = { id: 'a1', at: '2026-12-01T10:00:00Z', actorId: null, actorName: null, action: 'login.failed', target: 'x@y.co', details: null, category: 'security' };
    expect(auditFromDto(a)).toEqual({ id: 'a1', at: a.at, actorId: '', actorName: undefined, action: 'login.failed', target: 'x@y.co', details: '', category: 'security' });
  });
});

describe('owner checks with UUID role ids', () => {
  const owner = { id: 'r-uuid-owner', system: true };
  const sales = { id: 'r-uuid-sales', system: false };
  const user = (id: string, roleId: string, status: 'active' | 'suspended' = 'active') => ({ id, roleId, status } as never);

  it('uses role.system instead of id === owner', () => {
    expect(isOwnerRole(owner)).toBe(true);
    expect(isOwnerRole(sales)).toBe(false);
    expect(ownerRoleIds([owner, sales])).toEqual(['r-uuid-owner']);
    expect(ownerRoleIds([sales])).toEqual(['owner']); // mock fallback
  });
  it('protects the last active owner and yourself', () => {
    const ids = ownerRoleIds([owner, sales]);
    const o1 = user('o1', 'r-uuid-owner');
    const o2 = user('o2', 'r-uuid-owner');
    expect(otherActiveOwners([o1, o2], 'o1', ids)).toBe(1);
    expect(isProtectedUser([o1, user('s', 'r-uuid-sales')], o1, 'x', ids)).toBe('lastOwner');
    expect(isProtectedUser([o1, o2], o1, 'o1', ids)).toBe('self');
    expect(isProtectedUser([o1, o2], o1, 'o2', ids)).toBeNull();
    expect(isProtectedUser([o1, user('o2', 'r-uuid-owner', 'suspended')], o1, 'x', ids)).toBe('lastOwner');
  });
});
