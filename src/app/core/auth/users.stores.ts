import { Injectable, inject } from '@angular/core';
import { EntityStore } from '../../data/entity-store';
import { AUDIT, ROLES, SESSIONS, USERS } from '../../data/ports/users.tokens';
import { AuditEntry, Role, Session, User } from '../../domain/users/user';

@Injectable({ providedIn: 'root' }) export class UsersStore extends EntityStore<User> { constructor() { super(inject(USERS)); } }
@Injectable({ providedIn: 'root' }) export class RolesStore extends EntityStore<Role> { constructor() { super(inject(ROLES)); } }
@Injectable({ providedIn: 'root' }) export class SessionsStore extends EntityStore<Session> { constructor() { super(inject(SESSIONS)); } }
@Injectable({ providedIn: 'root' }) export class AuditStore extends EntityStore<AuditEntry> { constructor() { super(inject(AUDIT)); } }
