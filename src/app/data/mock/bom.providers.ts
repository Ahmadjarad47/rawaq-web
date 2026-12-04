import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { BOMS } from '../ports/bom.tokens';
import { LocalRepository } from './local-repository';

export function provideBomMock(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: BOMS, useValue: new LocalRepository('boms', () => import('./bom.seed').then((m) => m.seedBoms())) }]);
}
