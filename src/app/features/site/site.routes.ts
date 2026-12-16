import { isDevMode } from '@angular/core';
import { Routes } from '@angular/router';
import { SiteShell } from './shell/site-shell';

export const SITE_ROUTES: Routes = [
  {
    path: '',
    component: SiteShell,
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./home/home.page') },
      { path: 'doors', loadComponent: () => import('./doors/doors.page') },
      { path: 'doors/:id', loadComponent: () => import('./doors/door-detail.page') },
      { path: 'configurator', loadComponent: () => import('./configurator/configurator.page') },
      { path: 'projects', loadComponent: () => import('./projects/projects.page') },
      { path: 'contact', loadComponent: () => import('./contact/contact.page') },
      // the page a QR sticker on a door opens (part 19): no sign-in, never indexed
      { path: 'd/:token', loadComponent: () => import('./door/door.page') },
      // the review page a customer opens from the message after the installation (part 25): no sign-in, never indexed, no tab bar
      { path: 'review/:token', loadComponent: () => import('./review/review.page') },
      // order tracking (part 27): the lookup by order number + phone, and the private page a customer opens from the message; no sign-in, never indexed
      { path: 'track', loadComponent: () => import('./track/track-lookup.page') },
      { path: 'track/:token', loadComponent: () => import('./track/track.page') },
      // dev only: renders the marketing stills (never registered in a production build)
      ...(isDevMode() ? [{ path: 'dev/renders', loadComponent: () => import('./dev/render-studio.page') }] : []),
      // any other address: a real "page not found" inside the site layout (client rendered, never indexed)
      { path: '**', loadComponent: () => import('./not-found/not-found.page') },
    ],
  },
];
