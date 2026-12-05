import { ChangeDetectionStrategy, Component, Injectable, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { I18n } from '../../core/i18n/i18n.service';

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <mat-dialog-content><p class="msg">{{ message }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button matButton="outlined" type="button" [mat-dialog-close]="false">{{ i18n.t('common.cancel') }}</button>
      <button matButton="filled" type="button" [mat-dialog-close]="true" cdkFocusInitial>{{ i18n.t('common.confirm') }}</button>
    </mat-dialog-actions>`,
  styles: `.msg { margin: 0; font-size: 1rem; line-height: 1.7; }`,
})
export class ConfirmDialog {
  protected readonly i18n = inject(I18n);
  protected readonly message = inject<{ message: string }>(MAT_DIALOG_DATA).message;
}

/** `confirm.ask(msg)` → Promise<boolean>, unchanged API; now a Material dialog. Provided by the admin route. */
@Injectable()
export class Confirm {
  private readonly dialog = inject(MatDialog);
  async ask(message: string): Promise<boolean> {
    const ref = this.dialog.open<ConfirmDialog, { message: string }, boolean>(ConfirmDialog, {
      data: { message },
      width: '420px',
      maxWidth: '94vw',
      role: 'alertdialog',
      panelClass: ['rq-dialog', 'rq-confirm'],
      autoFocus: 'dialog',
    });
    return (await new Promise<boolean | undefined>((r) => ref.afterClosed().subscribe(r))) === true;
  }
}
