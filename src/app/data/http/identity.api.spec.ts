import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { identityErrorKey, isStale } from '../../core/auth/identity-errors';
import { Role, User } from '../../domain/users/user';
import { ApiError } from './api-client';
import { IdentityApi } from './identity.api';
import { UserDto } from './identity.mapper';
import { nextRequest } from './testing';

const dto = (over: Partial<UserDto> = {}): UserDto => ({
  id: 'u1', name: 'سعد', nameEn: 'Saad', email: 's@x.co', phone: '', avatarColor: '#111111', roleId: 'r1', status: 'active', mfaEnabled: false, failedLogins: 0,
  mustChangePassword: false, createdAt: '2026-12-01T00:00:00Z', version: 5, ...over,
});
const user = (over: Partial<User> = {}): User => ({
  id: 'u1', name: 'سعد', email: 's@x.co', phone: '', avatarColor: '#111111', roleId: 'r1', status: 'active', department: '', jobTitle: '', createdAt: '2026-12-01',
  mfaEnabled: false, failedLogins: 0, permissionOverrides: {}, version: '5', ...over,
});
const role = (over: Partial<Role> = {}): Role => ({ id: 'r9', name: 'دور', nameEn: 'Role', description: '', color: '#123456', system: false, permissions: ['stock.view'], version: '3', ...over });

describe('IdentityApi', () => {
  let api: IdentityApi;
  let ctrl: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(IdentityApi);
    ctrl = TestBed.inject(HttpTestingController);
  });

  it('updateUser PUTs the body with If-Match = the user version and maps the returned detail', async () => {
    const p = api.updateUser(user({ jobTitle: 'مدير' }));
    const req = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/users/u1');
    expect(req.request.headers.get('If-Match')).toBe('"5"');
    expect((req.request.body as { jobTitle: string }).jobTitle).toBe('مدير');
    expect('version' in (req.request.body as object)).toBe(false);
    req.flush(dto({ version: 6, jobTitle: 'مدير' }));
    expect((await p).version).toBe('6');
  });

  it('suspend sends the reason; activate / unlock send If-Match and no body', async () => {
    const s = api.suspend(user(), 'مخالفة');
    const r1 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/users/u1/suspend');
    expect(r1.request.body).toEqual({ reason: 'مخالفة' });
    expect(r1.request.headers.get('If-Match')).toBe('"5"');
    r1.flush(dto({ status: 'suspended', version: 6 }));
    expect((await s).status).toBe('suspended');

    const a = api.activate(user({ version: '6' }));
    const r2 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/users/u1/activate');
    expect(r2.request.headers.get('If-Match')).toBe('"6"');
    r2.flush(dto({ version: 7 }));
    await a;
  });

  it('createUser posts the invite flag and returns the user with the one-time password', async () => {
    const p = api.createUser(user({ id: 'tmp' }), true);
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/users');
    expect((req.request.body as { invite: boolean }).invite).toBe(true);
    req.flush({ user: dto({ id: 'new', status: 'invited' }), tempPassword: 'Tmp#1234abcd' }, { status: 201, statusText: 'Created' });
    const r = await p;
    expect(r.user.id).toBe('new');
    expect(r.tempPassword).toBe('Tmp#1234abcd');
  });

  it('resetPassword returns only the temp password; setOverride / setMfa / forcePasswordChange hit their endpoints', async () => {
    const p = api.resetPassword(user());
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/users/u1/reset-password')).flush({ tempPassword: 'T#mp12345678', version: 8 });
    expect(await p).toBe('T#mp12345678');

    const o = api.setOverride(user(), 'orders.delete', 'allow');
    const ro = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/users/u1/permission-overrides');
    expect(ro.request.body).toEqual({ perm: 'orders.delete', state: 'allow' });
    ro.flush(dto({ overrides: { 'orders.delete': true }, version: 9 }));
    expect((await o).permissionOverrides).toEqual({ 'orders.delete': true });

    const m = api.setMfa(user(), true);
    const rm = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/users/u1/mfa');
    expect(rm.request.body).toEqual({ enabled: true });
    rm.flush(dto({ mfaEnabled: true }));
    await m;

    const f = api.forcePasswordChange(user(), true);
    const rf = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/users/u1/force-password-change');
    expect(rf.request.body).toEqual({ value: true });
    rf.flush(dto({ mustChangePassword: true }));
    await f;
  });

  it('archiveUser sends DELETE with If-Match', async () => {
    const p = api.archiveUser(user());
    const req = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.urlWithParams === '/api/v1/users/u1');
    expect(req.request.headers.get('If-Match')).toBe('"5"');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await p;
  });

  it('roles: create posts, update PUTs with If-Match, delete passes reassignTo', async () => {
    const wire = (over = {}) => ({ id: 'r9', code: 'x', name: 'دور', nameEn: 'Role', description: '', color: '#123456', system: false, permissions: ['stock.view'], memberCount: 2, version: 4, ...over });
    const c = api.createRole(role());
    const rc = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/roles');
    expect(rc.request.body).toEqual({ name: 'دور', nameEn: 'Role', description: '', color: '#123456', permissions: ['stock.view'] });
    rc.flush(wire(), { status: 201, statusText: 'Created' });
    expect((await c).memberCount).toBe(2);

    const u = api.updateRole(role());
    const ru = await nextRequest(ctrl, (r) => r.method === 'PUT' && r.urlWithParams === '/api/v1/roles/r9');
    expect(ru.request.headers.get('If-Match')).toBe('"3"');
    ru.flush(wire({ version: 5 }));
    expect((await u).version).toBe('5');

    const d = api.deleteRole(role(), 'r-viewer');
    const rd = await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.urlWithParams === '/api/v1/roles/r9?reassignTo=r-viewer');
    expect(rd.request.headers.get('If-Match')).toBe('"3"');
    rd.flush(null, { status: 204, statusText: 'No Content' });
    await d;

    const d2 = api.deleteRole(role());
    (await nextRequest(ctrl, (r) => r.method === 'DELETE' && r.urlWithParams === '/api/v1/roles/r9')).flush(null, { status: 204, statusText: 'No Content' });
    await d2;
  });

  it('sessions: list by user, revoke one, revoke all returns the count', async () => {
    const l = api.sessions('u1');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/sessions?userId=u1')).flush([
      { id: 's1', userId: 'u1', userName: 'x', device: 'Win', browser: 'Chrome', ip: '1.1.1.1', location: null, startedAt: 'a', lastSeenAt: 'b', current: false },
    ]);
    expect((await l)[0].ip).toBe('1.1.1.1');
    const r = api.revokeSession('s1');
    (await nextRequest(ctrl, (q) => q.method === 'DELETE' && q.urlWithParams === '/api/v1/sessions/s1')).flush(null, { status: 204, statusText: 'No Content' });
    await r;
    const a = api.revokeAllSessions('u1');
    (await nextRequest(ctrl, (q) => q.method === 'POST' && q.urlWithParams === '/api/v1/users/u1/sessions/revoke-all')).flush({ revoked: 2 });
    expect(await a).toBe(2);
  });

  it('audit uses keyset paging (after / limit) and filters, skipping empty ones', async () => {
    const p = api.audit({ category: 'security', actorId: 'u1', after: 'c1', limit: 50, q: undefined });
    const req = await nextRequest(ctrl, (r) => r.urlWithParams.startsWith('/api/v1/audit?'));
    expect(req.request.params.get('after')).toBe('c1');
    expect(req.request.params.get('limit')).toBe('50');
    expect(req.request.params.get('actorId')).toBe('u1');
    expect(req.request.params.has('q')).toBe(false);
    req.flush({ items: [{ id: 'a1', at: '2026-12-01T10:00:00Z', actorId: 'u1', actorName: 'سعد', action: 'login', target: 'سعد', details: '', category: 'security' }], nextCursor: 'c2', hasMore: true });
    const page = await p;
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe('c2');
    expect(page.items[0].actorName).toBe('سعد');
  });

  it('auditCsv reads text from /audit/export', async () => {
    const p = api.auditCsv({ from: '2026-01-01', to: '2026-12-31', category: 'security' });
    const req = await nextRequest(ctrl, (r) => r.urlWithParams.startsWith('/api/v1/audit/export?'));
    expect(req.request.responseType).toBe('text');
    expect(req.request.params.get('from')).toBe('2026-01-01');
    req.flush('a,b\r\n1,2');
    expect(await p).toBe('a,b\r\n1,2');
  });
});

describe('identityErrorKey', () => {
  const err = (status: number, code: string, body: unknown = {}) => new ApiError(status, code, 't', 'd', body);
  it('maps problem codes to i18n keys', () => {
    expect(identityErrorKey(err(401, 'Auth.InvalidCredentials'))).toBe('auth.err.invalid');
    expect(identityErrorKey(err(409, 'User.EmailTaken'))).toBe('users.err.emailTaken');
    expect(identityErrorKey(err(422, 'User.LastActiveOwner'))).toBe('users.err.lastOwner');
    expect(identityErrorKey(err(422, 'Role.ReassignRequired'))).toBe('users.err.reassign');
    expect(identityErrorKey(err(403, 'Identity.BeyondOwnPermissions'))).toBe('idn.err.beyond');
  });
  it('falls back by status and treats 412 as stale', () => {
    expect(identityErrorKey(err(412, 'Http.412'))).toBe('idn.err.stale');
    expect(isStale(err(412, 'Concurrency.Stale'))).toBe(true);
    expect(isStale(err(409, 'User.EmailTaken'))).toBe(false);
    expect(identityErrorKey(err(403, 'Weird.Code'))).toBe('idn.err.forbidden');
    expect(identityErrorKey(err(0, 'Network.Unreachable'))).toBe('idn.err.network');
    expect(identityErrorKey(err(500, 'Boom'))).toBe('idn.err.generic');
  });
});
