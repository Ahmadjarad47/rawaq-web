import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { debounced } from '../../../data/server-pager';
import { MESSAGE_CHANNELS, MESSAGE_STATUSES, MessageChannel, MessageRow, MessageStatus } from '../../../domain/messaging/messaging';
import { Alert, Confirm, Empty, MATERIAL_UI, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MessageDetailDialog } from './message-detail';
import { MESSAGE_STATUS_KIND, dateTime } from './message-ui';
import { MESSAGES } from './messages.i18n';
import { MessagesFacade, TemplatesFacade } from './messages.facade';
import { messagingErrorText } from './messaging.errors';
import { openWhatsApp } from './whatsapp';

const isoDay = (d: Date | null): string => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
const toDate = (iso: string): Date | null => (iso ? new Date(iso + 'T00:00:00') : null);

/** `/admin/messages`: the outbound messages log (customers.view). Server paged + filtered; live through the `messages` SSE topic. */
@Component({
  selector: 'app-messages-page',
  imports: [PageHead, TPipe, Alert, Pill, Empty, MessageDetailDialog, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './messages.page.html',
  styles: `
    .toolbar { flex-wrap: wrap; }
    .toolbar .grow-field { flex: 1 1 14rem; min-inline-size: 0; }
    .toolbar mat-form-field { max-inline-size: 100%; }
    .prev { max-inline-size: 28rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; }
    td .row { justify-content: flex-end; flex-wrap: nowrap; }
  `,
})
export default class MessagesPage {
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly facade = inject(MessagesFacade);
  protected readonly templates = inject(TemplatesFacade);
  protected readonly pager = this.facade.pager;
  protected readonly statuses = MESSAGE_STATUSES;
  protected readonly channels = MESSAGE_CHANNELS;
  protected readonly kind = MESSAGE_STATUS_KIND;
  protected readonly cols = ['to', 'template', 'channel', 'status', 'preview', 'queued', 'act'];
  protected readonly q = signal(this.pager.query().q);
  protected readonly error = signal('');
  protected readonly busy = signal<string | null>(null);
  protected readonly detailId = signal<string | null>(null);
  protected readonly query = this.pager.query;
  protected readonly fromDate = computed(() => toDate(this.query().from));
  protected readonly toDateValue = computed(() => toDate(this.query().to));
  protected readonly filtered = computed(() => { const f = this.query(); return !!(f.status || f.channel || f.templateCode || f.from || f.to || f.q.trim()); });
  private readonly search = debounced((q: string) => { void this.pager.setQuery({ q }); }, 300);

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(DestroyRef).onDestroy(() => this.search.cancel());
    void this.facade.openList();
    void this.templates.load().catch(() => undefined); // only feeds the template filter
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected setQ(e: Event): void { const v = this.val(e); this.q.set(v); this.search(v); }
  protected setStatus(v: MessageStatus | ''): void { void this.pager.setQuery({ status: v }); }
  protected setChannel(v: MessageChannel | ''): void { void this.pager.setQuery({ channel: v }); }
  protected setTemplate(v: string): void { void this.pager.setQuery({ templateCode: v }); }
  protected setFrom(d: Date | null): void { void this.pager.setQuery({ from: isoDay(d) }); }
  protected setTo(d: Date | null): void { void this.pager.setQuery({ to: isoDay(d) }); }
  protected clear(): void { this.q.set(''); this.search.cancel(); void this.pager.setQuery({ status: '', channel: '', templateCode: '', from: '', to: '', q: '' }); }
  protected onPage(e: PageEvent): void { void this.pager.setPage(e.pageIndex, e.pageSize); }
  protected when(r: MessageRow): string { return dateTime(this.i18n, r.queuedAt); }
  /** a link exists only for the WhatsApp-style channels that still need a human to press send */
  protected statusKind(r: MessageRow): PillKind { return MESSAGE_STATUS_KIND[r.status]; }
  protected canOpenWa(r: MessageRow): boolean { return r.channel !== 'email' && !!r.toPhone && (r.status === 'queued' || r.status === 'failed'); }

  /** the list rows carry no `waLink`: the tab opens inside the click and is pointed at the detail's link */
  protected async openWa(r: MessageRow): Promise<void> {
    this.error.set('');
    try { await openWhatsApp(this.facade.detail(r.id).then((d) => d.waLink)); } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); }
  }
  protected async run(r: MessageRow, action: 'markSent' | 'cancel' | 'retry'): Promise<void> {
    if (this.busy()) return;
    if (action === 'cancel' && !(await this.confirm.ask(this.i18n.t('msg.cancelConfirm')))) return;
    this.busy.set(r.id); this.error.set('');
    try { await this.facade[action](r); this.toast.show(this.i18n.t('msg.updated')); } catch (e) { this.error.set(messagingErrorText(e, this.i18n)); } finally { this.busy.set(null); }
  }
}
