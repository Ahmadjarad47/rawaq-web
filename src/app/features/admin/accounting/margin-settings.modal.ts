import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DEFAULT_MARGIN, MarginRule, MarginSettings, marginSettingsErrors } from '../../../domain/accounting/margin-watch';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { SettingsFacade } from '../setup/setup.facade';
import { failedRulesOf, setupErrorText } from '../setup/setup.errors';

/** The margin watch settings (accounting.edit): the limit, the look-back window and whether a purchase receipt updates the cost. They live in the one settings document, so the save carries its version. */
@Component({
  selector: 'app-margin-settings-modal',
  imports: [...MATERIAL_UI, Modal, Alert, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    mat-form-field { inline-size: 100%; }
    .help { margin: 0 0 .75rem; font-size: .85rem; opacity: .75; }
  `,
  template: `
    <app-modal [heading]="'margin.settings.title' | t" (closed)="closed.emit()">
      <form class="stack" (submit)="$event.preventDefault(); save()">
        <div>
          <mat-form-field>
            <mat-label>{{ 'margin.settings.min' | t }}</mat-label>
            <input matInput type="number" min="0" max="90" step="0.01" dir="ltr" [value]="min()" (input)="min.set(+val($event))" />
          </mat-form-field>
          <p class="help">{{ 'margin.settings.minHint' | t }}</p>
        </div>
        <div>
          <mat-form-field>
            <mat-label>{{ 'margin.settings.lookback' | t }}</mat-label>
            <input matInput type="number" min="1" max="365" step="1" dir="ltr" [value]="lookback()" (input)="lookback.set(+val($event))" />
          </mat-form-field>
          <p class="help">{{ 'margin.settings.lookbackHint' | t }}</p>
        </div>
        <div>
          <mat-slide-toggle [checked]="receipt()" (change)="receipt.set($event.checked)">{{ 'margin.settings.receipt' | t }}</mat-slide-toggle>
          <p class="help">{{ 'margin.settings.receiptHint' | t }}</p>
        </div>
        @if (errors().length) { <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert> }
        <button type="submit" hidden>{{ 'common.save' | t }}</button>
      </form>
      <ng-container foot>
        <button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [disabled]="saving()" (click)="save()">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class MarginSettingsModal {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  readonly closed = output<void>();
  readonly saved = output<MarginSettings>();
  private readonly cur = computed<MarginSettings>(() => ({ ...DEFAULT_MARGIN, ...(this.facade.byId('main')?.margin ?? {}) }));
  protected readonly min = signal(this.cur().minMarginPercent);
  protected readonly lookback = signal(this.cur().lookbackDays);
  protected readonly receipt = signal(this.cur().costFromReceipt);
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);

  constructor() { void this.facade.loadAdmin().then(() => this.fill()).catch((e) => this.errors.set([setupErrorText(e, this.i18n)])); }
  private fill(): void {
    const m = this.cur();
    this.min.set(m.minMarginPercent); this.lookback.set(m.lookbackDays); this.receipt.set(m.costFromReceipt);
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected ruleText(rule: string): string { const k = 'margin.rule.' + rule; const t = this.i18n.t(k); return t === k ? rule : t; }
  protected async save(): Promise<void> {
    if (this.saving()) return;
    const next: MarginSettings = { minMarginPercent: this.min(), lookbackDays: this.lookback(), costFromReceipt: this.receipt() };
    const local: MarginRule[] = marginSettingsErrors(next);
    if (local.length) { this.errors.set(local); return; }
    this.saving.set(true);
    this.errors.set([]);
    try {
      await this.facade.saveMargin(next);
      this.toast.show(this.i18n.t('margin.settings.saved'));
      this.saved.emit(next);
      this.closed.emit();
    } catch (e) {
      const rules = failedRulesOf(e);
      this.errors.set(rules.length ? rules : [setupErrorText(e, this.i18n)]);
    } finally { this.saving.set(false); }
  }
}
