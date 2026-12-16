import { Directionality } from '@angular/cdk/bidi';
import { Overlay } from '@angular/cdk/overlay';
import { EnvironmentProviders, Provider, effect, inject, provideEnvironmentInitializer } from '@angular/core';
import { DateAdapter, provideNativeDateAdapter } from '@angular/material/core';
import { MAT_DIALOG_DEFAULT_OPTIONS, MatDialog } from '@angular/material/dialog';
import { MAT_FORM_FIELD_DEFAULT_OPTIONS } from '@angular/material/form-field';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { MAT_SNACK_BAR_DEFAULT_OPTIONS, MatSnackBar } from '@angular/material/snack-bar';
import { MAT_TOOLTIP_DEFAULT_OPTIONS } from '@angular/material/tooltip';
import { I18n } from '../i18n/i18n.service';
import { I18nDirectionality } from '../i18n/i18n-directionality';
import { registerRawaqIcons } from './icons';
import { I18nPaginatorIntl } from './paginator-intl';

/** Everything Angular Material needs in the admin area (route-level providers of the `admin` route). */
export function provideAdminMaterial(): (Provider | EnvironmentProviders)[] {
  return [
    { provide: Directionality, useClass: I18nDirectionality },
    // paginator labels and range in Arabic / English (Material ships English only)
    { provide: MatPaginatorIntl, useClass: I18nPaginatorIntl },
    // route-scoped so they pick up the live Directionality above (root-scoped copies would freeze the initial direction)
    Overlay,
    MatDialog,
    MatSnackBar,
    provideNativeDateAdapter(),
    provideEnvironmentInitializer(() => {
      registerRawaqIcons();
      const adapter = inject(DateAdapter);
      const i18n = inject(I18n);
      effect(() => adapter.setLocale(i18n.locale()));
    }),
    { provide: MAT_FORM_FIELD_DEFAULT_OPTIONS, useValue: { appearance: 'outline', subscriptSizing: 'dynamic', floatLabel: 'always' } },
    { provide: MAT_TOOLTIP_DEFAULT_OPTIONS, useValue: { showDelay: 400, hideDelay: 0, touchendHideDelay: 1200 } },
    { provide: MAT_SNACK_BAR_DEFAULT_OPTIONS, useValue: { duration: 2400, horizontalPosition: 'center', verticalPosition: 'bottom' } },
    { provide: MAT_DIALOG_DEFAULT_OPTIONS, useValue: { autoFocus: 'first-tabbable', restoreFocus: true, hasBackdrop: true } },
  ];
}
