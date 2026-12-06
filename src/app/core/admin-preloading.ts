import { Injectable, inject } from '@angular/core';
import { PreloadingStrategy, Route, Router } from '@angular/router';
import { Observable, of } from 'rxjs';

/**
 * Preloads only routes marked `data: { preload: true }` (the admin pages), and only once the user is inside the
 * admin, so a tab click never waits for its chunk and the public site never downloads admin code.
 */
@Injectable({ providedIn: 'root' })
export class AdminPreloading implements PreloadingStrategy {
  private readonly router = inject(Router);

  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return route.data?.['preload'] && this.router.url.startsWith('/admin') ? load() : of(null);
  }
}
