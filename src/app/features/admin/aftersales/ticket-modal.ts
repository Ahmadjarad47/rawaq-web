import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { Alert, Confirm, FDatePipe, KwdPipe, MATERIAL_UI, Modal, Pill, PillKind, TPipe } from '../../../shared/ui';
import {
  DoorUnitRow, ServiceTicket, TicketStatus, TICKET_NOTE_MAX, VisitWindow, canTransition, chargeProblem, isLive, noteOk, ticketProblems,
} from '../../../domain/aftersales/aftersales';
import { dateOf, isoOfDate } from '../orders/order-ui';
import { AftersalesFacade } from './aftersales.facade';
import { Attachments } from '../shared/attachments/attachments';

export const TICKET_KIND: Record<TicketStatus, PillKind> = { open: 'warn', scheduled: 'info', done: 'ok', closed: 'neutral', cancelled: 'bad' };

/**
 * One service request. With `ticketId` it shows the ticket: the live ones can be edited (contact, problem, warranty flag, the amount of a paid visit, the internal note), scheduled (a date, half of the day and a team)
 * and finished (done / closed with a note, cancelled); the final ones are read only. With `orderId` it opens a new one (a door of the order, or the whole order). Every change carries the ETag of the ticket read.
 */
@Component({
  selector: 'app-ticket-modal',
  imports: [...MATERIAL_UI, TextFieldModule, Alert, Attachments, FDatePipe, KwdPipe, Modal, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="heading()" [wide]="true" (closed)="closed.emit()">
      @if (ticket(); as t) {
        <div sub class="row">
          <app-pill [kind]="kind[t.status]">{{ 'asf.status.' + t.status | t }}</app-pill>
          <app-pill [kind]="t.inWarranty ? 'ok' : 'warn'">{{ (t.inWarranty ? 'asf.warranty.in' : 'asf.warranty.out') | t }}</app-pill>
          <span class="muted">{{ 'asf.src.' + t.source | t }}</span>
        </div>
      }
      @if (loading()) { <p class="muted" role="status">{{ 'common.loading' | t }}</p> }
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }

      @if (creating()) {
        <div class="grid2">
          <mat-form-field class="span2"><mat-label>{{ 'asf.f.door' | t }}</mat-label>
            <mat-select [value]="doorId()" (selectionChange)="doorId.set($event.value)">
              <mat-option value="">{{ 'asf.ticket.noDoor' | t }}</mat-option>
              @for (d of doors(); track d.id) { <mat-option [value]="d.id">{{ d.code }} · {{ i18n.pick(d.productName, d.productNameEn) }}</mat-option> }
            </mat-select></mat-form-field>
          <mat-form-field><mat-label>{{ 'asf.f.name' | t }}</mat-label><input matInput [value]="name()" (input)="name.set(val($event))" /></mat-form-field>
          <mat-form-field><mat-label>{{ 'asf.f.phone' | t }}</mat-label><input matInput dir="ltr" [value]="phone()" (input)="phone.set(val($event))" /></mat-form-field>
          <p class="muted span2">{{ 'asf.hint.defaults' | t }}</p>
          <mat-form-field class="span2"><mat-label>{{ 'asf.f.desc' | t }}</mat-label>
            <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="3" [value]="desc()" (input)="desc.set(val($event))"></textarea></mat-form-field>
        </div>
      } @else if (ticket(); as t) {
        <dl class="kv">
          <dt>{{ 'asf.f.order' | t }}</dt><dd class="mono">{{ t.orderNo }} · {{ t.customerName }}</dd>
          @if (t.doorCode) { <dt>{{ 'asf.f.door' | t }}</dt><dd class="mono">{{ t.doorCode }}</dd> }
          @if (t.visitDate) { <dt>{{ 'asf.col.visit' | t }}</dt><dd>{{ t.visitDate | fdate }} · {{ 'asf.window.' + t.visitWindow | t }}@if (t.teamName) { · {{ t.teamName }} }</dd> }
          <dt>{{ 'asf.createdAt' | t }}</dt><dd>{{ t.createdAt | fdate }}</dd>
          @if (t.doneAt) { <dt>{{ 'asf.doneAt' | t }}</dt><dd>{{ t.doneAt | fdate }}</dd> }
          @if (t.closedAt) { <dt>{{ 'asf.closedAt' | t }}</dt><dd>{{ t.closedAt | fdate }}</dd> }
          @if (t.resolutionNote) { <dt>{{ 'asf.resolution' | t }}</dt><dd>{{ t.resolutionNote }}</dd> }
          @if (t.chargeAmount) { <dt>{{ 'asf.f.charge' | t }}</dt><dd>{{ t.chargeAmount | kwd }}</dd> }
        </dl>

        @if (editable()) {
          <div class="grid2">
            <mat-form-field><mat-label>{{ 'asf.f.name' | t }}</mat-label><input matInput [value]="name()" (input)="name.set(val($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.f.phone' | t }}</mat-label><input matInput dir="ltr" [value]="phone()" (input)="phone.set(val($event))" /></mat-form-field>
            <mat-form-field class="span2"><mat-label>{{ 'asf.f.desc' | t }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="3" [value]="desc()" (input)="desc.set(val($event))"></textarea></mat-form-field>
            <div class="field span2"><mat-slide-toggle [checked]="inWarranty()" (change)="setWarranty($event.checked)">{{ 'asf.f.inWarranty' | t }}</mat-slide-toggle></div>
            <mat-form-field><mat-label>{{ 'asf.f.charge' | t }}</mat-label>
              <input matInput type="number" min="0" step="0.001" dir="ltr" [value]="charge()" [disabled]="inWarranty()" (input)="charge.set(val($event))" />
              <mat-hint>{{ 'asf.hint.charge' | t }}</mat-hint></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.f.staffNote' | t }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [value]="staffNote()" (input)="staffNote.set(val($event))"></textarea></mat-form-field>
          </div>

          <h3 class="sec">{{ 'asf.sched.title' | t }}</h3>
          <div class="grid3">
            <mat-form-field><mat-label>{{ 'asf.f.visitDate' | t }}</mat-label>
              <input matInput [matDatepicker]="dp" [value]="dateObj()" (dateChange)="date.set(iso($event.value))" />
              <mat-datepicker-toggle matIconSuffix [for]="dp" /><mat-datepicker #dp /></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.f.window' | t }}</mat-label>
              <mat-select [value]="window()" (selectionChange)="window.set($event.value)">
                <mat-option value="am">{{ 'asf.window.am' | t }}</mat-option><mat-option value="pm">{{ 'asf.window.pm' | t }}</mat-option>
              </mat-select></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.f.team' | t }}</mat-label>
              <mat-select [value]="teamId()" (selectionChange)="teamId.set($event.value)">
                @for (tm of facade.teams(); track tm.id) { <mat-option [value]="tm.id">{{ i18n.pick(tm.name, tm.nameEn ?? tm.name) }}</mat-option> }
              </mat-select></mat-form-field>
          </div>
        } @else if (ticket()) {
          <p class="muted">{{ 'asf.final' | t }}</p>
          <p>{{ ticket()!.description }}</p>
          @if (ticket()!.staffNote) { <p class="muted">{{ ticket()!.staffNote }}</p> }
        }

        @if (finishing()) {
          <h3 class="sec">{{ (finishing() === 'done' ? 'asf.act.doneTitle' : 'asf.act.closeTitle') | t }}</h3>
          <mat-form-field class="full"><mat-label>{{ 'asf.f.note' | t }}</mat-label>
            <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" [attr.maxlength]="noteMax" [value]="note()" (input)="note.set(val($event))"></textarea></mat-form-field>
        }
      }

      @if (!creating() && ticket(); as t) {
        <app-attachments ownerType="service-ticket" [ownerId]="t.id" [kinds]="['photo', 'document', 'signature']" [signerName]="t.contactName" />
      }

      <ng-container foot>
        @if (!creating() && ticket(); as t) {
          @if (can('aftersales.delete') && deletable()) { <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="remove()">{{ 'common.delete' | t }}</button> }
          <span class="grow"></span>
          @if (editable() && can('aftersales.edit')) {
            @if (finishing()) {
              <button matButton="text" type="button" (click)="finishing.set(null)">{{ 'common.cancel' | t }}</button>
              <button matButton="filled" type="button" [disabled]="busy()" (click)="finish()">{{ 'asf.act.resolution' | t }}</button>
            } @else {
              <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="cancelTicket()">{{ 'asf.act.cancel' | t }}</button>
              @if (t.status === 'scheduled') { <button matButton="outlined" type="button" [disabled]="busy()" (click)="callOff()">{{ 'asf.sched.calloff' | t }}</button> }
              <button matButton="outlined" type="button" [disabled]="busy()" (click)="finishing.set('closed')">{{ 'asf.act.close' | t }}</button>
              <button matButton="outlined" type="button" [disabled]="busy()" (click)="finishing.set('done')">{{ 'asf.act.done' | t }}</button>
              <button matButton="outlined" type="button" [disabled]="busy()" (click)="schedule()">{{ (t.status === 'scheduled' ? 'asf.sched.resched' : 'asf.sched.save') | t }}</button>
              <button matButton="filled" type="button" [disabled]="busy()" (click)="save()">{{ 'asf.act.edit' | t }}</button>
            }
          } @else { <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button> }
        } @else {
          <span class="grow"></span>
          <button matButton="text" type="button" (click)="closed.emit()">{{ 'common.cancel' | t }}</button>
          <button matButton="filled" type="button" [disabled]="busy()" (click)="create()">{{ 'asf.act.create' | t }}</button>
        }
      </ng-container>
    </app-modal>`,
})
export class TicketModal implements OnInit {
  protected readonly can = permChecker();
  /** an existing ticket ... */
  readonly ticketId = input<string | null>(null);
  /** ... or a new one for this order (and optionally one of its doors) */
  readonly orderId = input<string | null>(null);
  readonly presetDoorId = input<string | null>(null);
  readonly orderLabel = input('');
  readonly closed = output<void>();
  /** a change was saved (the caller refreshes what it shows) */
  readonly changed = output<void>();

  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(AftersalesFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly kind = TICKET_KIND;
  protected readonly noteMax = TICKET_NOTE_MAX;
  protected readonly ticket = signal<ServiceTicket | null>(null);
  protected readonly doors = signal<DoorUnitRow[]>([]);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly creating = computed(() => !this.ticketId());
  protected readonly editable = computed(() => { const t = this.ticket(); return !!t && isLive(t.status); });
  protected readonly deletable = computed(() => { const t = this.ticket(); return !!t && (t.status === 'open' || (t.status === 'cancelled' && !t.visitDate)); });
  protected readonly heading = computed(() => this.ticket() ? `${this.i18n.t('asf.ticket')} ${this.ticket()!.no}` : this.i18n.t('asf.ticket.new') + (this.orderLabel() ? ' · ' + this.orderLabel() : ''));

  protected readonly doorId = signal('');
  protected readonly name = signal('');
  protected readonly phone = signal('');
  protected readonly desc = signal('');
  protected readonly inWarranty = signal(true);
  protected readonly charge = signal('');
  protected readonly staffNote = signal('');
  protected readonly date = signal('');
  protected readonly window = signal<VisitWindow>('am');
  protected readonly teamId = signal('');
  protected readonly finishing = signal<'done' | 'closed' | null>(null);
  protected readonly note = signal('');
  protected readonly dateObj = computed(() => dateOf(this.date()));

  async ngOnInit(): Promise<void> {
    void this.facade.loadTeams();
    this.loading.set(true);
    try {
      const id = this.ticketId();
      if (id) this.fill(await this.facade.ticket(id));
      else {
        this.doorId.set(this.presetDoorId() ?? '');
        const order = this.orderId();
        if (order) this.doors.set(await this.facade.doorsOfOrder(order));
      }
    } catch (e) { this.error.set(this.facade.errorText(e)); } finally { this.loading.set(false); }
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected iso = isoOfDate;
  protected setWarranty(on: boolean): void { this.inWarranty.set(on); if (on) this.charge.set(''); }

  private fill(t: ServiceTicket): void {
    this.ticket.set(t);
    this.name.set(t.contactName); this.phone.set(t.contactPhone); this.desc.set(t.description); this.inWarranty.set(t.inWarranty);
    this.charge.set(t.chargeAmount ? String(t.chargeAmount) : ''); this.staffNote.set(t.staffNote ?? '');
    this.date.set(t.visitDate ?? ''); this.window.set(t.visitWindow ?? 'am'); this.teamId.set(t.teamId ?? '');
    this.finishing.set(null); this.note.set('');
  }

  /** a stale or moved record: read it again and tell the user */
  private async fail(e: unknown): Promise<void> {
    this.error.set(this.facade.errorText(e));
    const t = this.ticket();
    if (t && this.facade.isConflict(e)) { try { this.fill(await this.facade.ticket(t.id)); } catch { /* gone: the list refreshes */ } this.changed.emit(); }
  }
  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await work(); } catch (e) { await this.fail(e); } finally { this.busy.set(false); }
  }

  protected async create(): Promise<void> {
    const order = this.orderId();
    if (!order) { this.error.set(this.i18n.t('asf.err.order')); return; }
    // the name and phone default to the customer's when left empty: a placeholder stands in for an empty one, so only a filled bad one (or the problem text) fails
    const bad = ticketProblems(this.name().trim() || 'xx', this.phone().trim() || '0000000', this.desc());
    if (bad.length) { this.error.set(this.i18n.t('asf.err.' + (bad[0] === 'description' ? 'desc' : bad[0]))); return; }
    await this.run(async () => {
      const t = await this.facade.createTicket({ orderId: order, doorUnitId: this.doorId() || null, contactName: this.name(), contactPhone: this.phone(), description: this.desc() });
      this.toast.show(this.i18n.t('asf.toast.created', { no: t.no }));
      this.changed.emit(); this.closed.emit();
    });
  }

  protected async save(): Promise<void> {
    const t = this.ticket(); if (!t) return;
    const bad = ticketProblems(this.name(), this.phone(), this.desc());
    if (bad.length) { this.error.set(this.i18n.t('asf.err.' + (bad[0] === 'description' ? 'desc' : bad[0]))); return; }
    const amount = this.charge().trim() === '' ? null : Number(this.charge());
    if (chargeProblem(this.inWarranty(), amount)) { this.error.set(this.i18n.t('asf.err.charge')); return; }
    await this.run(async () => {
      this.fill(await this.facade.editTicket(t, { contactName: this.name().trim(), contactPhone: this.phone().trim(), description: this.desc().trim(), inWarranty: this.inWarranty(), chargeAmount: amount, staffNote: this.staffNote().trim() || null }));
      this.toast.show(this.i18n.t('asf.toast.saved')); this.changed.emit();
    });
  }

  protected async schedule(): Promise<void> {
    const t = this.ticket(); if (!t) return;
    if (!this.date()) { this.error.set(this.i18n.t('asf.err.date')); return; }
    if (!this.teamId()) { this.error.set(this.i18n.t('asf.err.team')); return; }
    if (!canTransition(t.status, 'scheduled')) return;
    await this.run(async () => {
      this.fill(await this.facade.scheduleTicket(t, this.date(), this.window(), this.teamId()));
      this.toast.show(this.i18n.t('asf.toast.scheduled')); this.changed.emit();
    });
  }

  protected async callOff(): Promise<void> {
    const t = this.ticket(); if (!t) return;
    await this.run(async () => { this.fill(await this.facade.setStatus(t, 'open')); this.toast.show(this.i18n.t('asf.toast.status')); this.changed.emit(); });
  }

  protected async finish(): Promise<void> {
    const t = this.ticket(); const target = this.finishing(); if (!t || !target) return;
    if (!noteOk(this.note())) { this.error.set(this.i18n.t('asf.err.note')); return; }
    const amount = this.charge().trim() === '' ? null : Number(this.charge());
    if (chargeProblem(this.inWarranty(), amount)) { this.error.set(this.i18n.t('asf.err.charge')); return; }
    await this.run(async () => {
      this.fill(await this.facade.setStatus(t, target, this.note(), amount));
      this.toast.show(this.i18n.t('asf.toast.status')); this.changed.emit();
    });
  }

  protected async cancelTicket(): Promise<void> {
    const t = this.ticket(); if (!t || !(await this.confirm.ask(this.i18n.t('asf.act.cancelConfirm', { no: t.no })))) return;
    await this.run(async () => { this.fill(await this.facade.setStatus(t, 'cancelled')); this.toast.show(this.i18n.t('asf.toast.status')); this.changed.emit(); });
  }

  protected async remove(): Promise<void> {
    const t = this.ticket(); if (!t || !(await this.confirm.ask(this.i18n.t('asf.act.deleteConfirm', { no: t.no })))) return;
    await this.run(async () => { await this.facade.removeTicket(t); this.toast.show(this.i18n.t('asf.toast.deleted')); this.changed.emit(); this.closed.emit(); });
  }
}
