import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { weekDays, weekStart } from '../../domain/delivery/delivery';
import { today } from '../../domain/shared/dates';
import { JOBS, TEAMS } from '../ports/delivery.tokens';
import { STATIONS } from '../ports/production.tokens';
import { INSPECTIONS } from '../ports/quality.tokens';
import { FeedRepository } from './feed-repository';
import { OperationsApi } from './operations.api';

/** the board window the delivery screen opens with: two weeks back, five ahead (8 weeks = 56 days, under the API's 62-day range limit) */
export const jobsWindow = (now: string = today()): { from: string; to: string } => {
  const from = weekStart(now, -2);
  return { from, to: weekDays(weekStart(now, 5))[6] };
};

/**
 * Operations over the API: stations, teams, the first page of inspections (the history screen pages through the server; KPIs/Pareto are insights) and the jobs of the board window are read through the repositories;
 * writes are facade commands (ProductionFacade / QualityFacade / DeliveryFacade) with If-Match whose answer replaces the stored entity.
 */
export function provideOperationsHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: STATIONS, useFactory: () => { const a = inject(OperationsApi); return new FeedRepository(() => a.listStations()); } },
    { provide: TEAMS, useFactory: () => { const a = inject(OperationsApi); return new FeedRepository(() => a.listTeams()); } },
    { provide: INSPECTIONS, useFactory: () => { const a = inject(OperationsApi); return new FeedRepository(async () => (await a.listInspections({}, 1, 50)).items); } },
    { provide: JOBS, useFactory: () => { const a = inject(OperationsApi); return new FeedRepository(() => a.listJobs(jobsWindow())); } },
  ]);
}
