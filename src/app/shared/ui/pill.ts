import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type PillKind = 'neutral' | 'warn' | 'info' | 'ok' | 'bad';
@Component({
  selector: 'app-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="pill" [class]="'pill ' + (kind() === 'neutral' ? '' : kind())"><ng-content /></span>`,
})
export class Pill { readonly kind = input<PillKind>('neutral'); }
