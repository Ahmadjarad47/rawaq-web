import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-empty',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="empty"><div class="ei"><mat-icon [svgIcon]="icon()" /></div><b>{{ title() }}</b><p>{{ text() }}</p><ng-content /></div>`,
  styles: `.ei mat-icon { inline-size: 26px; block-size: 26px; }`,
})
export class Empty {
  readonly icon = input('orders');
  readonly title = input.required<string>();
  readonly text = input('');
}
