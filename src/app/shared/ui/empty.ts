import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Icon } from './icon';

@Component({
  selector: 'app-empty',
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="empty"><div class="ei"><app-icon [name]="icon()" [size]="26" /></div><b>{{ title() }}</b><p>{{ text() }}</p><ng-content /></div>`,
})
export class Empty {
  readonly icon = input('orders');
  readonly title = input.required<string>();
  readonly text = input('');
}
