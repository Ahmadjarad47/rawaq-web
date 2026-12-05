import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { LOOKUPS, SETTINGS, SITE_PROJECTS } from '../ports/lookups.tokens';
import { LocalRepository } from './local-repository';

export function provideLookupsMock(): EnvironmentProviders {
  const seed = () => import('../../domain/lookups/lookup');
  return makeEnvironmentProviders([
    { provide: LOOKUPS, useValue: new LocalRepository('lookups', () => seed().then((m) => m.seedLookups())) },
    { provide: SETTINGS, useValue: new LocalRepository('settings', () => seed().then((m) => m.seedSettings())) },
    { provide: SITE_PROJECTS, useValue: new LocalRepository('site-projects', () => seed().then((m) => m.seedProjects())) },
  ]);
}
