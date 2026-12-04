import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { STATIONS } from '../ports/production.tokens';
import { LocalRepository } from './local-repository';

export function provideProductionMock(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: STATIONS, useValue: new LocalRepository('stations', () => import('./production.seed').then((m) => m.seedStations())) }]);
}
