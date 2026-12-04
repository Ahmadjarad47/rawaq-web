import { Routes } from '@angular/router';
import { AdminShell } from './shell/admin-shell';
import { NAV } from './nav';
import { authGuard, permGuard } from '../../core/auth/auth.guard';
import { PermModule } from '../../domain/users/user';

/** Each module is a lazy default-exported page component at features/admin/<path>/<path>.page.ts */
const pages: Record<string, () => Promise<unknown>> = {
  dashboard: () => import('./dashboard/dashboard.page'),
  quotes: () => import('./quotes/quotes.page'),
  orders: () => import('./orders/orders.page'),
  customers: () => import('./customers/customers.page'),
  catalog: () => import('./catalog/catalog.page'),
  contacts: () => import('./contacts/contacts.page'),
  stock: () => import('./stock/stock.page'),
  bom: () => import('./bom/bom.page'),
  purchasing: () => import('./purchasing/purchasing.page'),
  vouchers: () => import('./vouchers/vouchers.page'),
  production: () => import('./production/production.page'),
  quality: () => import('./quality/quality.page'),
  delivery: () => import('./delivery/delivery.page'),
  accounting: () => import('./accounting/accounting.page'),
  assistant: () => import('./assistant/assistant.page'),
  users: () => import('./users/users.page'),
};

export const ADMIN_ROUTES: Routes = [
  { path: 'login', loadComponent: () => import('./login/login.page') as never },
  {
    path: '',
    component: AdminShell,
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      ...NAV.map((n) => ({ path: n.path, canActivate: [permGuard(n.path as PermModule)], loadComponent: pages[n.path] as never })),
    ],
  },
];
