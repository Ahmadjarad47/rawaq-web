import { Logo } from '../../../shared/ui/logo';
import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CHANGE_PASSWORD_URL, TWO_STEP_URL } from '../../../core/auth/auth.guard';
import { AuthService } from '../../../core/auth/auth.service';
import { DATA_MODE } from '../../../data/data.config';
import { UsersStore, RolesStore } from '../../../core/auth/users.stores';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { Toast } from '../../../core/toast.service';
import { DEMO_PASSWORD, PERM_MODULES, initialsOf } from '../../../domain/users/user';
import { TPipe } from '../../../shared/ui';
import { Alert } from '../../../shared/ui/alert';
import { MATERIAL_UI } from '../../../shared/ui/material';

@Component({
  selector: 'app-login-page',
  imports: [Logo, TPipe, RouterLink, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './login.page.scss',
  template: `
    <main class="wrap">
      <mat-card appearance="outlined" class="card" aria-labelledby="login-title">
        <app-logo class="logo" [size]="56" />
        <h1 id="login-title">{{ 'auth.title' | t }}</h1>
        <p class="muted">{{ (askCode() ? 'auth.codeSub' : 'auth.sub') | t }}</p>
        <form (submit)="$event.preventDefault(); submit()" novalidate>
          @if (askCode()) {
          <mat-form-field>
            <mat-label>{{ 'auth.code' | t }}</mat-label>
            <input #codeIn matInput dir="ltr" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="32" [value]="code()" (input)="code.set($any($event.target).value)"
                   [attr.aria-invalid]="errField() === 'code' ? 'true' : null" [attr.aria-describedby]="errField() ? 'login-err' : null" />
            <mat-hint>{{ 'auth.codeHint' | t }}</mat-hint>
          </mat-form-field>
          } @else {
          <mat-form-field>
            <mat-label>{{ 'auth.email' | t }}</mat-label>
            <input #emailIn matInput type="email" dir="ltr" autocomplete="username" [value]="email()" (input)="email.set($any($event.target).value)"
                   [attr.aria-invalid]="errField() === 'email' || errField() === 'both' ? 'true' : null" [attr.aria-describedby]="errField() ? 'login-err' : null" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.password' | t }}</mat-label>
            <input #pwdIn matInput [type]="show() ? 'text' : 'password'" dir="ltr" autocomplete="current-password" [value]="password()" (input)="password.set($any($event.target).value)"
                   [attr.aria-invalid]="errField() === 'password' || errField() === 'both' ? 'true' : null" [attr.aria-describedby]="errField() ? 'login-err' : null" />
            <button matSuffix matIconButton type="button" (click)="show.set(!show())" [attr.aria-pressed]="show()" [attr.aria-label]="'auth.showPwd' | t" [matTooltip]="(show() ? 'auth.hidePwd' : 'auth.showPwd') | t"><mat-icon [svgIcon]="show() ? 'eye-off' : 'eye'" /></button>
          </mat-form-field>
          }
          @if (error()) { <app-alert id="login-err" kind="bad">{{ error() }}</app-alert> }
          <button matButton="filled" class="submit" type="submit" [disabled]="busy()">{{ (askCode() ? 'auth.codeSubmit' : 'auth.submit') | t }}</button>
          @if (askCode()) { <button matButton="text" class="submit" type="button" (click)="back()">{{ 'auth.codeBack' | t }}</button> }
        </form>
        @if (!http) {
        <div class="demo">
          <b>{{ 'auth.demoTitle' | t }}</b>
          <small class="muted">{{ 'auth.demoHint' | t: { pwd: pwd } }}</small>
          <div class="picks">
            @for (u of demoUsers(); track u.id) {
              <button type="button" class="pick" (click)="pick(u.email)">
                <span class="av" [style.background]="u.avatarColor" aria-hidden="true">{{ initials(u.name) }}</span>
                <span class="who"><b>{{ i18n.pick(u.name, u.nameEn) }}</b><small class="muted">{{ roleName(u.roleId) }}</small></span>
              </button>
            }
          </div>
        </div>
        }
        <div class="foot-links">
          <a routerLink="/">{{ 'auth.backSite' | t }}</a>
          <button matButton="text" type="button" (click)="i18n.toggle()">{{ 'lang.switch' | t }}</button>
        </div>
      </mat-card>
    </main>`,
})
export default class LoginPage {
  private readonly seoNoindex = inject(Seo).noindex();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(Toast);
  private readonly users = inject(UsersStore);
  private readonly roles = inject(RolesStore);
  protected readonly i18n = inject(I18n);
  protected readonly pwd = DEMO_PASSWORD;
  /** real API: no demo accounts, no shared demo password */
  protected readonly http = DATA_MODE === 'http';
  protected readonly email = signal('');
  protected readonly password = signal('');
  /** the password was right and the account asks for the code of its authenticator app */
  protected readonly askCode = signal(false);
  protected readonly code = signal('');
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly errKey = signal('');
  /** which field the error is about: drives aria-invalid / aria-describedby and the focus after a failed submit */
  protected readonly errField = signal<'' | 'email' | 'password' | 'both' | 'code'>('');
  private readonly emailIn = viewChild<ElementRef<HTMLInputElement>>('emailIn');
  private readonly pwdIn = viewChild<ElementRef<HTMLInputElement>>('pwdIn');
  private readonly codeIn = viewChild<ElementRef<HTMLInputElement>>('codeIn');
  protected readonly error = computed(() => (this.errKey() ? this.i18n.t(this.errKey()) : ''));
  protected readonly demoUsers = computed(() => this.users.items().filter((u) => u.status === 'active' || u.status === 'invited').slice(0, 8));
  protected readonly initials = initialsOf;

  constructor() {
    void this.auth.init();
    // the stream told us this session was revoked (signed out from another device / by an admin)
    if (this.route.snapshot.queryParamMap.get('reason') === 'revoked') this.errKey.set('auth.err.revoked');
    effect(() => { if (this.askCode()) this.codeIn()?.nativeElement.focus(); });
    effect(() => { if (this.auth.isLoggedIn()) void this.router.navigateByUrl(this.auth.mustChangePassword() ? CHANGE_PASSWORD_URL : this.auth.mustSetupMfa() ? TWO_STEP_URL : this.home()); });
  }
  protected roleName(id: string): string { const r = this.roles.byId(id); return r ? this.i18n.pick(r.name, r.nameEn) : ''; }
  protected pick(email: string): void { this.email.set(email); this.password.set(DEMO_PASSWORD); this.errKey.set(''); this.errField.set(''); }
  private home(): string { return '/admin/' + (PERM_MODULES.find((m) => this.auth.can(`${m}.view`)) ?? 'dashboard'); }

  /** back to the e-mail and password */
  protected back(): void { this.askCode.set(false); this.code.set(''); this.errKey.set(''); this.errField.set(''); }

  protected async submit(): Promise<void> {
    if (this.askCode() && !this.code().trim()) { this.errKey.set('auth.err.codeRequired'); this.errField.set('code'); this.codeIn()?.nativeElement.focus(); return; }
    const noEmail = !this.email().trim(), noPwd = !this.password();
    if (noEmail || noPwd) {
      this.errKey.set('auth.err.required');
      this.errField.set(noEmail && noPwd ? 'both' : noEmail ? 'email' : 'password');
      (noEmail ? this.emailIn() : this.pwdIn())?.nativeElement.focus();
      return;
    }
    this.busy.set(true);
    const r = await this.auth.login(this.email(), this.password(), this.askCode() ? this.code().trim() : undefined);
    this.busy.set(false);
    if (!r.ok && r.reason === 'code') { this.errKey.set(''); this.errField.set(''); this.code.set(''); this.askCode.set(true); return; }
    if (!r.ok && this.askCode() && r.reason !== 'invalid') { this.errKey.set('auth.err.' + r.reason); this.errField.set('code'); this.codeIn()?.nativeElement.select(); return; }
    if (!r.ok) { this.askCode.set(false); this.errKey.set('auth.err.' + r.reason); this.errField.set('both'); this.pwdIn()?.nativeElement.select(); return; }
    this.errKey.set('');
    this.errField.set('');
    this.toast.show(this.i18n.t('auth.welcome', { name: this.i18n.pick(r.user.name, r.user.nameEn) }));
    if (r.user.mustChangePassword && !this.http) this.toast.show(this.i18n.t('auth.mustChange'), 4000);
  }
}
