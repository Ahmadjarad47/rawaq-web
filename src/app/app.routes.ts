import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: 'admin', loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES) },
  // the technician app (part 17): its own mobile shell, before the public site's catch-all shell
  { path: 'tech', loadChildren: () => import('./features/tech/tech.routes').then((m) => m.TECH_ROUTES) },
  // the public site; its own `**` child shows the "page not found" page
  { path: '', loadChildren: () => import('./features/site/site.routes').then((m) => m.SITE_ROUTES) },
];
