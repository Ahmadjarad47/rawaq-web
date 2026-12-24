import { ChangeDetectionStrategy, Component, Injectable, Injector, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { MessagingApi } from '../../../data/http/messaging.api';
import { MessageDetail, MessageLang, SendMessageRequest } from '../../../domain/messaging/messaging';
import { Alert, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { MESSAGES } from './messages.i18n';
import { messagingErrorText } from './messaging.errors';
import { openWhatsApp } from './whatsapp';

/** What a page passes to open the dialog. `textVar` names the template variable the user types (first step); without it the message is created at once. */
export interface SendMessageData {
  templateCode: string;
  customerId?: string;
  to?: { name: string; phone?: string; email?: string };
  /** shown in the header ("to ...") */
  recipientLabel?: string;
  lang?: MessageLang;
  vars?: Record<string, string>;
  subjectType?: string;
  subjectId?: string;
  textVar?: string;
  /** `email`: a subject can be typed and the server sends it; without it the message goes by WhatsApp */
  channel?: 'email';
  /** a message that already exists (part 22: the reminder of a quote is queued by the quotes API): the dialog opens on its second step and does not create another one */
  messageId?: string;
}
/** what the dialog answers when it closes: the message that was created (and whether it was marked sent) */
export interface SendMessageResult { id: string; status: string }

@Component({
  selector: 'app-send-message',
  imports: [TPipe, Alert, Pill, MatDialogModule, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .body { white-space: pre-wrap; margin: 0; padding: .9rem 1rem; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); line-height: 1.8; }
    .stack { display: grid; gap: 1rem; min-inline-size: min(34rem, 80vw); }
    mat-form-field { inline-size: 100%; }
    h2 { margin: 0; }
  `,
  template: `
    <h2 mat-dialog-title>{{ (data.channel === 'email' ? 'send.emailTitle' : 'send.title') | t }}@if (data.recipientLabel) { <small class="muted"> · {{ data.recipientLabel }}</small> }</h2>
    <mat-dialog-content>
      <div class="stack">
        @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
        @if (!message() && !data.messageId) {
          @if (data.channel === 'email') {
            <mat-form-field>
              <mat-label>{{ 'send.subject' | t }}</mat-label>
              <input matInput maxlength="120" [value]="subject()" (input)="subject.set(val($event))" [disabled]="busy()" />
              <mat-hint>{{ 'send.subjectHint' | t }}</mat-hint>
            </mat-form-field>
          }
          @if (data.textVar) {
            <mat-form-field>
              <mat-label>{{ 'send.text' | t }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="3" [value]="text()" (input)="text.set(val($event))" [disabled]="busy()"></textarea>
              <mat-hint>{{ 'send.textHint' | t }}</mat-hint>
            </mat-form-field>
          }
          <mat-form-field>
            <mat-label>{{ 'send.lang' | t }}</mat-label>
            <mat-select [value]="lang()" (selectionChange)="lang.set($event.value)" [disabled]="busy()">
              <mat-option value="">{{ 'send.langAuto' | t }}</mat-option>
              <mat-option value="ar">{{ 'msg.lang.ar' | t }}</mat-option>
              <mat-option value="en">{{ 'msg.lang.en' | t }}</mat-option>
            </mat-select>
          </mat-form-field>
        } @else if (!message()) {
          <p class="muted" role="status">{{ 'common.loading' | t }}</p>
        } @else if (message(); as m) {
          <div class="row"><app-pill>{{ 'msg.channel.' + m.channel | t }}</app-pill><b>{{ m.toName }}</b>@if (m.channel === 'email') { <span class="mono muted" dir="ltr">{{ m.toEmail }}</span> } @else if (m.toPhone) { <span class="mono muted" dir="ltr">{{ m.toPhone }}</span> }</div>
          <div>
            <h2>{{ 'send.rendered' | t }}</h2>
            <p class="body" [attr.dir]="m.lang === 'ar' ? 'rtl' : 'ltr'">{{ m.body }}</p>
          </div>
          @if (m.status === 'queued') {
            <p class="muted">{{ (m.channel === 'email' ? 'send.emailAuto' : m.waLink ? 'send.step2' : 'send.noWa') | t: { channel: ('msg.channel.' + m.channel | t) } }}</p>
          }
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (!message() && !data.messageId) {
        <button matButton="text" type="button" [mat-dialog-close]="undefined">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="button" [disabled]="busy()" (click)="create()">{{ (data.channel === 'email' ? 'send.emailCreate' : 'send.create') | t }}</button>
      } @else if (!message()) {
        <button matButton="text" type="button" (click)="close()">{{ 'common.close' | t }}</button>
      } @else if (message(); as m) {
        <button matButton="text" type="button" (click)="close()">{{ (m.status === 'queued' && m.channel !== 'email' ? 'send.later' : 'common.close') | t }}</button>
        @if (m.status === 'queued' && m.channel === 'email') {
          <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="cancel(m)">{{ 'msg.cancel' | t }}</button>
        } @else if (m.status === 'queued') {
          @if (m.waLink) { <button matButton="outlined" type="button" (click)="openWa(m)"><mat-icon svgIcon="external" />{{ 'msg.openWa' | t }}</button> }
          <button matButton="filled" type="button" [disabled]="busy()" (click)="markSent(m)">{{ 'msg.markSent' | t }}</button>
        }
      }
    </mat-dialog-actions>`,
})
export class SendMessage {
  protected readonly data = inject<SendMessageData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<SendMessage, SendMessageResult | undefined>>(MatDialogRef);
  private readonly api = inject(MessagingApi);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly text = signal(this.data.vars?.[this.data.textVar ?? ''] ?? '');
  protected readonly subject = signal('');
  protected readonly lang = signal<MessageLang | ''>(this.data.lang ?? '');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly message = signal<MessageDetail | null>(null);
  private readonly created = computed(() => this.message());

  constructor() {
    this.i18n.add(MESSAGES);
    // nothing to type: create the message straight away
    if (this.data.messageId) void this.openExisting(this.data.messageId);
    else if (!this.data.textVar) void this.create();
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement | HTMLTextAreaElement).value; }

  /** the message was queued elsewhere (the quote reminder): read it and go straight to the "open WhatsApp / mark sent" step */
  private async openExisting(id: string): Promise<void> {
    this.busy.set(true); this.error.set('');
    try { this.message.set(await this.api.message(id)); } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }

  /** POST /messages answers {id, channel, status, waLink}; the rendered text and the version (If-Match for "sent") come from GET /messages/{id} */
  protected async create(): Promise<void> {
    const d = this.data;
    const vars = { ...(d.vars ?? {}), ...(d.textVar ? { [d.textVar]: this.text().trim() } : {}) };
    if (d.textVar && !vars[d.textVar]) { this.error.set(this.i18n.t('send.errText')); return; }
    const req: SendMessageRequest = {
      templateCode: d.templateCode, vars, ...(d.customerId ? { customerId: d.customerId } : {}), ...(d.to ? { to: d.to } : {}),
      ...(d.channel ? { channel: d.channel, ...(this.subject().trim() ? { emailSubject: this.subject().trim() } : {}) } : {}),
      ...(this.lang() ? { lang: this.lang() as MessageLang } : {}), ...(d.subjectType ? { subjectType: d.subjectType } : {}), ...(d.subjectId ? { subjectId: d.subjectId } : {}),
    };
    this.busy.set(true); this.error.set('');
    try {
      const r = await this.api.send(req);
      this.message.set(await this.api.message(r.id));
    } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }
  protected async openWa(m: MessageDetail): Promise<void> { await openWhatsApp(m.waLink); }
  protected async markSent(m: MessageDetail): Promise<void> {
    this.busy.set(true); this.error.set('');
    try {
      const d = await this.api.markSent(m.id, m.version);
      this.toast.show(this.i18n.t('send.sent'));
      this.ref.close({ id: d.id, status: d.status });
    } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }
  protected async cancel(m: MessageDetail): Promise<void> {
    this.busy.set(true); this.error.set('');
    try {
      const d = await this.api.cancel(m.id, m.version);
      this.toast.show(this.i18n.t('send.emailCancelled'));
      this.ref.close({ id: d.id, status: d.status });
    } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); } finally { this.busy.set(false); }
  }
  protected close(): void { const m = this.created(); this.ref.close(m ? { id: m.id, status: m.status } : undefined); }
}

/** `await sendMessage.open({...})` → the created message (id + status) or undefined when the user cancelled. Provided by the admin route (it needs the route-scoped MatDialog). */
@Injectable()
export class SendMessageService {
  private readonly dialog = inject(MatDialog);
  /** the dialog needs services the admin route provides (Toast): without this it is created from the root injector and does not open */
  private readonly injector = inject(Injector);
  async open(data: SendMessageData): Promise<SendMessageResult | undefined> {
    const ref = this.dialog.open<SendMessage, SendMessageData, SendMessageResult | undefined>(SendMessage, {
      data, injector: this.injector, width: '600px', maxWidth: '96vw', maxHeight: '96vh', panelClass: ['rq-dialog', 'rq-dialog-md'], autoFocus: 'first-tabbable',
    });
    return new Promise((r) => ref.afterClosed().subscribe((x) => r(x ?? undefined)));
  }
}
