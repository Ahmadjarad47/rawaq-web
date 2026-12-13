import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal, viewChild } from '@angular/core';
import { I18n } from '../../../../core/i18n/i18n.service';
import { FilesApi } from '../../../../data/http/files.api';
import { filesErrorText } from '../../../../data/http/files.errors';
import { Attachment, AttachmentOwner, SIGNER_ROLES, SignerRole } from '../../../../domain/files/files';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../../shared/ui';
import { SignaturePad } from '../../../../shared/ui/signature-pad';
import { registerFilesI18n } from './attachments.i18n';

/**
 * The "sign" dialog (spec 15 R12): the signer's name and role (customer by default), the pad, clear and save. Saving sends the PNG to `POST /files/signatures`; the time is the server's.
 * Opens on top of another dialog (the job or ticket dialog).
 */
@Component({
  selector: 'app-signature-dialog',
  imports: [...MATERIAL_UI, Alert, Modal, SignaturePad, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="'files.signTitle' | t" [dismissable]="false" (closed)="closed.emit()">
      <div class="sig-form">
        <mat-form-field><mat-label>{{ 'files.signerName' | t }}</mat-label>
          <input matInput [value]="name()" (input)="name.set($any($event.target).value)" autocomplete="off" maxlength="80" /></mat-form-field>
        <div class="field">{{ 'files.signerRole' | t }}
          <mat-button-toggle-group [value]="role()" (change)="role.set($event.value)" hideSingleSelectionIndicator [attr.aria-label]="'files.signerRole' | t">
            @for (r of roles; track r) { <mat-button-toggle [value]="r">{{ 'files.role.' + r | t }}</mat-button-toggle> }
          </mat-button-toggle-group>
        </div>
        <app-signature-pad #pad [height]="240" [label]="'files.signTitle' | t" [hint]="'files.signHint' | t" (changed)="error.set('')" />
      </div>
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      <ng-container foot>
        <button matButton="text" type="button" (click)="pad.clear()" [disabled]="busy()">{{ 'files.clear' | t }}</button>
        <span class="grow"></span>
        <button matButton="text" type="button" (click)="closed.emit()" [disabled]="busy()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" (click)="save()" [disabled]="busy()"><mat-icon svgIcon="pen" /> {{ 'files.saveSignature' | t }}</button>
      </ng-container>
    </app-modal>`,
  styles: [`.sig-form { display: grid; gap: 10px; } .field { display: grid; gap: 6px; color: var(--mut); font-size: 13px; }`],
})
export class SignatureDialog implements OnInit {
  readonly owner = input.required<AttachmentOwner>();
  /** a name to start with (the customer of the order) */
  readonly signerName = input('');
  readonly signerRole = input<SignerRole>('customer');
  readonly signed = output<Attachment>();
  readonly closed = output<void>();

  private readonly api = inject(FilesApi);
  private readonly i18n = inject(I18n);
  private readonly pad = viewChild.required<SignaturePad>('pad');
  protected readonly roles = SIGNER_ROLES;
  protected readonly name = signal('');
  protected readonly role = signal<SignerRole>('customer');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  constructor() { registerFilesI18n(); }
  ngOnInit(): void { this.name.set(this.signerName()); this.role.set(this.signerRole()); }

  protected async save(): Promise<void> {
    if (this.name().trim().length < 2) { this.error.set(this.i18n.t('files.errName')); return; }
    if (this.pad().empty()) { this.error.set(this.i18n.t('files.errEmpty')); return; }
    this.busy.set(true);
    try {
      this.signed.emit(await this.api.sign(this.owner(), this.name(), this.role(), this.pad().toDataUrl()));
    } catch (e) {
      this.error.set(filesErrorText(e, this.i18n));
    } finally {
      this.busy.set(false);
    }
  }
}
