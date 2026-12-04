import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { QUOTES } from '../ports/quotes.tokens';
import { LocalRepository } from './local-repository';

export function provideQuotesMock(): EnvironmentProviders {
  return makeEnvironmentProviders([{ provide: QUOTES, useValue: new LocalRepository('quotes', () => import('./quotes.seed').then((m) => m.seedQuotes())) }]);
}
