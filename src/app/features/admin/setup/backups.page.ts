import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { OpsApi } from '../../../data/http/ops.api';
import { BACKUP_STATUS_TOKEN, BackupRunSummary, BackupsOverview, formatBytes } from '../../../domain/ops/backups';
import { Alert, MATERIAL_UI, PageHead, TPipe } from '../../../shared/ui';
import { MESSAGES } from './setup.i18n';

const DATE_TIME: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false };

/** Backups (part 26): the last backup, the last off-site copy, the last restore test and a status dot (green / yellow / red). Read only, no buttons. */
@Component({
  selector: 'app-backups-setup-page',
  imports: [PageHead, TPipe, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .status { display: flex; align-items: center; gap: .6rem; font-weight: 600; }
    .dot { inline-size: .85rem; block-size: .85rem; border-radius: 50%; flex: none; }
    .rows { display: grid; gap: .9rem; margin-block-start: 1rem; }
    .row-item { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem 1rem; }
    .label { opacity: .75; }
    .bad { color: var(--bad); }
    .never { opacity: .6; }
  `,
  template: `
    <div class="stack">
      <app-page-head [title]="'setup.nav.backups' | t" [sub]="'setup.sub.backups' | t" />
      <div class="page">
        @if (unavailable()) {
          <app-alert kind="warn">{{ 'setup.backups.unavailable' | t }}</app-alert>
        } @else if (error()) {
          <app-alert kind="bad">{{ 'setup.err.network' | t }}</app-alert>
        } @else if (overview(); as o) {
          <mat-card appearance="outlined">
            <mat-card-content>
              <div class="status" data-testid="backup-status">
                <span class="dot" [style.background]="dot()"></span>
                <span>{{ 'setup.backups.status.' + o.status | t }}</span>
              </div>
              <div class="rows">
                @for (r of rows(); track r.key) {
                  <div class="row-item" [attr.data-testid]="'backup-' + r.key">
                    <span class="label">{{ 'setup.backups.' + r.key | t }}</span>
                    @if (r.run; as run) {
                      <span [class.bad]="!run.ok">
                        {{ when(run) }}@if (size(run)) { · <span dir="ltr">{{ size(run) }}</span> }@if (!run.ok) { · {{ 'setup.backups.failed' | t }} }
                      </span>
                    } @else {
                      <span class="never">{{ 'setup.backups.never' | t }}</span>
                    }
                  </div>
                }
              </div>
            </mat-card-content>
          </mat-card>
        } @else {
          <p class="muted">{{ 'common.loading' | t }}</p>
        }
      </div>
    </div>`,
})
export default class BackupsSetupPage {
  private readonly i18n = inject(I18n);
  private readonly api = DATA_MODE === 'http' ? inject(OpsApi) : null;
  protected readonly unavailable = signal(DATA_MODE !== 'http');
  protected readonly error = signal(false);
  protected readonly overview = signal<BackupsOverview | null>(null);
  protected readonly dot = computed(() => BACKUP_STATUS_TOKEN[this.overview()?.status ?? 'stale']);
  protected readonly rows = computed(() => {
    const o = this.overview();
    return o ? [{ key: 'lastBackup', run: o.lastBackup }, { key: 'lastOffsite', run: o.lastOffsite }, { key: 'lastRestoreTest', run: o.lastRestoreTest }] : [];
  });

  constructor() {
    this.i18n.add(MESSAGES);
    this.api?.backups().then((o) => this.overview.set(o), () => this.error.set(true));
  }

  protected when(run: BackupRunSummary): string { return this.i18n.date(run.at, DATE_TIME); }
  protected size(run: BackupRunSummary): string { return formatBytes(run.sizeBytes); }
}
