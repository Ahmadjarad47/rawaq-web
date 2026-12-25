import { ApiError } from '../../data/http/api-client';

/** API problem codes (`Area.Reason`) -> i18n keys (auth.i18n.ts / users.i18n.ts) */
const KEYS: Record<string, string> = {
  'Auth.InvalidCredentials': 'auth.err.invalid',
  'Auth.AccountLocked': 'auth.err.locked',
  'Auth.AccountSuspended': 'auth.err.suspended',
  'Auth.RefreshInvalid': 'idn.err.session',
  'Auth.PasswordChangeRequired': 'idn.err.pwdRequired',
  'Auth.MfaCodeWrong': 'auth.err.badCode',
  'Auth.MfaSetupRequired': 'auth.2f.must',
  'Auth.MfaNotStarted': 'auth.2f.restart',
  'Auth.MfaNotEnabled': 'auth.2f.notOn',
  'Auth.MfaMandatory': 'auth.2f.mandatory',
  'Auth.MfaOwnReset': 'auth.2f.ownReset',
  'RateLimit.Exceeded': 'idn.err.rate',
  'Concurrency.Stale': 'idn.err.stale',
  'Network.Unreachable': 'idn.err.network',
  'User.WeakPassword': 'idn.err.weak',
  'User.WrongPassword': 'idn.err.wrongPwd',
  'User.PasswordReused': 'idn.err.reused',
  'User.EmailTaken': 'users.err.emailTaken',
  'User.EmailInvalid': 'users.err.email',
  'User.LastActiveOwner': 'users.err.lastOwner',
  'User.CannotTargetSelf': 'users.err.self',
  'User.OwnerOverridesNotAllowed': 'idn.err.ownerOverrides',
  'User.NotLocked': 'idn.err.notLocked',
  'User.AlreadyActive': 'idn.err.alreadyActive',
  'User.NotFound': 'idn.err.notFound',
  'Role.NotFound': 'idn.err.notFound',
  'Role.SystemRoleLocked': 'users.err.systemRole',
  'Role.ReassignRequired': 'users.err.reassign',
  'Role.NameTaken': 'idn.err.roleNameTaken',
  'Identity.BeyondOwnPermissions': 'idn.err.beyond',
  'Session.CannotRevokeCurrent': 'idn.err.currentSession',
};

export const isStale = (e: unknown): boolean => {
  const a = ApiError.from(e);
  return a.status === 412 || a.code === 'Concurrency.Stale';
};

/** i18n key explaining an API failure; unknown codes fall back to a generic message */
export function identityErrorKey(e: unknown): string {
  const a = ApiError.from(e);
  if (KEYS[a.code]) return KEYS[a.code];
  if (a.status === 412) return 'idn.err.stale';
  if (a.status === 429) return 'idn.err.rate';
  if (a.status === 403) return 'idn.err.forbidden';
  if (a.status === 404) return 'idn.err.notFound';
  if (a.status === 0) return 'idn.err.network';
  return 'idn.err.generic';
}

/** the rules the server reports as failing for `User.WeakPassword` (`failedRules`) */
export function failedRules(e: unknown): string[] {
  const b = ApiError.from(e).body as { failedRules?: unknown } | undefined;
  return Array.isArray(b?.failedRules) ? (b.failedRules as unknown[]).filter((x): x is string => typeof x === 'string') : [];
}
