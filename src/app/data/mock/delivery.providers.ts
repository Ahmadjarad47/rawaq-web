import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { JOBS, TEAMS } from '../ports/delivery.tokens';
import { LocalRepository } from './local-repository';

export function provideDeliveryMock(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: TEAMS, useValue: new LocalRepository('teams', () => import('./delivery.seed').then((m) => m.seedTeams())) },
    { provide: JOBS, useValue: new LocalRepository('jobs', () => import('./delivery.seed').then((m) => m.seedJobs())) },
  ]);
}
