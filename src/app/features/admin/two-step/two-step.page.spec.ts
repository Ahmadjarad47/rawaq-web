import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { Toast } from '../../../core/toast.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MeDto } from '../../../data/http/identity.mapper';
import { provideIdentityHttp } from '../../../data/http/identity.providers';
import { nextRequest } from '../../../data/http/testing';
import TwoStepPage from './two-step.page';

const me = (over: Partial<MeDto> = {}): MeDto => ({
  id: 'u1', name: 'مالك', nameEn: 'Owner', email: 'o@x.co', phone: '', avatarColor: '#1C1C1A', status: 'active',
  role: { id: 'r', code: 'owner', name: 'مالك', nameEn: 'Owner', color: '#000000', system: true },
  permissions: ['dashboard.view'], mustChangePassword: false, mfaEnabled: false, mfaMandatory: true, sessionId: 's1', ...over,
});
const CODES = ['AAAAA-BBBBB', 'CCCCC-DDDDD'];

describe('TwoStepPage', () => {
  let ctrl: HttpTestingController;
  let fixture: ComponentFixture<TwoStepPage>;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => { await fixture.whenStable(); fixture.detectChanges(); };

  async function open(m: MeDto): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), { provide: Toast, useValue: { show: () => undefined } }, provideIdentityHttp()] });
    ctrl = TestBed.inject(HttpTestingController);
    const l = TestBed.inject(AuthService).login('o@x.co', 'pw');
    (await nextRequest(ctrl, (r) => r.url.endsWith('/auth/login'))).flush({ accessToken: 't', expiresIn: 900, user: m });
    await l;
    fixture = TestBed.createComponent(TwoStepPage);
    fixture.detectChanges();
  }
  function type(i: number, value: string): void {
    const input = el().querySelectorAll('input')[i];
    input.value = value; input.dispatchEvent(new Event('input'));
  }
  const submit = (): void => { el().querySelector('form')!.dispatchEvent(new Event('submit')); };

  beforeEach(() => TestBed.resetTestingModule());

  it('links an app: password, QR code as an image, first code, then the recovery codes', async () => {
    await open(me());
    expect(el().querySelectorAll('input').length).toBe(1);
    type(0, 'pw'); submit();
    const setup = await nextRequest(ctrl, (r) => r.url.endsWith('/auth/mfa/setup'));
    expect(setup.request.body).toEqual({ password: 'pw', code: undefined });
    setup.flush({ secret: 'GEZDGNBVGY3TQOJQ', otpauthUri: 'otpauth://x', qrSvg: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
    await settle();
    expect(el().querySelector('img.qr')!.getAttribute('src')).toMatch(/^data:image\/svg\+xml,%3Csvg/);
    expect(el().textContent).toContain('GEZD GNBV GY3T QOJQ');

    type(0, '123456'); submit();
    const confirm = await nextRequest(ctrl, (r) => r.url.endsWith('/auth/mfa/confirm'));
    expect(confirm.request.body).toEqual({ code: '123456' });
    confirm.flush({ recoveryCodes: CODES });
    await settle();
    expect([...el().querySelectorAll('.codes code')].map((c) => c.textContent)).toEqual(CODES);
  });

  it('a wrong first code keeps the QR code on screen and says so', async () => {
    await open(me());
    type(0, 'pw'); submit();
    (await nextRequest(ctrl, (r) => r.url.endsWith('/auth/mfa/setup'))).flush({ secret: 'ABCD', otpauthUri: '', qrSvg: '<svg/>' });
    await settle();
    type(0, '000000'); submit();
    (await nextRequest(ctrl, (r) => r.url.endsWith('/auth/mfa/confirm'))).flush({ code: 'Auth.MfaCodeWrong', status: 400 }, { status: 400, statusText: 'x' });
    await settle();
    expect(el().querySelector('app-alert')).not.toBeNull();
    expect(el().querySelector('img.qr')).not.toBeNull();
  });

  it('a mandatory account that is linked can move phones and renew codes but not turn it off', async () => {
    await open(me({ mfaEnabled: true }));
    expect(el().querySelectorAll('button.submit').length).toBe(2);
    TestBed.resetTestingModule();
    await open(me({ mfaEnabled: true, mfaMandatory: false }));
    expect(el().querySelectorAll('button.submit').length).toBe(3);
  });
});
