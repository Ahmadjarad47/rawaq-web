import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'admin', loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES) },
  { path: '', loadChildren: () => import('./features/site/site.routes').then((m) => m.SITE_ROUTES) },
  { path: '**', redirectTo: '' },
];
