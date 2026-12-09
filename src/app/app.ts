import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ContextMenu } from './shared/ui/context-menu';
import { I18n } from './core/i18n/i18n.service';
import { Theme } from './core/theme/theme.service';
import { COMMON } from './i18n/common';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, ContextMenu],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<router-outlet /><app-context-menu />`,
})
export class App {
  constructor() {
    inject(I18n).add(COMMON);
    inject(Theme); // applies persisted theme
  }
}
