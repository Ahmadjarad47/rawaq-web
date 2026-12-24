import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { TRK_ERR_MESSAGES, trackingErrorText } from '../../../data/http/tracking.errors';
import { DEFAULT_TRACKING_SETTINGS, TrackingSettings } from '../../../domain/tracking/tracking';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { TRACKING_MESSAGES } from '../tracking/tracking.i18n';
import { SettingsFacade } from './setup.facade';

type Key = keyof TrackingSettings;

/** `setup/tracking` (part 27): the automatic tracking messages and whether the public tracking page shows the payment state and the remaining amount. */
@Component({
  selector: 'app-tracking-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .help { margin: 0; font-size: .85rem; opacity: .75; }
    .toggles { display: grid; gap: .9rem; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'trkset.title' | t" [sub]="'trkset.sub' | t" />
      <div class="page">
        <form class="stack" (submit)="$event.preventDefault(); save()">
          @if (!canEdit()) { <app-alert kind="info">{{ 'trkset.readonly' | t }}</app-alert> }
          <h3 class="sec">{{ 'trkset.msgs' | t }}</h3>
          <p class="help">{{ 'trkset.msgsHint' | t }}</p>
          <div class="toggles">
            @for (k of messageKeys; track k) {
              <mat-slide-toggle [checked]="value()[k]" (change)="set(k, $event.checked)" [disabled]="!canEdit()">{{ 'trkset.' + k | t }}</mat-slide-toggle>
            }
          </div>
          <h3 class="sec">{{ 'trkset.page' | t }}</h3>
          <div class="toggles">
            <mat-slide-toggle [checked]="value().showBalance" (change)="set('showBalance', $event.checked)" [disabled]="!canEdit()">{{ 'trkset.showBalance' | t }}</mat-slide-toggle>
            <p class="help">{{ 'trkset.showBalanceHint' | t }}</p>
          </div>
          @if (canEdit()) { <div><button matButton="filled" type="submit" [disabled]="saving()">{{ 'common.save' | t }}</button></div> }
        </form>
      </div>
    </div>`,
})
export default class TrackingSetupPage {
  private readonly facade = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly canEdit = computed(() => this.can('setup.edit'));
  protected readonly messageKeys: Key[] = ['msgCreated', 'msgProduction', 'msgQuality', 'msgReady', 'msgScheduled', 'msgDelivered', 'msgInstalled'];
  protected readonly value = signal<TrackingSettings>(DEFAULT_TRACKING_SETTINGS);
  protected readonly saving = signal(false);
  private filled = false;

  constructor() {
    this.i18n.add(TRACKING_MESSAGES);
    this.i18n.add(TRK_ERR_MESSAGES);
    void this.facade.loadAdmin().catch((e) => this.toast.show(trackingErrorText(e, this.i18n)));
    effect(() => {
      const s = this.facade.byId('main');
      if (!s || this.filled) return;
      this.filled = true;
      this.value.set({ ...DEFAULT_TRACKING_SETTINGS, ...(s.tracking ?? {}) });
    });
  }

  protected set(k: Key, on: boolean): void { this.value.update((v) => ({ ...v, [k]: on })); }

  protected async save(): Promise<void> {
    if (!this.facade.byId('main') || this.saving()) return;
    this.saving.set(true);
    try {
      await this.facade.saveTracking(this.value());
      this.toast.show(this.i18n.t('setup.updated'));
    } catch (e) { this.toast.show(trackingErrorText(e, this.i18n), 5000); } finally { this.saving.set(false); }
  }
}
