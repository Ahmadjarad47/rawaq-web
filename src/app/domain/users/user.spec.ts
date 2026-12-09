import {
  ALL_PERMS, PERM_ACTIONS, PERM_MODULES, Role, User, can, effectivePermissions, filterAudit, filterUsers, generateTempPassword, initialsOf, isEmailTaken,
  isProtectedUser, isValidEmail, overrideOf, setOverride, sortUsers, usersCsv, validatePassword,
} from './user';

const role = (o: Partial<Role> = {}): Role => ({ id: 'sales', name: 'مبيعات', nameEn: 'Sales', description: '', color: '#000', system: false, permissions: ['orders.view', 'orders.edit'], ...o });
const user = (o: Partial<User> = {}): User => ({
  id: 'u1', name: 'أحمد', email: 'a@x.com', phone: '+965 9000 1111', avatarColor: '#000', roleId: 'sales', status: 'active', department: 'المبيعات', jobTitle: 'مندوب',
  createdAt: '2026-01-01', mfaEnabled: false, failedLogins: 0, permissionOverrides: {}, ...o,
});

describe('permissions', () => {
  it('builds modules x actions keys', () => {
    expect(ALL_PERMS.length).toBe(PERM_MODULES.length * PERM_ACTIONS.length);
    expect(ALL_PERMS).toContain('users.approve');
  });
  it('applies overrides on top of the role', () => {
    const eff = effectivePermissions(user({ permissionOverrides: { 'orders.edit': false, 'orders.delete': true } }), role());
    expect([...eff].sort()).toEqual(['orders.delete', 'orders.view']);
  });
  it('can() is false without user or role', () => {
    expect(can(null, [role()], 'orders.view')).toBe(false);
    expect(can(user({ roleId: 'zzz' }), [role()], 'orders.view')).toBe(false);
    expect(can(user(), [role()], 'orders.view')).toBe(true);
    expect(can(user({ permissionOverrides: { 'orders.view': false } }), [role()], 'orders.view')).toBe(false);
  });
  it('setOverride / overrideOf round trip', () => {
    let o = setOverride({}, 'orders.edit', 'deny');
    expect(overrideOf({ permissionOverrides: o }, 'orders.edit')).toBe('deny');
    o = setOverride(o, 'orders.edit', 'allow');
    expect(overrideOf({ permissionOverrides: o }, 'orders.edit')).toBe('allow');
    o = setOverride(o, 'orders.edit', 'inherit');
    expect(o).toEqual({});
  });
});

describe('password policy', () => {
  it('reports failing rules', () => {
    expect(validatePassword('abc')).toEqual(['length', 'upper', 'digit', 'symbol']);
    expect(validatePassword('Abcdef1!')).toEqual([]);
  });
  it('generated temp passwords satisfy the policy', () => {
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 20; i++) expect(validatePassword(generateTempPassword(rnd))).toEqual([]);
  });
});

describe('validation and protection', () => {
  it('validates email and uniqueness', () => {
    expect(isValidEmail('a@b.co')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isEmailTaken([user()], ' A@X.com ')).toBe(true);
    expect(isEmailTaken([user()], 'a@x.com', 'u1')).toBe(false);
  });
  it('protects self and the last owner', () => {
    const owner = user({ id: 'o1', roleId: 'owner' });
    const owner2 = user({ id: 'o2', roleId: 'owner' });
    expect(isProtectedUser([owner, user()], owner, 'o1')).toBe('self');
    expect(isProtectedUser([owner, user()], owner, 'u1')).toBe('lastOwner');
    expect(isProtectedUser([owner, owner2], owner, 'o2')).toBeNull();
  });
});

describe('filter / sort / csv', () => {
  const a = user({ id: 'a', name: 'سالم', roleId: 'owner', lastLoginAt: '2026-03-01T10:00:00Z' });
  const b = user({ id: 'b', name: 'أحمد', email: 'b@x.com', status: 'suspended', department: 'المصنع' });
  const roles = [role({ id: 'owner', name: 'مالك' }), role()];
  it('filters by text, role, status, department', () => {
    expect(filterUsers([a, b], { q: 'b@x' }).map((u) => u.id)).toEqual(['b']);
    expect(filterUsers([a, b], { roleId: 'owner' }).map((u) => u.id)).toEqual(['a']);
    expect(filterUsers([a, b], { status: 'suspended' }).map((u) => u.id)).toEqual(['b']);
    expect(filterUsers([a, b], { department: 'المصنع' }).map((u) => u.id)).toEqual(['b']);
    expect(filterUsers([a, b], { q: '9000 1111' }).length).toBe(2);
  });
  it('sorts', () => {
    expect(sortUsers([a, b], 'name', 'asc').map((u) => u.id)).toEqual(['b', 'a']);
    expect(sortUsers([a, b], 'name', 'desc').map((u) => u.id)).toEqual(['a', 'b']);
    expect(sortUsers([b, a], 'lastLogin', 'desc').map((u) => u.id)).toEqual(['a', 'b']);
    expect(sortUsers([a, b], 'role', 'asc', roles).map((u) => u.id)).toEqual(['a', 'b']);
  });
  it('exports csv with BOM, header and escaped quotes', () => {
    const out = usersCsv([user({ name: 'He said "hi"' })], [role()], ['n']);
    expect(out.startsWith('﻿"n"\r\n')).toBe(true);
    expect(out).toContain('"He said ""hi"""');
    expect(out).toContain('"مبيعات"');
  });
  it('neutralises spreadsheet formulas in csv cells', () => {
    const out = usersCsv([user({ name: '=1+1', phone: '+96550000000' })], [role()], ['n']);
    expect(out).toContain(`"'=1+1"`);
    expect(out).toContain(`"'+96550000000"`);
  });
  it('filters audit by actor, date range and sorts newest first', () => {
    const e = (id: string, at: string, actorId = 'u1') => ({ id, at, actorId, action: 'login', target: 't', details: '' });
    const list = [e('1', '2026-01-01T08:00:00Z'), e('2', '2026-02-01T08:00:00Z'), e('3', '2026-03-01T08:00:00Z', 'u2')];
    expect(filterAudit(list, { from: '2026-01-15' }).map((x) => x.id)).toEqual(['3', '2']);
    expect(filterAudit(list, { actorId: 'u1', to: '2026-01-31' }).map((x) => x.id)).toEqual(['1']);
  });
  it('initials', () => {
    expect(initialsOf('أحمد العجمي')).toBe('أع');
    expect(initialsOf('Sara')).toBe('S');
    expect(initialsOf('  ')).toBe('?');
  });
});
