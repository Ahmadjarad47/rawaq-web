import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { AUDIT, ROLES, SESSIONS, USERS } from '../ports/users.tokens';
import { LocalRepository } from './local-repository';

export function provideUsersMock(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: USERS, useValue: new LocalRepository('users', () => import('./users.seed').then((m) => m.seedUsers())) },
    { provide: ROLES, useValue: new LocalRepository('roles', () => import('./users.seed').then((m) => m.seedRoles())) },
    { provide: AUDIT, useValue: new LocalRepository('audit', () => import('./users.seed').then((m) => m.seedAudit())) },
    { provide: SESSIONS, useValue: new LocalRepository('sessions', () => import('./users.seed').then((m) => m.seedSessions())) },
  ]);
}
