import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { TechMe } from '../../domain/tech/tech';
import { TechData } from './data/tech-data';
import { safeReturn, techGuard } from './tech.guard';

const me: TechMe = {
  id: 'u1', name: 'بدر', email: 'b@x', today: '2026-12-14', teams: [], can: { editJobs: true, viewVisits: true, editVisits: true }, signature: { delivery: false, installation: false },
};

function run(loggedIn: boolean, cached: TechMe | null, url = '/tech/jobs/j1') {
  const data = { me: signal<TechMe | null>(null), cachedMe: vi.fn(async () => cached), bindTo: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { init: async () => undefined, isLoggedIn: () => loggedIn, currentUser: () => (loggedIn ? { id: 'u1' } : undefined) } },
      { provide: TechData, useValue: data },
    ],
  });
  const result = TestBed.runInInjectionContext(() => techGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)) as Promise<boolean | UrlTree>;
  return { result, data };
}

describe('techGuard (spec 17 R14)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lets a signed-in user in, after binding the phone data to them', async () => {
    const { result, data } = run(true, null);
    expect(await result).toBe(true);
    expect(data.bindTo).toHaveBeenCalledWith('u1');
  });

  it('sends a stranger to the technician sign-in with the address of the QR to come back to', async () => {
    const tree = (await run(false, me).result) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(tree)).toBe('/tech/login?returnUrl=%2Ftech%2Fjobs%2Fj1');
  });

  it('opens on the saved identity when the phone is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const { result, data } = run(false, me);
    expect(await result).toBe(true);
    expect(data.me()).toEqual(me);
  });

  it('still asks to sign in offline when this phone never signed in', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await run(false, null).result).toBeInstanceOf(UrlTree);
  });

  it('follows a return address only inside the technician app', () => {
    expect(safeReturn('/tech/jobs/1')).toBe('/tech/jobs/1');
    expect(safeReturn('/admin/users')).toBe('/tech');
    expect(safeReturn('https://evil.example/tech')).toBe('/tech');
    expect(safeReturn('/tech//evil.example')).toBe('/tech');
    expect(safeReturn('/tech/login?returnUrl=x')).toBe('/tech');
    expect(safeReturn(null)).toBe('/tech');
  });
});
