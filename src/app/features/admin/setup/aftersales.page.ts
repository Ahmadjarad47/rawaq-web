import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { ASF_ERR_MESSAGES, asfErrorText } from '../../../data/http/aftersales.errors';
import { DEFAULT_AFTERSALES, MAINTENANCE_MAX_MONTHS, WARRANTY_MAX_MONTHS } from '../../../domain/aftersales/aftersales';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { MESSAGES } from '../aftersales/aftersales.i18n';
import { REVIEW_MESSAGES } from '../aftersales/reviews.i18n';
import { DEFAULT_REVIEW_SETTINGS, REVIEW_DELAY_MAX, REVIEW_LINK_MAX, REVIEW_LINK_MIN, reviewSettingsProblems } from '../../../domain/reviews/reviews';
import { SettingsFacade } from './setup.facade';
import { failedRulesOf } from './setup.errors';

/**
 * `setup/aftersales`: the default warranty months (a family without its own takes this one) and the months between maintenance reminders (0 switches them off); and (part 25) the review settings: the requests on or off,
 * the days to wait after the installation, the days the link works and the Google review link every customer sees after sending a review.
 */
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
          <h3 class="sec">{{ 'rvset.title' | t }}</h3>
          <p class="help">{{ 'rvset.sub' | t }}</p>
          <div class="field"><mat-slide-toggle [checked]="reviewsOn()" (change)="reviewsOn.set($event.checked)" [disabled]="!canEdit()">{{ 'rvset.enabled' | t }}</mat-slide-toggle></div>
          <div class="grid2">
            <div>
              <mat-form-field>
                <mat-label>{{ 'rvset.delay' | t }}</mat-label>
                <input matInput type="number" min="0" [max]="maxDelay" step="1" dir="ltr" [value]="delay()" (input)="delay.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'rvset.delayHint' | t }}</p>
            </div>
            <div>
              <mat-form-field>
                <mat-label>{{ 'rvset.valid' | t }}</mat-label>
                <input matInput type="number" [min]="minLink" [max]="maxLink" step="1" dir="ltr" [value]="linkValid()" (input)="linkValid.set(+val($event))" [disabled]="!canEdit()" />
              </mat-form-field>
              <p class="help">{{ 'rvset.validHint' | t }}</p>
            </div>
          </div>
          <div>
            <mat-form-field>
              <mat-label>{{ 'rvset.google' | t }}</mat-label>
              <input matInput type="url" dir="ltr" placeholder="https://" [value]="google()" (input)="google.set(val($event))" [disabled]="!canEdit()" />
            </mat-form-field>
            <p class="help">{{ 'rvset.googleHint' | t }}</p>
          </div>
          @if (errors().length) {
            <app-alert kind="bad">@for (e of errors(); track e) { <span style="display:block">{{ (e === 'delayDays' || e === 'linkValidDays' || e === 'googleReviewUrl' ? 'rvset.err.' : 'asfset.err.') + e | t }}</span> }</app-alert>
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
  protected readonly maxDelay = REVIEW_DELAY_MAX;
  protected readonly minLink = REVIEW_LINK_MIN;
  protected readonly maxLink = REVIEW_LINK_MAX;
  protected readonly reviewsOn = signal(DEFAULT_REVIEW_SETTINGS.enabled);
  protected readonly delay = signal(DEFAULT_REVIEW_SETTINGS.delayDays);
  protected readonly linkValid = signal(DEFAULT_REVIEW_SETTINGS.linkValidDays);
  protected readonly google = signal('');
  protected readonly errors = signal<string[]>([]);
  protected readonly saving = signal(false);
  private filled = false;

  constructor() {
    this.i18n.add(MESSAGES);
    this.i18n.add(REVIEW_MESSAGES);
    this.i18n.add(ASF_ERR_MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(asfErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      const a = { ...DEFAULT_AFTERSALES, ...(s.aftersales ?? {}) };
      this.warranty.set(a.warrantyDefaultMonths); this.interval.set(a.maintenanceIntervalMonths);
      const r = { ...DEFAULT_REVIEW_SETTINGS, ...(s.reviews ?? {}) };
      this.reviewsOn.set(r.enabled); this.delay.set(r.delayDays); this.linkValid.set(r.linkValidDays); this.google.set(r.googleReviewUrl ?? '');
    });
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  protected async save(): Promise<void> {
    const bad: string[] = [];
    if (!Number.isInteger(this.warranty()) || this.warranty() < 0 || this.warranty() > WARRANTY_MAX_MONTHS) bad.push('warrantyDefaultMonths');
    if (!Number.isInteger(this.interval()) || this.interval() < 0 || this.interval() > MAINTENANCE_MAX_MONTHS) bad.push('maintenanceIntervalMonths');
    const reviews = { enabled: this.reviewsOn(), delayDays: this.delay(), linkValidDays: this.linkValid(), googleReviewUrl: this.google().trim() || null };
    bad.push(...reviewSettingsProblems(reviews));
    this.errors.set(bad);
    if (bad.length || !this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveAftersales({ warrantyDefaultMonths: this.warranty(), maintenanceIntervalMonths: this.interval() });
      await this.facade.saveReviews(reviews);
      this.toast.show(this.i18n.t('setup.updated'));
    } catch (e) {
      const rules = failedRulesOf(e);
      if (rules.length) this.errors.set(rules); else this.toast.show(asfErrorText(e, this.i18n), 5000);
    } finally { this.saving.set(false); }
  }
}
