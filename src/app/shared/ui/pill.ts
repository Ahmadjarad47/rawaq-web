import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatChipsModule } from '@angular/material/chips';

export type PillKind = 'neutral' | 'warn' | 'info' | 'ok' | 'bad';
/** Status badge: a non-interactive Material chip tinted by `kind` (colours in styles/admin-material.scss). */
@Component({
  selector: 'app-pill',
  imports: [MatChipsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<mat-chip class="rq-pill" [class]="'rq-pill ' + kind()" disableRipple [tabIndex]="-1"><ng-content /></mat-chip>`,
  styles: `:host { display: inline-flex; vertical-align: middle; }`,
})
export class Pill { readonly kind = input<PillKind>('neutral'); }
