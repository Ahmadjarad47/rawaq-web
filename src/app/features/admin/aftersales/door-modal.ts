import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { documentErrorText } from '../../../data/http/document.service';
import { Alert, Confirm, FDatePipe, MATERIAL_UI, Modal, Pill, TPipe } from '../../../shared/ui';
import { DOOR_REASON_MAX, DoorUnit, StickerLayout, WARRANTY_MAX_MONTHS, doorReasonOk } from '../../../domain/aftersales/aftersales';
import { dateOf, isoOfDate } from '../orders/order-ui';
import { AftersalesFacade } from './aftersales.facade';
import { TICKET_KIND } from './ticket-modal';

/**
 * One installed door: its snapshot, the warranty and the maintenance day, the public page (the QR code carries its URL), the latest tickets, a correction of the dates (aftersales.edit, R16), a new QR code for
 * a lost or misused sticker (R17, the old one stops at once), taking the door out of service with a reason and putting it back (R22, R23, each behind a confirm), and the sticker of this one door.
 * A change carries the ETag of the unit read.
 */
@Component({
  selector: 'app-door-modal',
  imports: [...MATERIAL_UI, Alert, FDatePipe, Modal, Pill, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="heading()" [wide]="true" (closed)="closed.emit()">
      @if (door(); as d) {
        <div sub class="row">
          <app-pill [kind]="d.active ? 'info' : 'bad'">{{ (d.active ? 'asf.door.activeNow' : 'asf.door.inactive') | t }}</app-pill>
          <app-pill [kind]="d.warrantyActive ? 'ok' : 'neutral'">{{ (d.warrantyActive ? 'asf.warranty.active' : 'asf.warranty.expired') | t }}</app-pill>
          @if (d.warrantyActive) { <span class="muted">{{ 'asf.door.daysLeft' | t: { n: d.warrantyDaysLeft } }}</span> }
        </div>
      }
      @if (loading()) { <p class="muted" role="status">{{ 'common.loading' | t }}</p> }
      @if (error()) { <app-alert kind="bad">{{ error() }}</app-alert> }
      @if (door(); as d) {
        @if (!d.active) {
          <app-alert kind="warn">
            <b>{{ 'asf.door.inactiveSince' | t: { date: (d.inactiveSince | fdate) } }}</b>@if (d.inactiveReason) { — {{ d.inactiveReason }} }
          </app-alert>
        }
        <dl class="kv">
          <dt>{{ 'asf.f.order' | t }}</dt><dd class="mono">{{ d.orderNo }} · {{ d.customerName }}</dd>
          <dt>{{ 'asf.col.product' | t }}</dt><dd>{{ i18n.pick(d.productName, d.productNameEn) }} · {{ 'asf.door.line' | t: { l: d.lineNo, u: d.unitNo } }}</dd>
          @if (d.width && d.height) { <dt>{{ 'asf.door.size' | t }}</dt><dd dir="ltr">{{ d.width }} × {{ d.height }}</dd> }
          <dt>{{ 'asf.door.installedOn' | t }}</dt><dd>{{ d.installedOn | fdate }}@if (d.installedByTeamName) { · {{ 'asf.door.team' | t }}: {{ d.installedByTeamName }} }</dd>
          <dt>{{ 'asf.col.ends' | t }}</dt><dd>{{ d.warrantyEndsOn | fdate }} · {{ d.warrantyMonths }} {{ 'asf.door.months' | t }}</dd>
          <dt>{{ 'asf.col.maintenance' | t }}</dt><dd>{{ d.nextMaintenanceOn ? (d.nextMaintenanceOn | fdate) : '—' }} · {{ 'asf.door.cycles' | t }}: {{ d.maintenanceCycles }}</dd>
          <dt>{{ 'asf.door.public' | t }}</dt>
          <dd class="urlrow"><span class="mono url" dir="ltr">{{ d.publicUrl }}</span>
            <a matIconButton [href]="d.publicUrl" target="_blank" rel="noopener" [attr.aria-label]="'asf.door.open' | t" [matTooltip]="'asf.door.open' | t"><mat-icon svgIcon="external" /></a>
            <button matIconButton type="button" (click)="copy()" [attr.aria-label]="'asf.door.copy' | t" [matTooltip]="'asf.door.copy' | t"><mat-icon svgIcon="file" /></button></dd>
        </dl>

        @if (can('aftersales.edit')) {
          <h3 class="sec">{{ 'asf.door.correct' | t }}</h3>
          <div class="grid3">
            <mat-form-field><mat-label>{{ 'asf.door.installedOn' | t }}</mat-label>
              <input matInput [matDatepicker]="di" [value]="dateOf(installedOn())" (dateChange)="installedOn.set(iso($event.value))" />
              <mat-datepicker-toggle matIconSuffix [for]="di" /><mat-datepicker #di /></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.door.months' | t }}</mat-label>
              <input matInput type="number" min="0" [max]="maxMonths" step="1" dir="ltr" [value]="months()" (input)="months.set(+val($event))" /></mat-form-field>
            <mat-form-field><mat-label>{{ 'asf.door.nextMaint' | t }}</mat-label>
              <input matInput [matDatepicker]="dm" [value]="dateOf(nextMaint())" (dateChange)="nextMaint.set(iso($event.value))" />
              <mat-datepicker-toggle matIconSuffix [for]="dm" /><mat-datepicker #dm />
              <mat-hint>{{ 'asf.door.nextMaintHint' | t }}</mat-hint></mat-form-field>
          </div>
          <div><button matButton="filled" type="button" [disabled]="busy()" (click)="correct()">{{ 'asf.door.save' | t }}</button></div>

          @if (d.active) {
            <h3 class="sec">{{ 'asf.door.deactivate' | t }}</h3>
            <p class="muted hint">{{ 'asf.door.deactivateHint' | t }}</p>
            <div class="reasonrow">
              <mat-form-field class="grow-field"><mat-label>{{ 'asf.door.reason' | t }}</mat-label>
                <input matInput [attr.maxlength]="reasonMax" [value]="reason()" (input)="reason.set(val($event))" />
                <mat-hint>{{ 'asf.door.reasonHint' | t }}</mat-hint></mat-form-field>
              <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="deactivate()"><mat-icon svgIcon="close" /> {{ 'asf.door.deactivate' | t }}</button>
            </div>
          } @else {
            <div><button matButton="filled" type="button" [disabled]="busy()" (click)="reactivate()"><mat-icon svgIcon="check" /> {{ 'asf.door.reactivate' | t }}</button></div>
          }
        }

        <h3 class="sec">{{ 'asf.door.recent' | t }}</h3>
        @if (d.tickets.length) {
          <ul class="tk">
            @for (t of d.tickets; track t.id) {
              <li><button type="button" class="link" (click)="openTicket.emit(t.id)"><b class="mono">{{ t.no }}</b></button>
                <app-pill [kind]="kind[t.status]">{{ 'asf.status.' + t.status | t }}</app-pill>
                <app-pill [kind]="t.inWarranty ? 'ok' : 'warn'">{{ (t.inWarranty ? 'asf.warranty.in' : 'asf.warranty.out') | t }}</app-pill>
                <span class="muted">{{ t.createdAt | fdate }}</span></li>
            }
          </ul>
        } @else { <p class="muted">{{ 'asf.door.noTickets' | t }}</p> }
      }

      <ng-container foot>
        @if (door(); as d) {
          @if (can('aftersales.edit')) { <button matButton="outlined" class="danger" type="button" [disabled]="busy()" (click)="rotate()"><mat-icon svgIcon="qr" /> {{ 'asf.door.rotate' | t }}</button> }
          <span class="grow"></span>
          <button matButton="outlined" type="button" [matMenuTriggerFor]="stickerMenu" [disabled]="busy()"><mat-icon svgIcon="print" /> {{ 'asf.door.sticker' | t }}</button>
          <mat-menu #stickerMenu="matMenu">
            <button mat-menu-item type="button" (click)="sticker('a4-24')">{{ 'asf.order.a4' | t }}</button>
            <button mat-menu-item type="button" (click)="sticker('label-100x60')">{{ 'asf.order.thermal' | t }}</button>
          </mat-menu>
          @if (can('aftersales.create') && d.active) { <button matButton="filled" type="button" (click)="newTicket.emit(d)">{{ 'asf.door.newTicket' | t }}</button> }
        }
      </ng-container>
    </app-modal>`,
  styles: `
    .urlrow { display: flex; align-items: center; gap: .25rem; flex-wrap: wrap; }
    .url { overflow-wrap: anywhere; font-size: .8rem; }
    .tk { list-style: none; margin: 0; padding: 0; display: grid; gap: .4rem; }
    .tk li { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
    .reasonrow { display: flex; align-items: flex-start; gap: .75rem; flex-wrap: wrap; }
    .reasonrow .grow-field { flex: 1 1 18rem; }
    .reasonrow button { margin-block-start: .5rem; }
    .hint { margin: 0 0 .5rem; }
    .link { background: none; border: 0; padding: 0; color: inherit; cursor: pointer; text-decoration: underline; }
  `,
})
export class DoorModal implements OnInit {
  protected readonly can = permChecker();
  readonly doorId = input.required<string>();
  readonly closed = output<void>();
  /** a ticket of this door was picked: the page opens it */
  readonly openTicket = output<string>();
  /** "service request for this door" */
  readonly newTicket = output<DoorUnit>();
  /** the door was changed (a correction or a new code): the page refreshes its list */
  readonly changed = output<void>();

  protected readonly i18n = inject(I18n);
  private readonly facade = inject(AftersalesFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly kind = TICKET_KIND;
  protected readonly maxMonths = WARRANTY_MAX_MONTHS;
  protected readonly door = signal<DoorUnit | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly installedOn = signal('');
  protected readonly months = signal(12);
  protected readonly nextMaint = signal('');
  /** R22: why the door is taken out of service */
  protected readonly reason = signal('');
  protected readonly reasonMax = DOOR_REASON_MAX;
  protected readonly heading = computed(() => `${this.i18n.t('asf.door')} ${this.door()?.code ?? ''}`.trim());
  protected dateOf = dateOf;
  protected iso = isoOfDate;

  async ngOnInit(): Promise<void> {
    this.loading.set(true);
    try { this.fill(await this.facade.door(this.doorId())); } catch (e) { this.error.set(this.facade.errorText(e)); } finally { this.loading.set(false); }
  }
  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }

  private fill(d: DoorUnit): void { this.door.set(d); this.installedOn.set(d.installedOn); this.months.set(d.warrantyMonths); this.nextMaint.set(d.nextMaintenanceOn ?? ''); }

  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await work(); } catch (e) {
      this.error.set(this.facade.errorText(e));
      const d = this.door();
      if (d && this.facade.isConflict(e)) { try { this.fill(await this.facade.door(d.id)); } catch { /* gone */ } }
    } finally { this.busy.set(false); }
  }

  protected async copy(): Promise<void> {
    const url = this.door()?.publicUrl; if (!url) return;
    try { await navigator.clipboard.writeText(url); this.toast.show(this.i18n.t('asf.door.copied')); } catch { /* clipboard blocked: the link is selectable on screen */ }
  }

  protected async correct(): Promise<void> {
    const d = this.door(); if (!d) return;
    if (!this.installedOn()) { this.error.set(this.i18n.t('asf.door.errInstalled')); return; }
    if (!Number.isInteger(this.months()) || this.months() < 0 || this.months() > WARRANTY_MAX_MONTHS) { this.error.set(this.i18n.t('asf.door.errMonths')); return; }
    if (this.nextMaint() && this.nextMaint() < this.installedOn()) { this.error.set(this.i18n.t('asf.door.errMaint')); return; }
    await this.run(async () => {
      this.fill(await this.facade.correctDoor(d, { installedOn: this.installedOn(), warrantyMonths: this.months(), nextMaintenanceOn: this.nextMaint() || null }));
      this.toast.show(this.i18n.t('asf.toast.saved')); this.changed.emit();
    });
  }

  protected async rotate(): Promise<void> {
    const d = this.door(); if (!d || !(await this.confirm.ask(this.i18n.t('asf.door.rotateConfirm')))) return;
    await this.run(async () => { this.fill(await this.facade.rotateToken(d)); this.toast.show(this.i18n.t('asf.toast.rotated'), 5000); this.changed.emit(); });
  }

  /** R22: a reason of 3 to 200 characters, then a confirm; the server refuses a door with a live ticket (the message says so) */
  protected async deactivate(): Promise<void> {
    const d = this.door(); if (!d) return;
    if (!doorReasonOk(this.reason())) { this.error.set(this.i18n.t('asf.door.errReason')); return; }
    if (!(await this.confirm.ask(this.i18n.t('asf.door.deactivateConfirm', { code: d.code })))) return;
    await this.run(async () => { this.fill(await this.facade.deactivateDoor(d, this.reason())); this.reason.set(''); this.toast.show(this.i18n.t('asf.toast.deactivated')); this.changed.emit(); });
  }

  /** R23 */
  protected async reactivate(): Promise<void> {
    const d = this.door(); if (!d || !(await this.confirm.ask(this.i18n.t('asf.door.reactivateConfirm', { code: d.code })))) return;
    await this.run(async () => { this.fill(await this.facade.reactivateDoor(d)); this.toast.show(this.i18n.t('asf.toast.reactivated')); this.changed.emit(); });
  }

  protected async sticker(layout: StickerLayout): Promise<void> {
    const d = this.door(); if (!d) return;
    await this.run(async () => {
      try { await this.facade.openStickers({ id: d.orderId, no: d.orderNo }, layout, [d.id]); } catch (e) { this.error.set(documentErrorText(e, this.i18n) || this.facade.errorText(e)); }
    });
  }
}
