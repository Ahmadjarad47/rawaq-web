import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { DEFAULT_QUOTE_SETTINGS, QuoteSettings, quoteSettingsErrors } from '../../../domain/quotes/followup';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { FOLLOWUP_MESSAGES } from '../quotes/quotes.followup.i18n';
import { SettingsFacade } from './setup.facade';
import { failedRulesOf, setupErrorText } from './setup.errors';

type Field = keyof QuoteSettings;

/** `setup/quotes`: the follow-up settings of quotes (part 22, R16): validity days, follow-up days, the «expiring soon» window and the customer reminder limit. */
@Component({
  selector: 'app-quotes-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    mat-form-field { inline-size: 100%; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'qset.title' | t" [sub]="'qset.sub' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          @if (!canEdit()) { <app-alert kind="info">{{ 'qset.readonly' | t }}</app-alert> }
          <div class="grid2">
            @for (f of fields; track f.key) {
              <div>
                <mat-form-field>
                  <mat-label>{{ f.label | t }}</mat-label>
                  <input matInput type="number" step="1" [attr.min]="f.min" [attr.max]="f.max" dir="ltr" [value]="values()[f.key]" (input)="set(f.key, val($event))" [disabled]="!canEdit()" />
                </mat-form-field>
                <p class="help">{{ f.hint | t }}</p>
              </div>
            }
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
          }
          @if (canEdit()) { <div><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
        </form>
      </div>
    </div>`,
})
export default class QuotesSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly fields: { key: Field; label: string; hint: string; min: number; max: number }[] = [
    { key: 'validDays', label: 'qset.valid', hint: 'qset.validHint', min: 1, max: 90 },
    { key: 'followupDays', label: 'qset.followup', hint: 'qset.followupHint', min: 1, max: 30 },
    { key: 'expiringDays', label: 'qset.expiring', hint: 'qset.expiringHint', min: 0, max: 14 },
    { key: 'reminderMax', label: 'qset.reminder', hint: 'qset.reminderHint', min: 0, max: 5 },
  ];
  protected readonly values = signal<QuoteSettings>({ ...DEFAULT_QUOTE_SETTINGS });
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  private filled = false;

  constructor() {
    this.i18n.add(FOLLOWUP_MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      this.values.set({ ...DEFAULT_QUOTE_SETTINGS, ...(s.quotes ?? {}) });
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected set(key: Field, v: string): void { this.values.update((x) => ({ ...x, [key]: v.trim() === '' ? NaN : Number(v) })); }
  protected ruleText(rule: string): string { const k = 'qset.err.' + rule; const t = this.i18n.t(k); return t === k ? rule : t; }

  protected async save(): Promise<void> {
    const bad = quoteSettingsErrors(this.values());
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveQuotes(this.values());
      this.toast.show(this.i18n.t('setup.updated'));
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }
}
