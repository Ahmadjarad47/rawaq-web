import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { IssuedPassword } from './users.facade';
import { copyText } from './users.util';

/** Shows a server-generated temporary password exactly once (new account / admin reset). Closing it discards the value. */
@Component({
  selector: 'app-temp-password-dialog',
  imports: [Modal, Alert, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './users.shared.scss',
  template: `
    <app-modal [heading]="'users.issued.' + issued().kind | t" (closed)="closed.emit()">
      <div class="stack-sm">
        <p class="muted">{{ 'users.issued.for' | t: { name: issued().name, email: issued().email } }}</p>
        <app-alert kind="ok">
          <small>{{ 'users.issued.once' | t }}</small>
          <div class="pwbox"><code dir="ltr">{{ issued().password }}</code><button matButton="outlined" type="button" (click)="copy()">{{ 'users.copy' | t }}</button></div>
        </app-alert>
      </div>
      <button foot matButton="filled" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
    </app-modal>`,
})
export class TempPasswordDialog {
  private readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  readonly issued = input.required<IssuedPassword>();
  readonly closed = output<void>();

  protected async copy(): Promise<void> {
    this.toast.show(this.i18n.t((await copyText(this.issued().password)) ? 'users.copied' : 'users.copyFailed'));
  }
}
