import { inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { ICON_PATHS } from '../../shared/ui/icon';

/** Registers every Rawaq line icon as a Material SVG icon: <mat-icon svgIcon="plus" />. No icon font is downloaded. */
export function registerRawaqIcons(): void {
  const reg = inject(MatIconRegistry);
  const san = inject(DomSanitizer);
  for (const [name, d] of Object.entries(ICON_PATHS)) {
    reg.addSvgIconLiteral(
      name,
      san.bypassSecurityTrustHtml(
        `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`,
      ),
    );
  }
}
