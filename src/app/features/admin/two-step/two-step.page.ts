import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { identityErrorKey } from '../../../core/auth/identity-errors';
import { I18n } from '../../../core/i18n/i18n.service';
import { Seo } from '../../../core/seo/seo.service';
import { Toast } from '../../../core/toast.service';
import { IdentityApi } from '../../../data/http/identity.api';
import { MfaSetupDto } from '../../../data/http/identity.mapper';
import { PERM_MODULES } from '../../../domain/users/user';
import { TPipe } from '../../../shared/ui';
import { Alert } from '../../../shared/ui/alert';
import { Logo } from '../../../shared/ui/logo';
import { MATERIAL_UI } from '../../../shared/ui/material';
import { copyText } from '../users/users.util';

type Action = 'link' | 'codes' | 'off';

/**
 * Two-step sign-in of the signed-in person (spec 01 R23): link an authenticator app (password -> QR code -> first code -> recovery codes),
 * move it to another phone, get new recovery codes, or turn it off. The owner and managers are sent here until an app is linked.
 */
@Component({
  selector: 'app-two-step-page',
  imports: [Logo, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: '../login/login.page.scss',
  template: `
    <main class="wrap">
      <mat-card appearance="outlined" class="card" aria-labelledby="ts-title">
        <app-logo class="logo" [size]="56" />
        <h1 id="ts-title">{{ (codes().length ? 'auth.2f.codesTitle' : 'auth.2f.title') | t }}</h1>

        @if (codes().length) {
          <p class="muted">{{ 'auth.2f.codesSub' | t }}</p>
          <ul class="codes" dir="ltr">@for (c of codes(); track c) { <li><code>{{ c }}</code></li> }</ul>
          <div class="row">
            <button matButton="outlined" type="button" (click)="copy()">{{ 'auth.2f.copy' | t }}</button>
            <button matButton="outlined" type="button" (click)="download()"><mat-icon svgIcon="download" />{{ 'auth.2f.download' | t }}</button>
          </div>
          <button matButton="filled" class="submit" type="button" (click)="leave()">{{ 'auth.2f.saved' | t }}</button>
        } @else if (setup(); as s) {
          <p class="muted">{{ 'auth.2f.scan' | t }}</p>
          <img class="qr" [src]="qr()" width="200" height="200" [alt]="'auth.2f.qrAlt' | t" />
          <div class="manual"><small class="muted">{{ 'auth.2f.manual' | t }}</small><code dir="ltr">{{ grouped() }}</code></div>
          <form (submit)="$event.preventDefault(); confirm()" novalidate>
            <mat-form-field>
              <mat-label>{{ 'auth.2f.first' | t }}</mat-label>
              <input matInput dir="ltr" inputmode="numeric" autocomplete="one-time-code" maxlength="10" [value]="code()" (input)="code.set(val($event))" [attr.aria-describedby]="errKey() ? 'ts-err' : null" />
            </mat-form-field>
            @if (errKey()) { <app-alert id="ts-err" kind="bad">{{ errKey() | t }}</app-alert> }
            <button matButton="filled" class="submit" type="submit" [disabled]="busy()">{{ 'auth.2f.confirm' | t }}</button>
          </form>
        } @else if (action(); as a) {
          <p class="muted">{{ (must() ? 'auth.2f.must' : 'auth.2f.sub') | t }}</p>
          <form (submit)="$event.preventDefault(); proceed(a)" novalidate>
            <mat-form-field>
              <mat-label>{{ 'auth.2f.password' | t }}</mat-label>
              <input matInput type="password" dir="ltr" autocomplete="current-password" [value]="password()" (input)="password.set(val($event))" [attr.aria-describedby]="errKey() ? 'ts-err' : null" />
            </mat-form-field>
            @if (linked()) {
              <mat-form-field>
                <mat-label>{{ 'auth.2f.currentCode' | t }}</mat-label>
                <input matInput dir="ltr" autocomplete="one-time-code" maxlength="32" [value]="code()" (input)="code.set(val($event))" />
              </mat-form-field>
            }
            @if (errKey()) { <app-alert id="ts-err" kind="bad">{{ errKey() | t }}</app-alert> }
            <button matButton="filled" class="submit" type="submit" [disabled]="busy()">{{ (a === 'link' ? 'auth.2f.start' : a === 'codes' ? 'auth.2f.newCodes' : 'auth.2f.off') | t }}</button>
          </form>
        } @else {
          <app-alert kind="ok">{{ 'auth.2f.isOn' | t }}</app-alert>
          <button matButton="outlined" class="submit" type="button" (click)="open('link')">{{ 'auth.2f.move' | t }}</button>
          <button matButton="outlined" class="submit" type="button" (click)="open('codes')">{{ 'auth.2f.newCodes' | t }}</button>
          @if (!mandatory()) { <button matButton="outlined" class="submit" type="button" (click)="open('off')">{{ 'auth.2f.off' | t }}</button> }
        }

        @if (!codes().length) {
          <div class="foot-links">
            @if (must()) { <button matButton="text" type="button" (click)="signOut()">{{ 'menu.logout' | t }}</button> }
            @else { <button matButton="text" type="button" (click)="leave()">{{ 'auth.2f.back' | t }}</button> }
            <button matButton="text" type="button" (click)="i18n.toggle()">{{ 'lang.switch' | t }}</button>
          </div>
        }
      </mat-card>
    </main>`,
  styles: [`
    .qr { inline-size: 200px; block-size: 200px; margin-inline: auto; border-radius: 10px; }
    .manual { display: grid; gap: .35rem; justify-items: center; }
    .manual code { font-size: .95rem; letter-spacing: .06em; text-align: center; overflow-wrap: anywhere; user-select: all; }
    .codes { margin: 0; padding: 1rem; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; justify-items: center; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); }
    .codes code { font-size: 1rem; letter-spacing: .05em; }
    .row { display: flex; gap: .5rem; justify-content: center; }
  `],
})
export default class TwoStepPage {
  private readonly seoNoindex = inject(Seo).noindex();
  private readonly auth = inject(AuthService);
  private readonly api = inject(IdentityApi);
  private readonly router = inject(Router);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly must = this.auth.mustSetupMfa;
  protected readonly mandatory = computed(() => !!this.auth.me()?.mfaMandatory);
  protected readonly linked = computed(() => !!this.auth.me()?.user.mfaEnabled);
  private readonly picked = signal<Action | null>(null);
  /** nothing linked yet: linking is the only thing to do */
  protected readonly action = computed<Action | null>(() => (this.linked() ? this.picked() : 'link'));
  protected readonly password = signal('');
  protected readonly code = signal('');
  protected readonly setup = signal<MfaSetupDto | null>(null);
  protected readonly codes = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly errKey = signal('');
  /** an image, never markup in the page: nothing of the answer is trusted as HTML */
  protected readonly qr = computed(() => 'data:image/svg+xml,' + encodeURIComponent(this.setup()?.qrSvg ?? ''));
  protected readonly grouped = computed(() => (this.setup()?.secret ?? '').replace(/(.{4})(?=.)/g, '$1 '));

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected open(a: Action): void { this.reset(); this.picked.set(a); }

  protected async proceed(a: Action): Promise<void> {
    const code = this.code().trim();
    if (!this.password() || (this.linked() && !code)) { this.errKey.set('auth.2f.required'); return; }
    await this.run(async () => {
      if (a === 'link') this.setup.set(await this.api.startMfaSetup(this.password(), code || undefined));
      else if (a === 'codes') this.codes.set(await this.api.newRecoveryCodes(this.password(), code));
      else {
        await this.api.disableMfa(this.password(), code);
        this.toast.show(this.i18n.t('auth.2f.offDone'));
        await this.auth.reloadMe();
      }
      this.reset();
    });
  }

  protected async confirm(): Promise<void> {
    if (!this.code().trim()) { this.errKey.set('auth.err.codeRequired'); return; }
    await this.run(async () => {
      // the codes first: they are shown once, so nothing after this may lose them
      this.codes.set(await this.api.confirmMfaSetup(this.code().trim()));
      this.setup.set(null);
      this.reset();
    });
  }

  protected async copy(): Promise<void> { this.toast.show(this.i18n.t((await copyText(this.codes().join('\n'))) ? 'auth.2f.copied' : 'auth.2f.copyFailed')); }
  protected download(): void {
    const url = URL.createObjectURL(new Blob([this.codes().join('\r\n')], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'rawaq-recovery-codes.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  protected async leave(): Promise<void> {
    if (this.codes().length) await this.auth.reloadMe().catch(() => undefined);
    await this.router.navigateByUrl('/admin/' + (PERM_MODULES.find((m) => this.auth.can(`${m}.view`)) ?? 'dashboard'));
  }
  protected async signOut(): Promise<void> {
    if (!(await this.auth.logout())) this.toast.show(this.i18n.t('auth.logoutFailed'));
  }

  private reset(): void { this.password.set(''); this.code.set(''); this.errKey.set(''); this.picked.set(null); }
  private async run(work: () => Promise<void>): Promise<void> {
    this.busy.set(true); this.errKey.set('');
    try { await work(); } catch (e) { this.errKey.set(identityErrorKey(e)); } finally { this.busy.set(false); }
  }
}
