import { Routes } from '@angular/router';
import { techGuard } from './tech.guard';

/** the technician app (part 17): its own light mobile shell, no admin layout, no Material; every screen lazy */
export const TECH_ROUTES: Routes = [
  { path: 'login', loadComponent: () => import('./login/tech-login.page') },
  {
    path: '',
    loadComponent: () => import('./shell/tech-shell'),
    canActivate: [techGuard],
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./agenda/agenda.page') },
      { path: 'jobs/:id', loadComponent: () => import('./job/job.page') },
      { path: 'visits/:id', loadComponent: () => import('./visit/visit.page') },
      { path: 'surveys', loadComponent: () => import('./surveys/surveys.page') },
      { path: 'surveys/new', loadComponent: () => import('./surveys/survey-edit.page') },
      { path: 'surveys/:id', loadComponent: () => import('./surveys/survey-edit.page') },
      { path: 'profile', loadComponent: () => import('./profile/profile.page') },
      { path: '**', redirectTo: '' },
    ],
  },
];
