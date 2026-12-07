import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { SettingsFacade } from './setup.facade';
import { MESSAGES } from './setup.i18n';
import { failedRulesOf, setupErrorText } from './setup.errors';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-contact-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.span2 { grid-column: 1 / -1; }`,
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.contact.title' | t" [sub]="'setup.sub.contact' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          <div class="grid2">
            <mat-form-field><mat-label>{{ 'setup.contact.phone' | t }}</mat-label><input matInput type="tel" dir="ltr" [value]="phone()" (input)="phone.set(val($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'setup.contact.whatsapp' | t }}</mat-label><input matInput type="text" dir="ltr" inputmode="numeric" [value]="whatsapp()" (input)="whatsapp.set(val($event))" /></mat-form-field>
            <mat-form-field class="span2"><mat-label>{{ 'setup.contact.email' | t }}</mat-label><input matInput type="email" dir="ltr" [value]="email()" (input)="email.set(val($event))" /></mat-form-field>
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'setup.contact.err.' + e | t }}</span> }</app-alert>
          }
          <div><button matButton="filled" type="submit">{{ 'common.save' | t }}</button></div>
        </form>
      </div>
    </div>`,
})
export default class ContactSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly phone = signal(''); protected readonly whatsapp = signal(''); protected readonly email = signal('');
  protected readonly errors = signal<string[]>([]);
  private filled = false;

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      this.phone.set(s.contact.phone); this.whatsapp.set(s.contact.whatsapp); this.email.set(s.contact.email);
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected async save(): Promise<void> {
    const err: string[] = [];
    if (!this.phone().trim()) err.push('phone');
    if (!/^\d{6,15}$/.test(this.whatsapp().trim())) err.push('whatsapp');
    if (!EMAIL.test(this.email().trim())) err.push('email');
    this.errors.set(err);
    const cur = this.facade.byId('main');
    if (err.length || !cur) return;
    try {
      await this.facade.saveContact({ phone: this.phone().trim(), whatsapp: this.whatsapp().trim(), email: this.email().trim() });
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('setup.updated'));
  }
}
