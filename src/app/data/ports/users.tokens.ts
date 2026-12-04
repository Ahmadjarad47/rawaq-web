import { repoToken } from './repository';
import { AuditEntry, Role, Session, User } from '../../domain/users/user';

export const USERS = repoToken<User>('users');
export const ROLES = repoToken<Role>('roles');
export const AUDIT = repoToken<AuditEntry>('audit');
export const SESSIONS = repoToken<Session>('sessions');
