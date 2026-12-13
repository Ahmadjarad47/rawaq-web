import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { DATA_MODE } from '../../../data/data.config';
import { TeamPerformanceApi } from '../../../data/http/team-performance.api';
import { today } from '../../../domain/shared/dates';
import { PeriodPreset, TeamKindFilter, TeamPerformanceReport, isRangeValid, periodFor } from '../../../domain/delivery/team-performance';

/**
 * The team performance report of the delivery screen (part 24): the period (a preset or a custom range), the kind filter and the server's report for them.
 * Only over the API and only for who holds delivery.view. A change of the period or kind reads again; a live `jobs`/`teams` event calls `refresh()` once the tab was opened,
 * and `tick` tells the tab to reload what it shows besides the report (the open team's jobs).
 */
@Injectable({ providedIn: 'root' })
export class TeamPerformanceFacade {
  private readonly api = DATA_MODE === 'http' ? inject(TeamPerformanceApi) : null;
  private readonly auth = inject(AuthService);
  private started = false;
  private seq = 0;

  readonly preset = signal<PeriodPreset>('thisMonth');
  readonly from = signal(periodFor('thisMonth', today()).from);
  readonly to = signal(periodFor('thisMonth', today()).to);
  readonly kind = signal<TeamKindFilter>('');
  readonly report = signal<TeamPerformanceReport | null>(null);
  readonly loading = signal(false);
  readonly failed = signal(false);
  readonly tick = signal(0);
  readonly available = computed(() => !!this.api && this.auth.can('delivery.view'));
  readonly rangeValid = computed(() => isRangeValid(this.from(), this.to()));

  /** the first read; later calls re-read only when asked */
  ensure(): Promise<void> { return this.started ? Promise.resolve() : this.refresh(); }

  setPreset(p: PeriodPreset): void {
    this.preset.set(p);
    if (p !== 'custom') { const r = periodFor(p, today()); this.from.set(r.from); this.to.set(r.to); }
    if (this.rangeValid()) void this.refresh();
  }
  setRange(from: string, to: string): void {
    this.preset.set('custom');
    this.from.set(from);
    this.to.set(to);
    if (this.rangeValid()) void this.refresh();
  }
  setKind(k: TeamKindFilter): void { this.kind.set(k); void this.refresh(); }
  /** a live change of the jobs or the teams: re-read the report, but only once the tab was opened */
  async refreshIfOpen(): Promise<void> { if (this.started) await this.refresh(); }

  async refresh(): Promise<void> {
    const api = this.api;
    if (!api || !this.available()) return;
    this.started = true;
    if (!this.rangeValid()) { this.failed.set(false); return; }
    const n = ++this.seq;
    this.loading.set(true);
    try {
      const r = await api.report({ from: this.from(), to: this.to(), kind: this.kind() });
      if (n !== this.seq) return;
      this.report.set(r);
      this.failed.set(false);
    } catch {
      if (n === this.seq) this.failed.set(true);
    } finally {
      if (n === this.seq) { this.loading.set(false); this.tick.update((t) => t + 1); }
    }
  }
}
