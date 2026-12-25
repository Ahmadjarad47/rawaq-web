import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextRequest } from '../../data/http/testing';
import { authInterceptor } from './auth.interceptor';
import { HARD_NAVIGATE } from './hard-navigate';
import { TokenStore } from './token-store';

const unauthorized = { status: 401, statusText: 'Unauthorized' };

describe('authInterceptor', () => {
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let tokens: TokenStore;
  const navigate = vi.fn();
  const hardNavigate = vi.fn();
  const router: { navigate: typeof navigate; url?: string } = { navigate };
  beforeEach(() => {
    navigate.mockReset();
    hardNavigate.mockReset();
    router.url = undefined;
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: router },
        { provide: HARD_NAVIGATE, useValue: hardNavigate },
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
    tokens = TestBed.inject(TokenStore);
  });

  it('adds Bearer to API calls but not to login, public or foreign urls', () => {
    tokens.set('tok');
    http.get('/api/v1/orders').subscribe();
    expect(ctrl.expectOne('/api/v1/orders').request.headers.get('Authorization')).toBe('Bearer tok');
    http.post('/api/v1/auth/login', {}).subscribe();
    expect(ctrl.expectOne('/api/v1/auth/login').request.headers.has('Authorization')).toBe(false);
    http.get('/api/v1/public/catalog').subscribe();
    expect(ctrl.expectOne('/api/v1/public/catalog').request.headers.has('Authorization')).toBe(false);
    http.get('/other/thing').subscribe();
    expect(ctrl.expectOne('/other/thing').request.headers.has('Authorization')).toBe(false);
  });

  it('never sends the token to a foreign origin, even when its path contains /api/v1/', () => {
    tokens.set('tok');
    http.get('https://evil.example.com/api/v1/orders').subscribe();
    expect(ctrl.expectOne('https://evil.example.com/api/v1/orders').request.headers.has('Authorization')).toBe(false);
    http.get('//evil.example.com/api/v1/orders').subscribe();
    expect(ctrl.expectOne('//evil.example.com/api/v1/orders').request.headers.has('Authorization')).toBe(false);
    http.get(location.origin + '/api/v1/orders').subscribe();
    expect(ctrl.expectOne(location.origin + '/api/v1/orders').request.headers.get('Authorization')).toBe('Bearer tok');
  });

  it('on 401 does ONE refresh for concurrent calls, then retries each once', async () => {
    tokens.set('old');
    const results: string[] = [];
    http.get('/api/v1/a').subscribe((r) => results.push('a:' + r));
    http.get('/api/v1/b').subscribe((r) => results.push('b:' + r));
    ctrl.expectOne('/api/v1/a').flush({}, unauthorized);
    ctrl.expectOne('/api/v1/b').flush({}, unauthorized);

    const refresh = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh');
    expect(refresh.request.method).toBe('POST');
    expect(refresh.request.withCredentials).toBe(true);
    expect(refresh.request.headers.has('Authorization')).toBe(false);
    refresh.flush({ accessToken: 'new' });

    const a2 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/a');
    const b2 = await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/b');
    expect(a2.request.headers.get('Authorization')).toBe('Bearer new');
    a2.flush('A');
    b2.flush('B');
    expect(results.sort()).toEqual(['a:A', 'b:B']);
    expect(tokens.token()).toBe('new');
    ctrl.verify(); // no second refresh was issued
  });

  it('on refresh failure clears the token, reloads at /admin/login (drops every cached store) and surfaces the 401', async () => {
    tokens.set('old');
    let status = 0;
    http.get('/api/v1/a').subscribe({ error: (e) => (status = e.status) });
    ctrl.expectOne('/api/v1/a').flush({}, unauthorized);
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush({}, unauthorized);
    await vi.waitFor(() => expect(status).toBe(401));
    expect(tokens.token()).toBeNull();
    expect(hardNavigate).toHaveBeenCalledWith('/admin/login');
  });

  it('a technician whose refresh fails goes back to the technician sign-in', async () => {
    router.url = '/tech/jobs/j1';
    tokens.set('old');
    http.get('/api/v1/a').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/a').flush({}, unauthorized);
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush({}, unauthorized);
    await vi.waitFor(() => expect(hardNavigate).toHaveBeenCalledWith('/tech/login?returnUrl=%2Ftech%2Fjobs%2Fj1'));
  });

  it('a refresh that fails for lack of network keeps the session', async () => {
    tokens.set('old');
    let status = -1;
    http.get('/api/v1/a').subscribe({ error: (e) => (status = e.status) });
    ctrl.expectOne('/api/v1/a').flush({}, unauthorized);
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).error(new ProgressEvent('error'), { status: 0 });
    await vi.waitFor(() => expect(status).toBe(401));
    expect(tokens.token()).toBe('old');
    expect(hardNavigate).not.toHaveBeenCalled();
  });

  it('retries only once: a second 401 is not refreshed again', async () => {
    tokens.set('old');
    let status = 0;
    http.get('/api/v1/a').subscribe({ error: (e) => (status = e.status) });
    ctrl.expectOne('/api/v1/a').flush({}, unauthorized);
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/auth/refresh')).flush({ accessToken: 'new' });
    (await nextRequest(ctrl, (r) => r.urlWithParams === '/api/v1/a')).flush({}, unauthorized);
    await vi.waitFor(() => expect(status).toBe(401));
    ctrl.verify();
  });

  it('403 Auth.PasswordChangeRequired sends the user to /admin/change-password (no refresh) and surfaces the error', () => {
    tokens.set('tok');
    let status = 0;
    http.get('/api/v1/orders').subscribe({ error: (e) => (status = e.status) });
    ctrl.expectOne('/api/v1/orders').flush({ code: 'Auth.PasswordChangeRequired', title: 'x' }, { status: 403, statusText: 'Forbidden' });
    expect(status).toBe(403);
    expect(navigate).toHaveBeenCalledWith(['/admin/change-password']);
    ctrl.verify(); // not treated as an expired token
  });

  it('403 Auth.MfaSetupRequired sends the user to /admin/two-step', () => {
    tokens.set('tok');
    http.get('/api/v1/orders').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/orders').flush({ code: 'Auth.MfaSetupRequired' }, { status: 403, statusText: 'Forbidden' });
    expect(navigate).toHaveBeenCalledWith(['/admin/two-step']);
    ctrl.verify();
  });

  it('any other 403 is just an error: no redirect', () => {
    tokens.set('tok');
    http.get('/api/v1/orders').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/orders').flush({ code: 'Auth.Forbidden' }, { status: 403, statusText: 'Forbidden' });
    expect(navigate).not.toHaveBeenCalled();
  });
});
