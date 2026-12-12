import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { documentErrorText } from '../../../data/http/document.service';
import { TeamPerformanceApi } from '../../../data/http/team-performance.api';
import { PERIOD_PRESETS, PeriodPreset, TEAM_KIND_FILTERS, TeamKindFilter, TeamPerformanceRow, TeamPerformanceTotal, onTimeTone, ratingStars } from '../../../domain/delivery/team-performance';
import { Alert, Empty, ExportFormat, ExportMenu, KwdPipe, MATERIAL_UI, Pill, PillKind, TPipe } from '../../../shared/ui';
import { CommissionModal } from './commission.modal';
import { TeamJobsModal } from './team-jobs.modal';
import { TeamPerformanceFacade } from './team-performance.facade';
import { MESSAGES } from './team-performance.i18n';

const isoDay = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
const toDate = (iso: string): Date | null => (iso ? new Date(iso + 'T00:00:00') : null);

/**
 * "أداء الفرق" (part 24): the period and kind pickers, four KPI cards, the table of the teams with the on-time bar, the rating stars and (for accounting.view) the commission,
 * a side panel with one team's jobs, the server Excel/CSV export and the commission rates (accounting.edit).
 */
@Component({
  selector: 'app-team-performance-tab',
  imports: [...MATERIAL_UI, Alert, Empty, ExportMenu, KwdPipe, Pill, TPipe, TeamJobsModal, CommissionModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './team-performance.tab.html',
  styleUrl: './team-performance.tab.scss',
})
export class TeamPerformanceTab {
  protected readonly f = inject(TeamPerformanceFacade);
  private readonly api = inject(TeamPerformanceApi);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly presets = PERIOD_PRESETS;
  protected readonly kinds = TEAM_KIND_FILTERS;
  protected readonly open = signal<TeamPerformanceRow | null>(null);
  protected readonly settingsOpen = signal(false);
  protected readonly exporting = signal(false);

  protected readonly report = this.f.report;
  protected readonly fromDate = computed(() => toDate(this.f.from()));
  protected readonly toDate = computed(() => toDate(this.f.to()));
  protected readonly commissionVisible = computed(() => this.report()?.commissionVisible ?? false);
  protected readonly cols = computed(() => ['team', 'done', 'onTime', 'failed', 'rescheduled', 'perDay', 'tickets', 'rating', ...(this.commissionVisible() ? ['commission'] : [])]);
  protected readonly all = computed<TeamPerformanceTotal | null>(() => this.report()?.totals.all ?? null);

  constructor() {
    this.i18n.add(MESSAGES);
    void this.f.ensure();
  }

  protected setPreset(p: PeriodPreset): void { this.f.setPreset(p); }
  protected setFrom(d: Date | null): void { if (d) this.f.setRange(isoDay(d), this.f.to()); }
  protected setTo(d: Date | null): void { if (d) this.f.setRange(this.f.from(), isoDay(d)); }
  protected setKind(k: TeamKindFilter): void { this.f.setKind(k); }
  protected name(r: TeamPerformanceRow): string { return this.i18n.pick(r.name, r.nameEn ?? r.name); }
  protected pct(n: number | null): string { return n === null ? '—' : this.i18n.number(n, 1) + '%'; }
  protected tone(pct: number | null): PillKind { return onTimeTone(pct); }
  protected barTone(pct: number | null): string { return 'tone-' + onTimeTone(pct); }
  protected stars(avg: number): string { const s = ratingStars(avg); return '★'.repeat(s.full) + (s.half ? '½' : ''); }
  protected perDay(n: number | null): string { return n === null ? '—' : this.i18n.number(n, 2); }

  protected async exportAs(format: ExportFormat): Promise<void> {
    if (this.exporting() || !this.f.rangeValid()) return;
    this.exporting.set(true);
    try {
      await this.api.export({ from: this.f.from(), to: this.f.to(), kind: this.f.kind() }, format);
      this.toast.show(this.i18n.t('tp.exported'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  protected onRatesSaved(): void { void this.f.refresh(); }
}
