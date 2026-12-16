import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { TechData } from './data/tech-data';

export const TECH_LOGIN_URL = '/tech/login';

/** the network is down as far as the browser knows */
export const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Every `/tech/**` screen (spec 17 R14): signed in, or sent to the technician sign-in with the address to come back to (the QR of the job card opens `/tech/jobs/{id}`).
 * Offline the session cannot be restored (no refresh call), so a phone that was signed in before (its `me` is cached) opens on the saved copy.
 * Every sign-out (technician or admin) clears that copy, so this only covers a technician who is still signed in and lost the network.
 */
export const techGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const data = inject(TechData);
  await auth.init();
  if (auth.isLoggedIn()) {
    // before any screen reads the cache or the queue replays: data left by another person is dropped
    await data.bindTo(auth.currentUser()?.id);
    return true;
  }
  if (isOffline()) {
    const me = await data.cachedMe();
    if (me) { data.me.set(me); return true; }
  }
  return router.createUrlTree([TECH_LOGIN_URL], { queryParams: { returnUrl: state.url } });
};

/** a returnUrl is followed only inside the technician app (never an absolute or foreign address) */
export const safeReturn = (url: string | null | undefined): string =>
  url && url.startsWith('/tech') && !url.startsWith('/tech/login') && !url.includes('//') ? url : '/tech';
