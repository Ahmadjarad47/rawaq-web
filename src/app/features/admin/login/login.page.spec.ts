import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Toast } from '../../../core/toast.service';
import { AuthService, LoginResult } from '../../../core/auth/auth.service';
import { RolesStore, UsersStore } from '../../../core/auth/users.stores';
import { MESSAGES } from '../../../core/auth/auth.i18n';
import { I18n } from '../../../core/i18n/i18n.service';
import TechLoginPage from '../../tech/login/tech-login.page';
import LoginPage from './login.page';

/** the second step of the sign-in, on the admin and the technician screens */
describe.each([['admin', LoginPage], ['technician', TechLoginPage]] as const)('two-step sign-in on the %s login', (_name, page) => {
  const login = vi.fn<(e: string, p: string, c?: string) => Promise<LoginResult>>();
  let fixture: ComponentFixture<unknown>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const inputs = (): HTMLInputElement[] => [...el().querySelectorAll('input')];
  const type = (i: number, v: string): void => { const x = inputs()[i]; x.value = v; x.dispatchEvent(new Event('input')); };
  const submit = async (): Promise<void> => { el().querySelector('form')!.dispatchEvent(new Event('submit')); await fixture.whenStable(); fixture.detectChanges(); };

  beforeEach(async () => {
    login.mockReset();
    const auth = { init: () => Promise.resolve(), isLoggedIn: signal(false), mustChangePassword: signal(false), mustSetupMfa: signal(false), can: () => false, login };
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: Toast, useValue: { show: () => undefined } }, { provide: AuthService, useValue: auth }, { provide: UsersStore, useValue: { items: signal([]) } }, { provide: RolesStore, useValue: { byId: () => undefined } }] });
    TestBed.inject(I18n).add(MESSAGES);
    fixture = TestBed.createComponent(page as never);
    fixture.detectChanges();
    login.mockResolvedValue({ ok: false, reason: 'code' });
    type(0, 'o@x.co'); type(1, 'pw');
    await submit();
  });

  it('asks for the code after a right password and sends it with the same credentials', async () => {
    expect(login).toHaveBeenLastCalledWith('o@x.co', 'pw', undefined);
    expect(inputs().map((i) => i.autocomplete)).toEqual(['one-time-code']);
    expect(el().querySelector('[role=alert]')).toBeNull(); // being asked is not an error
    login.mockResolvedValue({ ok: false, reason: 'badCode' });
    type(0, ' 123456 ');
    await submit();
    expect(login).toHaveBeenLastCalledWith('o@x.co', 'pw', '123456');
    expect(inputs().length).toBe(1); // a wrong code stays on the code step
    expect(el().querySelector('[role=alert]')).not.toBeNull();
  });

  it('goes back to the password when the credentials stop being accepted (the account was locked)', async () => {
    login.mockResolvedValue({ ok: false, reason: 'invalid' });
    type(0, '123456');
    await submit();
    expect(inputs().length).toBe(2);
  });
});
