import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { MessageDetail } from '../../../domain/messaging/messaging';
import { Alert, Confirm, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { MESSAGE_STATUS_KIND, dateTime } from './message-ui';
import { MessagesFacade, TemplatesFacade } from './messages.facade';
import { messagingErrorText } from './messaging.errors';
import { openWhatsApp } from './whatsapp';

/** the full message: body, addresses, attempts, last error, and the same actions as the row (If-Match with the version read here) */
@Component({
  selector: 'app-message-detail',
  imports: [Modal, TPipe, Pill, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.body { white-space: pre-wrap; margin: 0; padding: .9rem 1rem; border: 1px solid var(--line); border-radius: 10px; background: var(--bg); line-height: 1.8; } .err { color: var(--bad); }`,
  template: `
    <app-modal [heading]="'msg.detail.title' | t" [wide]="true" (closed)="closed.emit()">
      <div sub class="row">
        @if (detail(); as d) {
          <app-pill [kind]="kind[d.status]">{{ 'msg.status.' + d.status | t }}</app-pill>
          <app-pill>{{ 'msg.channel.' + d.channel | t }}</app-pill>
          <app-pill>{{ templates.nameOf(d.templateCode, i18n.lang()) }}</app-pill>
        }
      </div>
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      @if (detail(); as d) {
        <div class="stack">
          <dl class="kv">
            <dt>{{ 'msg.col.to' | t }}</dt><dd>{{ d.toName }}</dd>
            @if (d.toPhone) { <dt>{{ 'msg.detail.phone' | t }}</dt><dd dir="ltr" class="start">{{ d.toPhone }}</dd> }
            @if (d.toEmail) { <dt>{{ 'msg.detail.email' | t }}</dt><dd dir="ltr" class="start">{{ d.toEmail }}</dd> }
            @if (d.emailSubject) { <dt>{{ 'msg.detail.subject' | t }}</dt><dd>{{ d.emailSubject }}</dd> }
            <dt>{{ 'msg.detail.lang' | t }}</dt><dd>{{ 'msg.lang.' + d.lang | t }}</dd>
            <dt>{{ 'msg.detail.queuedAt' | t }}</dt><dd>{{ dt(d.queuedAt) }}@if (d.queuedByName) { · {{ d.queuedByName }} }</dd>
            @if (d.status === 'queued' && d.nextAttemptAt) { <dt>{{ 'msg.detail.leavesAt' | t }}</dt><dd>{{ dt(d.nextAttemptAt) }}</dd> }
            @if (d.sentAt) { <dt>{{ 'msg.detail.sentAt' | t }}</dt><dd>{{ dt(d.sentAt) }}@if (d.sentByName) { · {{ d.sentByName }} }</dd> }
            @if (d.attempts) { <dt>{{ 'msg.detail.attempts' | t }}</dt><dd>{{ d.attempts }}</dd> }
            @if (d.lastError) { <dt>{{ 'msg.detail.error' | t }}</dt><dd class="err">{{ d.lastError }}</dd> }
          </dl>
          <div>
            <h2>{{ 'msg.detail.body' | t }}</h2>
            <p class="body" [attr.dir]="d.lang === 'ar' ? 'rtl' : 'ltr'">{{ d.body }}</p>
          </div>
        </div>
      } @else if (!error()) {
        <p class="muted" role="status">{{ 'msg.loading' | t }}</p>
      }
      <ng-container foot>
        @if (detail(); as d) {
          <button matButton="outlined" type="button" (click)="copy(d)"><mat-icon svgIcon="file" />{{ 'msg.copy' | t }}</button>
          <span class="grow"></span>
          @if (d.waLink) { <button matButton="outlined" type="button" (click)="openWa(d)"><mat-icon svgIcon="external" />{{ 'msg.openWa' | t }}</button> }
          @if (canAct()) {
            @if (d.status === 'queued') {
              <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="run('cancel')">{{ 'msg.cancel' | t }}</button>
              @if (d.channel !== 'email') { <button matButton="filled" type="button" [disabled]="busy()" (click)="run('markSent')">{{ 'msg.markSent' | t }}</button> }
            }
            @if (d.status === 'failed') { <button matButton="filled" type="button" [disabled]="busy()" (click)="run('retry')">{{ 'msg.retry' | t }}</button> }
          }
        }
        <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class MessageDetailDialog {
  protected readonly can = permChecker();
  private readonly facade = inject(MessagesFacade);
  protected readonly templates = inject(TemplatesFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  readonly messageId = input.required<string>();
  readonly closed = output<void>();
  protected readonly detail = signal<MessageDetail | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly kind = MESSAGE_STATUS_KIND;
  protected readonly canAct = computed(() => this.can('customers.edit'));

  constructor() {
    effect(() => {
      const id = this.messageId();
      untracked(() => { void this.load(id); });
    });
  }
  private async load(id: string): Promise<void> {
    this.error.set('');
    try { const d = await this.facade.detail(id); if (this.messageId() === id) this.detail.set(d); } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); }
  }
  protected dt(iso: string | null): string { return dateTime(this.i18n, iso); }
  protected async openWa(d: MessageDetail): Promise<void> { await openWhatsApp(d.waLink); }
  protected async copy(d: MessageDetail): Promise<void> {
    try { await navigator.clipboard.writeText(d.body); this.toast.show(this.i18n.t('msg.copied')); } catch { /* clipboard blocked */ }
  }
  protected async run(action: 'markSent' | 'cancel' | 'retry'): Promise<void> {
    const d = this.detail();
    if (!d || this.busy()) return;
    if (action === 'cancel' && !(await this.confirm.ask(this.i18n.t('msg.cancelConfirm')))) return;
    this.busy.set(true); this.error.set('');
    try { this.detail.set(await this.facade[action](d)); this.toast.show(this.i18n.t('msg.updated')); } catch (e) {
      this.error.set(messagingErrorText(e, this.i18n));
      await this.load(d.id);
    } finally { this.busy.set(false); }
  }
}
