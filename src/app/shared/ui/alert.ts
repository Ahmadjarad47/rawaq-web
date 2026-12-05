import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export type AlertKind = 'info' | 'ok' | 'warn' | 'bad';
/** Inline message box (replaces `<p class="alert bad">`). `<app-alert kind="bad">text</app-alert>` */
@Component({
  selector: 'app-alert',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class]': '"rq-alert " + kind()', '[attr.role]': 'kind() === "bad" || kind() === "warn" ? "alert" : "status"' },
  template: `<mat-icon [svgIcon]="kind() === 'ok' ? 'check' : kind() === 'info' ? 'history' : 'shield'" /><div class="body"><ng-content /></div>`,
})
export class Alert { readonly kind = input<AlertKind>('info'); }
