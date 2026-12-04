import { inject } from '@angular/core';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { PERM_MODULES, PermModule } from '../../domain/users/user';
import { I18n } from '../i18n/i18n.service';
import { Toast } from '../toast.service';
import { AuthService } from './auth.service';

export const authGuard: CanActivateChildFn = async () => {
  // inject everything before the first await: after it we are outside the injection context
  const auth = inject(AuthService);
  const router = inject(Router);
  await auth.init();
  return auth.isLoggedIn() ? true : router.createUrlTree(['/admin/login']);
};

/** requires `<module>.view`; otherwise toast + redirect to the dashboard (or the first module the user can open) */
export const permGuard = (module: PermModule): CanActivateFn => async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const i18n = inject(I18n);
  const toast = inject(Toast);
  await auth.init();
  if (!auth.isLoggedIn()) return router.createUrlTree(['/admin/login']);
  if (auth.can(`${module}.view`)) return true;
  /** everybody may open their own profile (users page renders a self-only view) */
  if (module === 'users' && route.queryParamMap.get('open') === auth.currentUser()?.id) return true;
  toast.show(i18n.t('auth.noAccess'));
  const fallback = PERM_MODULES.find((m) => m !== module && auth.can(`${m}.view`));
  return fallback ? router.createUrlTree(['/admin', fallback]) : router.createUrlTree(['/admin/login']);
};
