import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { TrackingApi } from '../../../data/http/tracking.api';
import { TRK_ERR_MESSAGES, trackingErrorText } from '../../../data/http/tracking.errors';
import { MessagingApi } from '../../../data/http/messaging.api';
import { OrderTracking, TrackingMessage } from '../../../domain/tracking/tracking';
import { Confirm, FDatePipe, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { dateTime } from '../messages/message-ui';
import { MESSAGES } from '../messages/messages.i18n';
import { SendMessageService } from '../messages/send-message';
import { OrdersFacade } from '../orders/orders.facade';
import { TRACKING_MESSAGES } from './tracking.i18n';

/**
 * "Order tracking" of the order dialog (part 27): whether the private link works, copy / open it, send it to the customer (the message is queued by the API and the send dialog opens on it), make a new link or
 * switch it off (both confirmed, both move the order version, so the order is re-read), and the tracking messages queued for the order. Shown with the server and `orders.view`; the actions need `orders.edit`.
 */
@Component({
  selector: 'app-order-tracking',
  imports: [...MATERIAL_UI, Pill, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .link { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
    .url { font-size: .8rem; opacity: .8; overflow-wrap: anywhere; direction: ltr; }
    .msgs { list-style: none; margin: .4rem 0 0; padding: 0; display: grid; gap: .3rem; font-size: .88rem; }
    .msgs li { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  `,
  template: `
    @if (visible()) {
      <section>
        <h3 class="sec">{{ 'trk.title' | t }}</h3>
        <p class="muted">{{ 'trk.sub' | t }}</p>
        @if (state(); as s) {
          <div class="link">
            <app-pill [kind]="s.active ? 'ok' : 'neutral'">{{ (s.active ? 'trk.active' : 'trk.off') | t }}</app-pill>
            @if (s.url) { <span class="url mono">{{ s.url }}</span> }
          </div>
          <div class="row">
            @if (s.url) {
              <button matButton="outlined" type="button" (click)="copy(s.url)"><mat-icon svgIcon="copy" />{{ 'trk.copy' | t }}</button>
              <a matButton="outlined" [href]="s.url" target="_blank" rel="noopener">{{ 'trk.open' | t }}</a>
              @if (can('orders.edit') && !cancelled()) { <button matButton="filled" type="button" [disabled]="busy()" (click)="send()">{{ 'trk.send' | t }}</button> }
            }
            @if (can('orders.edit')) {
              <button matButton="text" type="button" [disabled]="busy()" (click)="change('regenerate')">{{ 'trk.regenerate' | t }}</button>
              @if (can('customers.edit')) { <button matButton="outlined" type="button" [disabled]="busy()" (click)="email()">{{ 'trk.email' | t }}</button> }
              @if (s.active) { <button matButton="text" class="danger" type="button" [disabled]="busy()" (click)="change('revoke')">{{ 'trk.revoke' | t }}</button> }
            }
          </div>
          <h4 class="sec">{{ 'trk.messages' | t }}</h4>
          @if (s.messages.length) {
            <ul class="msgs">
              @for (m of s.messages; track m.id) {
                <li><b>{{ 'trk.tpl.' + m.templateCode | t }}</b><app-pill [kind]="m.status === 'sent' ? 'ok' : m.status === 'queued' ? 'warn' : m.status === 'failed' ? 'bad' : 'neutral'">{{ 'trk.status.' + m.status | t }}</app-pill><small class="muted">{{ 'trk.ch.' + m.channel | t }} · {{ waiting(m) && m.nextAttemptAt ? ('trk.leavesAt' | t: { time: dt(m.nextAttemptAt) }) : (m.queuedAt | fdate) }}</small>
                  @if (waiting(m) && can('orders.edit')) { <button matButton="text" class="danger" type="button" [disabled]="busy()" (click)="cancelMessage(m)">{{ 'trk.cancelMsg' | t }}</button> }</li>
              }
            </ul>
          } @else { <p class="muted">{{ 'trk.noMessages' | t }}</p> }
        }
      </section>
    }`,
})
export class OrderTrackingSection {
  protected readonly can = permChecker();
  readonly orderId = input.required<string>();
  readonly orderNo = input.required<string>();
  readonly customerId = input.required<string>();
  readonly customerName = input('');
  /** a new stage can queue a message: the list is read again */
  readonly stage = input(0);
  readonly cancelled = input(false);
  private readonly messages = DATA_MODE === 'http' ? inject(MessagingApi) : null;
  private readonly api = DATA_MODE === 'http' ? inject(TrackingApi) : null;
  private readonly orders = inject(OrdersFacade);
  private readonly sendMessage = inject(SendMessageService);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly state = signal<OrderTrackingState | null>(null);
  protected readonly busy = signal(false);
  protected readonly visible = computed(() => !!this.api && this.can('orders.view'));

  constructor() {
    this.i18n.add(TRACKING_MESSAGES); this.i18n.add(TRK_ERR_MESSAGES); this.i18n.add(MESSAGES);
    effect(() => { this.orderId(); this.stage(); this.cancelled(); untracked(() => void this.load()); });
  }
  protected dt(iso: string): string { return dateTime(this.i18n, iso); }
  protected waiting(m: TrackingMessage): boolean { return m.status === 'queued' && m.channel === 'email'; }

  protected async load(): Promise<void> {
    if (!this.api || !this.visible()) return;
    try { this.state.set(await this.api.state(this.orderId())); } catch { /* the section just stays empty: the order dialog works without it */ }
  }

  /** stops an e-mail that has not left; a refusal means its state moved (most likely it was just sent), so the list is read again either way */
  protected async cancelMessage(m: TrackingMessage): Promise<void> {
    if (!this.messages || this.busy()) return;
    this.busy.set(true);
    try { await this.messages.cancel(m.id, String(m.version)); this.toast.show(this.i18n.t('trk.cancelled')); } catch { this.toast.show(this.i18n.t('trk.tooLate'), 5000); } finally { this.busy.set(false); }
    await this.load();
  }

  /** a free-text e-mail to the customer of the order */
  protected async email(): Promise<void> {
    await this.sendMessage.open({
      templateCode: 'general', channel: 'email', customerId: this.customerId(), recipientLabel: `${this.customerName()} · ${this.orderNo()}`, textVar: 'text', subjectType: 'order', subjectId: this.orderId(),
    });
  }

  protected async copy(url: string): Promise<void> {
    try { await navigator.clipboard.writeText(url); this.toast.show(this.i18n.t('trk.copied')); } catch { /* clipboard blocked: the link is on screen to copy by hand */ }
  }

  protected async send(): Promise<void> {
    if (!this.api || this.busy()) return;
    this.busy.set(true);
    try {
      const r = await this.api.send(this.orderId());
      if (r.duplicate) this.toast.show(this.i18n.t('trk.duplicate'));
      await this.sendMessage.open({ templateCode: 'tracking-link', messageId: r.messageId, recipientLabel: this.orderNo() });
      await this.load();
    } catch (e) { this.toast.show(trackingErrorText(e, this.i18n), 5000); } finally { this.busy.set(false); }
  }

  protected async change(verb: 'regenerate' | 'revoke'): Promise<void> {
    const s = this.state();
    if (!this.api || !s || this.busy()) return;
    if (!(await this.confirm.ask(this.i18n.t(verb === 'revoke' ? 'trk.revokeConfirm' : 'trk.regenerateConfirm')))) return;
    this.busy.set(true);
    try {
      this.state.set(await this.api.change(this.orderId(), verb, s.version));
      this.toast.show(this.i18n.t(verb === 'revoke' ? 'trk.revoked' : 'trk.regenerated'));
      // the link lives on the order: its version moved, so the dialog re-reads it before the next edit
      await this.orders.openDetail(this.orderId()).catch(() => undefined);
    } catch (e) {
      this.toast.show(trackingErrorText(e, this.i18n), 5000);
      await this.load();
    } finally { this.busy.set(false); }
  }
}

type OrderTrackingState = OrderTracking;
