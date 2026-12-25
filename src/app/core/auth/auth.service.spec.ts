import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideIdentityHttp } from '../../data/http/identity.providers';
import { MeDto } from '../../data/http/identity.mapper';
import { nextRequest } from '../../data/http/testing';
import { AuthService, HARD_NAVIGATE } from './auth.service';
import { CHANGE_PASSWORD_URL, LOGIN_URL, TWO_STEP_URL, authGuard, signedInGuard } from './auth.guard';
import { TokenStore } from './token-store';

const me = (over: Partial<MeDto> = {}): MeDto => ({
  id: 'u1', name: 'مالك', nameEn: 'Owner', email: 'owner@rawaq.example', phone: '+965 5000 0000', avatarColor: '#1C1C1A', status: 'active',
  role: { id: 'r-owner', code: 'owner', name: 'مالك', nameEn: 'Owner', color: '#000000', system: true },
  permissions: ['dashboard.view', 'users.view', 'users.approve'], mustChangePassword: false, mfaEnabled: false, sessionId: 's1', ...over,
});
const signIn = (m: MeDto = me()) => ({ accessToken: 'tok-1', expiresIn: 900, user: m });

describe('AuthService (http mode)', () => {
  let auth: AuthService;
  let ctrl: HttpTestingController;
  let tokens: TokenStore;
  const hardNavigate = vi.fn();

  beforeEach(() => {
    hardNavigate.mockReset();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideIdentityHttp(), { provide: HARD_NAVIGATE, useValue: hardNavigate }] });
    auth = TestBed.inject(AuthService);
    ctrl = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenStore);
  });

  it('starts logged out: no u-owner auto-login', () => {
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.currentUser()).toBeUndefined();
    expect(auth.can('dashboard.view')).toBe(false);
  });

  it('login posts the credentials, keeps the token in memory and exposes the server permissions', async () => {
    const p = auth.login('  owner@rawaq.example ', 'Rawaq#Dev2026');
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/auth/login');
    expect(req.request.body).toEqual({ email: 'owner@rawaq.example', password: 'Rawaq#Dev2026' });
    req.flush(signIn());
    const r = await p;
    expect(r.ok).toBe(true);
    expect(tokens.token()).toBe('tok-1');
    expect(auth.isLoggedIn()).toBe(true);
    expect(auth.currentUser()?.name).toBe('مالك');
    expect(auth.currentRole()?.system).toBe(true);
    expect(auth.currentSessionId()).toBe('s1');
    expect(auth.can('users.approve')).toBe(true);
    expect(auth.can('orders.delete')).toBe(false); // not in the server list, even for an owner role: the list is the truth
    expect(auth.mustChangePassword()).toBe(false);
    expect(localStorage.getItem('rawaq:v1:auth-user')).toBeNull();
  });

  it.each([
    [401, 'Auth.InvalidCredentials', 'invalid'],
    [401, 'Auth.MfaRequired', 'code'],
    [401, 'Auth.MfaInvalid', 'badCode'],
    [403, 'Auth.AccountLocked', 'locked'],
    [403, 'Auth.AccountSuspended', 'suspended'],
    [429, 'RateLimit.Exceeded', 'rate'],
    [500, 'Server.Boom', 'error'],
  ])('login failure %i %s -> %s', async (status, code, reason) => {
    const p = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush({ title: 't', detail: 'd', code, status }, { status, statusText: 'x' });
    expect(await p).toEqual({ ok: false, reason });
    expect(auth.isLoggedIn()).toBe(false);
    expect(tokens.token()).toBeNull();
  });

  it('init() restores the session with a silent POST /auth/refresh (cookie, no body) once', async () => {
    const a = auth.init();
    const b = auth.init();
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/auth/refresh');
    expect(req.request.body).toBeNull();
    expect(req.request.withCredentials).toBe(true);
    req.flush(signIn());
    await Promise.all([a, b]);
    expect(auth.isLoggedIn()).toBe(true);
    expect(tokens.token()).toBe('tok-1');
    await auth.init();
    ctrl.expectNone('/api/v1/auth/refresh'); // memoised
  });

  it('init() without a valid cookie leaves the user logged out', async () => {
    const p = auth.init();
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush({ title: 't', detail: '', code: 'Auth.RefreshInvalid', status: 401 }, { status: 401, statusText: 'Unauthorized' });
    await p;
    expect(auth.isLoggedIn()).toBe(false);
    expect(tokens.token()).toBeNull();
  });

  it('logout calls POST /auth/logout and drops token and identity', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    const p = auth.logout();
    const req = await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/auth/logout');
    req.flush(null, { status: 204, statusText: 'No Content' });
    await p;
    expect(tokens.token()).toBeNull();
    expect(auth.isLoggedIn()).toBe(false);
    expect(auth.can('dashboard.view')).toBe(false);
    expect(hardNavigate).toHaveBeenCalledWith('/admin/login'); // full reload drops every in-memory store
  });

  it('expireSession (revoked) reloads to the login page', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    auth.expireSession();
    expect(auth.isLoggedIn()).toBe(false);
    expect(hardNavigate).toHaveBeenCalledWith('/admin/login?reason=revoked');
  });

  it('logout stays signed in when the server cannot end the session (the refresh cookie would sign the next person in)', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    const p = auth.logout();
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/logout')).flush({}, { status: 500, statusText: 'x' });
    expect(await p).toBe(false);
    expect(auth.isLoggedIn()).toBe(true);
    expect(hardNavigate).not.toHaveBeenCalled();
  });

  it('logout offline stays signed in too', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    const p = auth.logout('/tech/login');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/logout')).error(new ProgressEvent('error'), { status: 0 });
    expect(await p).toBe(false);
    expect(auth.isLoggedIn()).toBe(true);
  });

  it('logout signs out locally when the server says there is no session (401) and reloads at the given page', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    const p = auth.logout('/tech/login');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/logout')).flush({}, { status: 401, statusText: 'x' });
    expect(await p).toBe(true);
    expect(auth.isLoggedIn()).toBe(false);
    expect(hardNavigate).toHaveBeenCalledWith('/tech/login');
  });

  it('the server\'s session-revoked event for our own sign-out does not show "your session was ended"', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    const p = auth.logout();
    const req = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/logout');
    auth.expireSession(); // the live stream delivers session-revoked before the POST answers
    req.flush(null, { status: 204, statusText: 'No Content' });
    await p;
    expect(hardNavigate).toHaveBeenCalledTimes(1);
    expect(hardNavigate).toHaveBeenCalledWith('/admin/login');
  });

  it('logout calls the server even when no access token is held (the cookie is the session)', async () => {
    const p = auth.logout();
    (await nextRequest(ctrl, (r) => r.method === 'POST' && r.urlWithParams === '/api/v1/auth/logout')).flush(null, { status: 204, statusText: 'No Content' });
    expect(await p).toBe(true);
  });

  it('losing the access token (failed refresh) logs the user out without touching me()', async () => {
    const l = auth.login('a@b.co', 'x');
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
    await l;
    tokens.clear();
    expect(auth.isLoggedIn()).toBe(false);
  });

  it('login sends the code of the authenticator app as the second step', async () => {
    const p = auth.login('a@b.co', 'x', '123456');
    const req = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login');
    expect(req.request.body).toEqual({ email: 'a@b.co', password: 'x', code: '123456' });
    req.flush(signIn());
    expect((await p).ok).toBe(true);
  });

  it('an account that must link an authenticator app is held at the two-step screen until it is linked', async () => {
    const run = <T>(fn: () => T): T => runInInjectionContext(TestBed.inject(EnvironmentInjector), fn);
    const p = run(() => authGuard({} as never, [] as never));
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush(signIn(me({ mfaMandatory: true })));
    expect(TestBed.inject(Router).serializeUrl((await p) as UrlTree)).toBe(TWO_STEP_URL);
    expect(auth.mustSetupMfa()).toBe(true);

    const r = auth.reloadMe();
    (await nextRequest(ctrl, (q) => q.urlWithParams === '/api/v1/auth/me')).flush(me({ mfaMandatory: true, mfaEnabled: true }));
    await r;
    expect(await run(() => authGuard({} as never, [] as never))).toBe(true);
  });

  describe('mustChangePassword', () => {
    const flagged = () => me({ mustChangePassword: true });
    const run = <T>(fn: () => T): T => runInInjectionContext(TestBed.inject(EnvironmentInjector), fn);
    const path = (r: unknown): string => TestBed.inject(Router).serializeUrl(r as UrlTree);

    it('the guards send a flagged account to the change-password screen before anything else', async () => {
      const p = run(() => authGuard({} as never, [] as never));
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush(signIn(flagged()));
      const target = await p;
      expect(auth.mustChangePassword()).toBe(true);
      expect(path(target)).toBe(CHANGE_PASSWORD_URL);
      // the change-password screen itself stays reachable
      expect(await run(() => signedInGuard({} as never, [] as never))).toBe(true);
    });

    it('a normal account passes the guard; anonymous goes to login', async () => {
      const anon = run(() => authGuard({} as never, [] as never));
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush({ title: '', detail: '', code: 'Auth.RefreshInvalid', status: 401 }, { status: 401, statusText: 'x' });
      expect(path(await anon)).toBe(LOGIN_URL);
      expect(path(await run(() => signedInGuard({} as never, [] as never)))).toBe(LOGIN_URL);

      const l = auth.login('a@b.co', 'x');
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn());
      await l;
      expect(await run(() => authGuard({} as never, [] as never))).toBe(true);
    });

    it('changePassword posts both passwords, then re-reads /auth/me so the flag clears', async () => {
      const l = auth.login('a@b.co', 'x');
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn(flagged()));
      await l;
      expect(auth.mustChangePassword()).toBe(true);
      const p = auth.changePassword('Old#Pass1', 'N3w!Passw0rd2026');
      const req = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/change-password');
      expect(req.request.body).toEqual({ currentPassword: 'Old#Pass1', newPassword: 'N3w!Passw0rd2026' });
      req.flush(null, { status: 204, statusText: 'No Content' });
      (await nextRequest(ctrl, (r) => r.method === 'GET' && r.urlWithParams === '/api/v1/auth/me')).flush(me());
      expect(await p).toEqual({ ok: true });
      expect(auth.mustChangePassword()).toBe(false);
    });

    it('changePassword maps API errors to i18n keys and failed rules', async () => {
      const l = auth.login('a@b.co', 'x');
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/login')).flush(signIn(flagged()));
      await l;
      const p = auth.changePassword('Old#Pass1', 'weak');
      (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/change-password')).flush(
        { title: 't', detail: 'd', code: 'User.WeakPassword', status: 400, failedRules: ['length', 'upper'] }, { status: 400, statusText: 'Bad Request' });
      expect(await p).toEqual({ ok: false, key: 'idn.err.weak', rules: ['length', 'upper'] });
      expect(auth.mustChangePassword()).toBe(true);
    });
  });
});
