import { inject } from '@angular/core';
import { PermKey } from '../../domain/users/user';
import { AuthService } from './auth.service';

/** for components: `protected readonly can = permChecker();` then `@if (can('orders.create')) { ... }` in the template (reactive: reads the permission signal) */
export const permChecker = (): ((key: PermKey) => boolean) => {
  const auth = inject(AuthService);
  return (key) => auth.can(key);
};
