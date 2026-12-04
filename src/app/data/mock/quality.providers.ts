import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { INSPECTIONS } from '../ports/quality.tokens';
import { LocalRepository } from './local-repository';

export function provideQualityMock(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: INSPECTIONS, useValue: new LocalRepository('inspections', () => import('./quality.seed').then((m) => m.seedInspections())) }]);
}
