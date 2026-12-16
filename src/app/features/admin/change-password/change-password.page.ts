import { Logo } from '../../../shared/ui/logo';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { Toast } from '../../../core/toast.service';
import { PERM_MODULES, PasswordRule, validatePassword } from '../../../domain/users/user';
import { TPipe } from '../../../shared/ui';
import { Alert } from '../../../shared/ui/alert';
import { MATERIAL_UI } from '../../../shared/ui/material';

/** Shown right after sign-in while the API flags the account `mustChangePassword` (everything else answers 403 until it is done). */
@Component({
  selector: 'app-change-password-page',
  imports: [Logo, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../login/login.page.scss',
  template: `
    <main class="wrap">
      <mat-card appearance="outlined" class="card" aria-labelledby="cp-title">
        <app-logo class="logo" [size]="56" />
        <h1 id="cp-title">{{ 'auth.cp.title' | t }}</h1>
        <p class="muted">{{ 'auth.cp.sub' | t }}</p>
        <form (submit)="$event.preventDefault(); submit()" novalidate>
          <mat-form-field>
            <mat-label>{{ 'auth.cp.current' | t }}</mat-label>
            <input matInput [type]="show() ? 'text' : 'password'" dir="ltr" autocomplete="current-password" [value]="current()" (input)="current.set(val($event))" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.cp.new' | t }}</mat-label>
            <input matInput [type]="show() ? 'text' : 'password'" dir="ltr" autocomplete="new-password" [value]="next()" (input)="next.set(val($event))" />
            <button matSuffix matIconButton type="button" (click)="show.set(!show())" [attr.aria-pressed]="show()" [attr.aria-label]="'auth.showPwd' | t" [matTooltip]="(show() ? 'auth.hidePwd' : 'auth.showPwd') | t"><mat-icon [svgIcon]="show() ? 'eye-off' : 'eye'" /></button>
          </mat-form-field>
          <mat-form-field>
            <mat-label>{{ 'auth.cp.confirm' | t }}</mat-label>
            <input matInput [type]="show() ? 'text' : 'password'" dir="ltr" autocomplete="new-password" [value]="confirm()" (input)="confirm.set(val($event))" />
          </mat-form-field>
          <div class="rules" role="status">
            <small class="muted">{{ 'auth.cp.rules' | t }}</small>
            <ul>
              @for (r of ruleList; track r) {
                <li [class.ok]="!failing().includes(r)">{{ failing().includes(r) ? '○' : '●' }} {{ 'auth.rule.' + r | t }}</li>
              }
            </ul>
          </div>
          @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
          <button matButton="filled" class="submit" type="submit" [disabled]="busy()">{{ 'auth.cp.submit' | t }}</button>
        </form>
        <div class="foot-links">
          <button matButton="text" type="button" (click)="signOut()">{{ 'menu.logout' | t }}</button>
          <button matButton="text" type="button" (click)="i18n.toggle()">{{ 'lang.switch' | t }}</button>
        </div>
      </mat-card>
    </main>`,
  styles: [`.rules ul { margin: .25rem 0 0; padding: 0; list-style: none; display: grid; gap: .15rem; font-size: .85rem; color: var(--mut); } .rules li.ok { color: var(--ok); }`],
})
export default class ChangePasswordPage {
  private readonly seoNoindex = inject(Seo).noindex();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly ruleList: PasswordRule[] = ['length', 'upper', 'lower', 'digit', 'symbol'];
  protected readonly current = signal('');
  protected readonly next = signal('');
  protected readonly confirm = signal('');
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly errKey = signal('');
  protected readonly errText = signal('');
  protected readonly failing = computed(() => validatePassword(this.next()));
  protected readonly error = computed(() => this.errText() || (this.errKey() ? this.i18n.t(this.errKey()) : ''));

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async submit(): Promise<void> {
    this.errText.set(''); this.errKey.set('');
    if (!this.current() || !this.next() || !this.confirm()) { this.errKey.set('auth.cp.required'); return; }
    if (this.failing().length) { this.errKey.set('idn.err.weak'); return; }
    if (this.next() !== this.confirm()) { this.errKey.set('auth.cp.mismatch'); return; }
    if (this.next() === this.current()) { this.errKey.set('auth.cp.same'); return; }
    this.busy.set(true);
    const r = await this.auth.changePassword(this.current(), this.next());
    this.busy.set(false);
    if (!r.ok) { this.errKey.set(r.key); return; }
    this.toast.show(this.i18n.t('auth.cp.saved'));
    const home = PERM_MODULES.find((m) => this.auth.can(`${m}.view`)) ?? 'dashboard';
    await this.router.navigateByUrl('/admin/' + home);
  }

  protected async signOut(): Promise<void> {
    if (!(await this.auth.logout())) { this.toast.show(this.i18n.t('auth.logoutFailed')); return; }
    await this.router.navigateByUrl('/admin/login');
  }
}
