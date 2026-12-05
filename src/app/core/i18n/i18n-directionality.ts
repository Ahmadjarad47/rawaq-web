import { Directionality } from '@angular/cdk/bidi';
import { Injectable, effect, inject } from '@angular/core';
import { I18n } from './i18n.service';

/**
 * CDK reads the document direction once. Rawaq flips ar/en at runtime, so Material overlays (dialogs, menus,
 * selects, datepickers, sliders) need a Directionality that follows the language signal.
 * Provided only in the admin routes: `{ provide: Directionality, useClass: I18nDirectionality }`.
 */
@Injectable()
export class I18nDirectionality extends Directionality {
  private readonly i18n = inject(I18n);
  constructor() {
    super();
    effect(() => {
      const dir = this.i18n.dir();
      if (this.valueSignal() !== dir) {
        this.valueSignal.set(dir);
        this.change.emit(dir);
      }
    });
  }
}
