import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { ASF_ERR_MESSAGES, asfErrorText } from '../../../data/http/aftersales.errors';
import { DEFAULT_AFTERSALES, MAINTENANCE_MAX_MONTHS, WARRANTY_MAX_MONTHS } from '../../../domain/aftersales/aftersales';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { MESSAGES } from '../aftersales/aftersales.i18n';
import { SettingsFacade } from './setup.facade';
import { failedRulesOf } from './setup.errors';

/** `setup/aftersales`: the default warranty months (a family without its own takes this one) and the months between maintenance reminders (0 switches them off). */
@Component({
  selector: 'app-aftersales-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    mat-form-field { inline-size: 100%; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'asfset.title' | t" [sub]="'asfset.sub' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          @if (!canEdit()) { <app-alert kind="info">{{ 'asfset.readonly' | t }}</app-alert> }
          <div class="grid2">
            <div>
              <mat-form-field>
                <mat-label>{{ 'asfset.warranty' | t }}</mat-label>
                <input matInput type="number" min="0" [max]="maxWarranty" step="1" dir="ltr" [value]="warranty()" (input)="warranty.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'asfset.warrantyHint' | t }}</p>
            </div>
            <div>
              <mat-form-field>
                <mat-label>{{ 'asfset.interval' | t }}</mat-label>
                <input matInput type="number" min="0" [max]="maxInterval" step="1" dir="ltr" [value]="interval()" (input)="interval.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'asfset.intervalHint' | t }}</p>
            </div>
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ 'asfset.err.' + e | t }}</span> }</app-alert>
          }
          @if (canEdit()) { <div><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
        </form>
      </div>
    </div>`,
})
export default class AftersalesSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly maxWarranty = WARRANTY_MAX_MONTHS;
  protected readonly maxInterval = MAINTENANCE_MAX_MONTHS;
  protected readonly warranty = signal(DEFAULT_AFTERSALES.warrantyDefaultMonths);
  protected readonly interval = signal(DEFAULT_AFTERSALES.maintenanceIntervalMonths);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  private filled = false;

  constructor() {
    this.i18n.add(MESSAGES);
    this.i18n.add(ASF_ERR_MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(asfErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      const a = { ...DEFAULT_AFTERSALES, ...(s.aftersales ?? {}) };
      this.warranty.set(a.warrantyDefaultMonths); this.interval.set(a.maintenanceIntervalMonths);
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async save(): Promise<void> {
    const bad: string[] = [];
    if (!Number.isInteger(this.warranty()) || this.warranty() < 0 || this.warranty() > WARRANTY_MAX_MONTHS) bad.push('warrantyDefaultMonths');
    if (!Number.isInteger(this.interval()) || this.interval() < 0 || this.interval() > MAINTENANCE_MAX_MONTHS) bad.push('maintenanceIntervalMonths');
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveAftersales({ warrantyDefaultMonths: this.warranty(), maintenanceIntervalMonths: this.interval() });
      this.toast.show(this.i18n.t('setup.updated'));
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(asfErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }
}
