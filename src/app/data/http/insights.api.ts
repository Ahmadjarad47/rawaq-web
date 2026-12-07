import { Injectable, inject } from '@angular/core';
import { EtaSnapshot } from '../../domain/planning/eta-engine';
import { Period } from '../../domain/accounting/accounting';
import { today } from '../../domain/shared/dates';
import { ApiClient } from './api-client';
import {
  AgingDto, AgingReport, DashboardDto, DashboardInsights, DeliveryInsightsDto, DeliveryKpis, EtaSnapshotDto, MonthDto, MonthPoint, ProfitDto, ProfitReport,
  QualityInsightsDto, QualityReport, agingFromDto, dashboardFromDto, deliveryFromDto, etaSnapshotFromDto, monthsFromDto, profitFromDto, qualityInsightsFromDto,
} from './insights.mapper';

/**
 * Read-only reports (docs/modules/09-insights.md). Every authenticated report revalidates with its last ETag (`If-None-Match` -> 304 keeps the body we hold);
 * the ETA snapshot is anonymous, so the public pages (and the prerender) read it without a token.
 */
@Injectable({ providedIn: 'root' })
export class InsightsApi {
  private readonly api = inject(ApiClient);

  async dashboard(): Promise<DashboardInsights> { return dashboardFromDto(await this.api.getRevalidated<DashboardDto>('/insights/dashboard')); }
  /** the last `months` months (1..36) ending with `end` (`YYYY-MM`, the current month by default), oldest first */
  async monthly(months = 12, end?: string): Promise<MonthPoint[]> { return monthsFromDto(await this.api.getRevalidated<MonthDto[]>('/insights/revenue/monthly', { months, end })); }
  async profit(period: Period, customerLimit = 8): Promise<ProfitReport> { return profitFromDto(await this.api.getRevalidated<ProfitDto>('/insights/profit', { period, customerLimit })); }
  async receivablesAging(): Promise<AgingReport> { return agingFromDto(await this.api.getRevalidated<AgingDto>('/insights/receivables-aging')); }
  /** KPIs + Pareto over the inspection date range (`from`/`to`, both inclusive; none = all history) */
  async quality(from?: string, to?: string): Promise<QualityReport> { return qualityInsightsFromDto(await this.api.getRevalidated<QualityInsightsDto>('/insights/quality', { from, to })); }
  async delivery(date?: string): Promise<DeliveryKpis> { return deliveryFromDto(await this.api.getRevalidated<DeliveryInsightsDto>('/insights/delivery', { date })); }
  /** anonymous: stock levels per material key, queue load, station capacity; merged with the client constants */
  async etaSnapshot(): Promise<EtaSnapshot> { return etaSnapshotFromDto(await this.api.get<EtaSnapshotDto>('/public/eta-snapshot'), today()); }
}
