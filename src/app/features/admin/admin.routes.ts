import { Routes } from '@angular/router';
import { AdminShell } from './shell/admin-shell';
import { NAV, permOf } from './nav';
import { authGuard, permGuard, signedInGuard } from '../../core/auth/auth.guard';
import { SETUP_ROUTES } from './setup/setup.config';
import { materialStylesGuard } from '../../core/ui/material-styles';
import { provideAdminMaterial } from '../../core/ui/material-providers';
import { Toast } from '../../core/toast.service';
import { Confirm } from '../../shared/ui/confirm';
import { LiveEvents } from '../../core/live-events.service';
import { provideLiveHandlers } from './live-topics';
import { SendMessageService } from './messages/send-message';

/** Each module is a lazy default-exported page component at features/admin/<path>/<path>.page.ts */
const pages: Record<string, () => Promise<unknown>> = {
  dashboard: () => import('./dashboard/dashboard.page'),
  quotes: () => import('./quotes/quotes.page'),
  surveys: () => import('./surveys/surveys.page'),
  orders: () => import('./orders/orders.page'),
  projects: () => import('./projects/projects.page'),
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
  messages: () => import('./messages/messages.page'),
  aftersales: () => import('./aftersales/aftersales.page'),
  users: () => import('./users/users.page'),
};

const setupPages: Record<string, () => Promise<unknown>> = {
  lookup: () => import('./setup/lookup.page'),
  sizes: () => import('./setup/sizes.page'),
  projects: () => import('./setup/projects.page'),
  contact: () => import('./setup/contact.page'),
  planning: () => import('./setup/planning.page'),
  company: () => import('./setup/company.page'),
  backups: () => import('./setup/backups.page'),
  messaging: () => import('./setup/messaging.page'),
  templates: () => import('./setup/templates.page'),
  quotes: () => import('./setup/quotes.page'),
  aftersales: () => import('./setup/aftersales.page'),
  tracking: () => import('./setup/tracking.page'),
  files: () => import('./setup/files.page'),
  photos: () => import('./setup/photos.page'),
};

/** Material services (Overlay, MatDialog, snack bar, Directionality, date adapter) live in this route injector, so the public site never loads them */
const ADMIN_ROOT: Routes = [
  { path: 'login', loadComponent: () => import('./login/login.page') as never },
  { path: 'change-password', canActivate: [signedInGuard], loadComponent: () => import('./change-password/change-password.page') as never },
  { path: 'two-step', canActivate: [signedInGuard], loadComponent: () => import('./two-step/two-step.page') as never },
  {
    path: '',
    component: AdminShell,
    canActivateChild: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'projects/:id', canActivate: [permGuard('orders')], loadComponent: () => import('./projects/project-detail.page') as never },
      ...NAV.filter((n) => !n.path.startsWith('setup/')).map((n) => ({ path: n.path, canActivate: [permGuard(permOf(n))], loadComponent: pages[n.path] as never, data: { preload: true } })),
      { path: 'surveys/:id', canActivate: [permGuard('quotes')], loadComponent: () => import('./surveys/survey-editor.page') as never, data: { preload: true } },
      // master data & site content: setup/<slug> (see setup/setup.config.ts)
      { path: 'setup', pathMatch: 'full', redirectTo: 'setup/door-types' },
      ...SETUP_ROUTES.map((r) => ({ path: 'setup/' + r.slug, canActivate: [permGuard('setup')], loadComponent: setupPages[r.page] as never, data: { slug: r.slug, preload: true } })),
    ],
  },
];

export const ADMIN_ROUTES: Routes = [
  { path: '', providers: [provideAdminMaterial(), Toast, Confirm, SendMessageService, provideLiveHandlers(), LiveEvents], canActivate: [materialStylesGuard], children: ADMIN_ROOT },
];
