import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { CommissionRule, CommissionSettings, DEFAULT_COMMISSION, commissionErrors } from '../../../domain/delivery/team-performance';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { failedRulesOf, setupErrorText } from '../setup/setup.errors';
import { SettingsFacade } from '../setup/setup.facade';
import { MESSAGES } from './team-performance.i18n';

/** The commission rates (accounting.edit): the amount per done delivery job and per done installation job. They live in the one settings document, so the save carries its version. */
@Component({
  selector: 'app-commission-modal',
  imports: [...MATERIAL_UI, Modal, Alert, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    mat-form-field { inline-size: 100%; }
    .help { margin: 0 0 .75rem; font-size: .85rem; opacity: .75; }
  `,
  template: `
    <app-modal [heading]="'tp.settings.title' | t" size="sm" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); save()">
        <p class="help">{{ 'tp.settings.sub' | t }}</p>
        <mat-form-field>
          <mat-label>{{ 'tp.settings.delivery' | t }}</mat-label>
          <input matInput type="number" min="0" max="999.999" step="0.001" dir="ltr" [value]="delivery()" (input)="delivery.set(+val($event))" />
          <span matTextSuffix>{{ 'common.kwd' | t }}</span>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'tp.settings.installation' | t }}</mat-label>
          <input matInput type="number" min="0" max="999.999" step="0.001" dir="ltr" [value]="installation()" (input)="installation.set(+val($event))" />
          <span matTextSuffix>{{ 'common.kwd' | t }}</span>
        </mat-form-field>
        @if (errors().length) { <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert> }
        <button type="submit" hidden>{{ 'common.save' | t }}</button>
      </form>
      <ng-container foot>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [disabled]="saving()" (click)="save()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class CommissionModal {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  readonly closed = output<void>();
  readonly saved = output<CommissionSettings>();
  private readonly cur = computed<CommissionSettings>(() => ({ ...DEFAULT_COMMISSION, ...(this.facade.byId('main')?.commission ?? {}) }));
  protected readonly delivery = signal(this.cur().deliveryPerJob);
  protected readonly installation = signal(this.cur().installationPerJob);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);

  constructor() {
    this.i18n.add(MESSAGES);
    void this.facade.loadAdmin().then(() => this.fill()).catch((e) => this.errors.set([setupErrorText(e, this.i18n)]));
  }
  private fill(): void { const c = this.cur(); this.delivery.set(c.deliveryPerJob); this.installation.set(c.installationPerJob); }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected ruleText(rule: string): string { const k = 'tp.rule.' + rule; const t = this.i18n.t(k); return t === k ? rule : t; }
  protected async save(): Promise<void> {
    if (this.saving()) return;
    const next: CommissionSettings = { deliveryPerJob: this.delivery(), installationPerJob: this.installation() };
    const local: CommissionRule[] = commissionErrors(next);
    if (local.length) { this.errors.set(local); return; }
    this.saving.set(true);
    this.errors.set([]);
    try {
      await this.facade.saveCommission(next);
      this.toast.show(this.i18n.t('tp.settings.saved'));
      this.saved.emit(next);
      this.closed.emit();
    } catch (e) {
      const rules = failedRulesOf(e);
      this.errors.set(rules.length ? rules : [setupErrorText(e, this.i18n)]);
    } finally { this.saving.set(false); }
  }
}
