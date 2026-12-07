import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DEFAULT_PLANNING, PLANNING_LIMITS, PlanningSettings } from '../../../domain/planning/planning-settings';
import { DEFAULT_SETTINGS } from '../../../domain/production/production';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { SettingsFacade } from './setup.facade';
import { MESSAGES } from './setup.i18n';
import { failedRulesOf, setupErrorText } from './setup.errors';

type Field = keyof PlanningSettings;
const FIELDS: Field[] = [
  'efficiencyPct', 'setupMinutesPerOrder', 'waitHours', 'reworkPct', 'deliveryDays', 'bigOrderDoors', 'bigOrderDeliveryDays', 'minLeadDays', 'defaultSupplierLeadDays',
];
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/** Planning & production: working days / hours per day (production section) and the delivery-estimate rules (planning section). */
@Component({
  selector: 'app-planning-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .days { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; }
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    mat-form-field { inline-size: 100%; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.planning.title' | t" [sub]="'setup.sub.planning' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); saveProduction()">
          <h2>{{ 'setup.planning.prod' | t }}</h2>
          <div>
            <div class="days">
              @for (d of week; track d) {
                <mat-checkbox [checked]="days().includes(d)" (change)="toggleDay(d, $event.checked)">{{ 'setup.day.' + d | t }}</mat-checkbox>
              }
            </div>
            <p class="help">{{ 'setup.planning.help.workingDays' | t }}</p>
          </div>
          <div class="grid2">
            <div>
              <mat-form-field>
                <mat-label>{{ 'setup.planning.hoursPerDay' | t }}</mat-label>
                <input matInput type="number" min="1" max="24" step="0.5" dir="ltr" [value]="hours()" (input)="hours.set(+val($event))" />
              </mat-form-field>
              <p class="help">{{ 'setup.planning.help.hoursPerDay' | t }}</p>
            </div>
          </div>
          @if (prodErrors().length) {
            <app-alert kind="bad">@for (e of prodErrors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
          }
          <div><button matButton="filled" type="submit">{{ 'common.save' | t }}</button></div>
        </form>
      </div>

      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); savePlanning()">
          <h2>{{ 'setup.planning.rules' | t }}</h2>
          <div class="grid2">
            @for (f of fields; track f) {
              <div>
                <mat-form-field>
                  <mat-label>{{ 'setup.planning.' + f | t }}</mat-label>
                  <input matInput type="number" dir="ltr" step="any" [value]="plan()[f]" (input)="setField(f, +val($event))" />
                </mat-form-field>
                <p class="help">{{ 'setup.planning.help.' + f | t }}</p>
              </div>
            }
          </div>
          @if (planErrors().length) {
            <app-alert kind="bad">@for (e of planErrors(); track e) { <span style="display:block">{{ ruleText(e) }}</span> }</app-alert>
          }
          <div><button matButton="filled" type="submit">{{ 'common.save' | t }}</button></div>
        </form>
      </div>
    </div>`,
})
export default class PlanningSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly week = WEEK;
  protected readonly fields = FIELDS;
  protected readonly days = signal<number[]>([...DEFAULT_SETTINGS.workingDays]);
  protected readonly hours = signal(DEFAULT_SETTINGS.hoursPerDay);
  protected readonly plan = signal<PlanningSettings>({ ...DEFAULT_PLANNING });
  protected readonly prodErrors = signal<string[]>([]);
  protected readonly planErrors = signal<string[]>([]);
  private filled = false;

  constructor() {
    inject(I18n).add(MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      this.days.set([...(s.production?.workingDays ?? DEFAULT_SETTINGS.workingDays)]);
      this.hours.set(s.production?.hoursPerDay ?? DEFAULT_SETTINGS.hoursPerDay);
      this.plan.set({ ...DEFAULT_PLANNING, ...(s.planning ?? {}) });
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected toggleDay(d: number, on: boolean): void {
    this.days.update((l) => (on ? [...new Set([...l, d])] : l.filter((x) => x !== d)).sort((a, b) => a - b));
  }
  protected setField(f: Field, v: number): void { this.plan.update((p) => ({ ...p, [f]: v })); }
  /** failedRules from the server (or ours) → Arabic/English text; an unknown rule shows as is */
  protected ruleText(rule: string): string {
    const k = 'setup.planning.err.' + rule;
    const t = this.i18n.t(k);
    return t === k ? rule : t;
  }

  protected async saveProduction(): Promise<void> {
    const err: string[] = [];
    if (!this.days().length) err.push('days');
    const h = this.hours();
    if (!(h >= 1 && h <= 24)) err.push('hours');
    this.prodErrors.set(err);
    if (err.length || !this.facade.byId('main')) return;
    try {
      await this.facade.saveProduction({ workingDays: this.days(), hoursPerDay: h });
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.prodErrors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('setup.updated'));
  }

  protected async savePlanning(): Promise<void> {
    const p = this.plan();
    const bad = FIELDS.filter((f) => { const [lo, hi] = PLANNING_LIMITS[f]; return !Number.isFinite(p[f]) || p[f] < lo || p[f] > hi; });
    this.planErrors.set(bad.map((f) => 'range.' + f));
    if (bad.length || !this.facade.byId('main')) return;
    try {
      await this.facade.savePlanning(p);
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.planErrors.set(rules); else this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('setup.updated'));
  }
}
