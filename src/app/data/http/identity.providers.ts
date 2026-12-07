import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { AuditEntry, Role, Session, User } from '../../domain/users/user';
import { Repository } from '../ports/repository';
import { AUDIT, ROLES, SESSIONS, USERS } from '../ports/users.tokens';
import { ApiClient } from './api-client';
import { HttpRepository } from './http-repository';
import { RoleDto, SessionDto, UserDto, roleFromDto, sessionFromDto, userFromDto } from './identity.mapper';

/**
 * The audit log is keyset paged and filtered by the server, so the facade drives it through IdentityApi ("load more");
 * the store behind the AUDIT token stays empty. Writes are never issued from the client (the server writes the trail).
 */
class NoRepository<T extends { id: string }> implements Repository<T> {
  async list(): Promise<T[]> { return []; }
  async get(): Promise<T | undefined> { return undefined; }
  async save(): Promise<T> { throw new Error('read-only over HTTP'); }
  async remove(): Promise<void> { throw new Error('read-only over HTTP'); }
  async replaceAll(): Promise<void> { throw new Error('read-only over HTTP'); }
}

/**
 * Identity over the .NET API. Reads go through repositories (list only: GET /users pages of 200, /roles and /sessions are
 * arrays). Writes are explicit commands on IdentityApi (suspend, reset-password, ...), so save/remove are never used.
 */
export function provideIdentityHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: USERS, useFactory: () => new HttpRepository<User, UserDto>(inject(ApiClient), { path: '/users', fromDto: userFromDto, query: { sort: 'name' } }) },
    { provide: ROLES, useFactory: () => new HttpRepository<Role, RoleDto>(inject(ApiClient), { path: '/roles', fromDto: roleFromDto }) },
    { provide: SESSIONS, useFactory: () => new HttpRepository<Session, SessionDto>(inject(ApiClient), { path: '/sessions', fromDto: sessionFromDto }) },
    { provide: AUDIT, useValue: new NoRepository<AuditEntry>() },
  ]);
}
