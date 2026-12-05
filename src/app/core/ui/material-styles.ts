import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';

let loading: Promise<void> | null = null;

/**
 * The Material (M3) theme CSS is a separate bundle (angular.json: admin-material, inject:false) so the public site
 * never pays for it. This guard appends its <link> the first time any admin route is entered and waits for it,
 * so the first admin paint has no unstyled flash.
 */
export function loadMaterialStyles(doc: Document): Promise<void> {
  if (loading) return loading;
  loading = new Promise<void>((resolve) => {
    if (typeof window === 'undefined') return resolve();
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'admin-material.css';
    link.dataset['rawaq'] = 'admin-material';
    link.onload = () => resolve();
    link.onerror = () => resolve(); // never block the admin on a missing theme file
    doc.head.appendChild(link);
  });
  return loading;
}

export const materialStylesGuard: CanActivateFn = () => {
  const doc = inject(DOCUMENT);
  return loadMaterialStyles(doc).then(() => true);
};
