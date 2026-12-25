import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { Theme } from '../../../core/theme/theme.service';
import { Logo } from '../../../shared/ui/logo';
import { TPipe } from '../../../shared/pipes/t.pipe';
import { safeReturn } from '../tech.guard';
import { MESSAGES } from '../tech.i18n';

/**
 * The technician sign-in (spec 17 R14): light (no Material), then back to the address the guard came from (the QR of a job card opens `/tech/jobs/{id}`).
 * The admin sign-in stays as it is; this one only ever returns inside `/tech`.
 */
@Component({
  selector: 'app-tech-login',
  imports: [Logo, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="wrap" [attr.dir]="i18n.dir()">
      <section class="card" aria-labelledby="tl-title">
        <app-logo [size]="48" />
        <h1 id="tl-title">{{ 'tech.login.title' | t }}</h1>
        <p class="mut">{{ (askCode() ? 'auth.codeSub' : 'tech.login.sub') | t }}</p>
        <form (submit)="$event.preventDefault(); submit()" novalidate>
          @if (askCode()) {
          <label>{{ 'auth.code' | t }}
            <input dir="ltr" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="32" [value]="code()" (input)="code.set($any($event.target).value)"
                   [attr.aria-invalid]="error() ? 'true' : null" [attr.aria-describedby]="error() ? 'tl-err' : null" />
            <small>{{ 'auth.codeHint' | t }}</small>
          </label>
          } @else {
          <label>{{ 'tech.login.email' | t }}
            <input type="email" dir="ltr" autocomplete="username" inputmode="email" [value]="email()" (input)="email.set($any($event.target).value)"
                   [attr.aria-invalid]="badEmail() ? 'true' : null" [attr.aria-describedby]="error() ? 'tl-err' : null" />
          </label>
          <label>{{ 'tech.login.password' | t }}
            <input type="password" dir="ltr" autocomplete="current-password" [value]="password()" (input)="password.set($any($event.target).value)"
                   [attr.aria-invalid]="badPassword() ? 'true' : null" [attr.aria-describedby]="error() ? 'tl-err' : null" />
          </label>
          }
          @if (error()) { <p id="tl-err" class="err" role="alert">{{ error() }}</p> }
          <button type="submit" class="go" [disabled]="busy()">{{ (askCode() ? 'auth.codeSubmit' : 'tech.login.submit') | t }}</button>
        </form>
        <div class="foot">
          @if (askCode()) { <button type="button" (click)="back()">{{ 'auth.codeBack' | t }}</button> }
          <button type="button" (click)="i18n.toggle()">{{ 'lang.switch' | t }}</button>
          <button type="button" (click)="theme.toggle()">{{ (theme.mode() === 'dark' ? 'tech.profile.themeLight' : 'tech.profile.theme') | t }}</button>
        </div>
      </section>
    </main>`,
  styles: `
    .wrap { min-height: 100dvh; display: grid; place-items: center; padding: 20px; background: var(--bg); color: var(--ink); font-family: var(--fb); }
    .card { width: min(420px, 100%); padding: 28px 22px; border-radius: 18px; background: var(--card); border: 1px solid var(--line); box-shadow: var(--sh); text-align: center; }
    h1 { font-family: var(--fh); font-size: 22px; margin: 14px 0 4px; }
    .mut { color: var(--mut); margin: 0 0 18px; }
    form { display: grid; gap: 12px; text-align: start; }
    label { display: grid; gap: 4px; font-size: 13px; color: var(--mut); }
    input[aria-invalid='true'] { border-color: var(--bad); }
    input { min-height: 48px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--line); background: var(--card); color: var(--ink); font: 16px var(--fb); }
    .err { margin: 0; padding: 10px 12px; border-radius: 10px; background: var(--bad-s); color: var(--bad); font-size: 14px; }
    .go { min-height: 50px; border-radius: 12px; border: 0; background: var(--dark); color: var(--on-dark); font: 700 16px var(--fb); cursor: pointer; }
    .go:disabled { opacity: .6; }
    .foot { display: flex; justify-content: center; gap: 8px; margin-top: 16px; }
    .foot button { border: 0; background: none; color: var(--mut); font: 13px var(--fb); text-decoration: underline; cursor: pointer; }
  `,
})
export default class TechLoginPage {
  private readonly noindex = inject(Seo).noindex();
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly i18n = inject(I18n);
  protected readonly theme = inject(Theme);
  protected readonly email = signal('');
  protected readonly password = signal('');
  /** the password was right and the account asks for the code of its authenticator app */
  protected readonly askCode = signal(false);
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly errKey = signal('');
  protected readonly error = computed(() => (this.errKey() ? this.i18n.t(this.errKey()) : ''));
  /** which field the message is about (an empty one, or both after a refused sign-in; none when offline) */
  private readonly fieldErr = computed(() => !!this.errKey() && this.errKey() !== 'tech.login.offline');
  protected readonly badEmail = computed(() => this.fieldErr() && (this.errKey() !== 'auth.err.required' || !this.email().trim()));
  protected readonly badPassword = computed(() => this.fieldErr() && (this.errKey() !== 'auth.err.required' || !this.password()));
  private readonly returnTo = safeReturn(this.route.snapshot.queryParamMap.get('returnUrl'));

  constructor() {
    this.i18n.add(MESSAGES);
    void this.auth.init().then(() => { if (this.auth.isLoggedIn()) void this.router.navigateByUrl(this.returnTo); });
  }

  protected back(): void { this.askCode.set(false); this.code.set(''); this.errKey.set(''); }

  protected async submit(): Promise<void> {
    if (this.askCode() && !this.code().trim()) { this.errKey.set('auth.err.codeRequired'); return; }
    if (!this.email().trim() || !this.password()) { this.errKey.set('auth.err.required'); return; }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.errKey.set('tech.login.offline'); return; }
    this.busy.set(true);
    const r = await this.auth.login(this.email(), this.password(), this.askCode() ? this.code().trim() : undefined);
    this.busy.set(false);
    if (!r.ok && r.reason === 'code') { this.errKey.set(''); this.code.set(''); this.askCode.set(true); return; }
    if (!r.ok) { if (r.reason === 'invalid') this.askCode.set(false); this.errKey.set('auth.err.' + r.reason); return; }
    this.errKey.set('');
    await this.router.navigateByUrl(this.auth.mustChangePassword() ? '/admin/change-password' : this.auth.mustSetupMfa() ? '/admin/two-step' : this.returnTo);
  }
}
