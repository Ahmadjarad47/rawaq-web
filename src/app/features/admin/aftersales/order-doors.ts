import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { documentErrorText } from '../../../data/http/document.service';
import { DoorUnitRow, StickerLayout } from '../../../domain/aftersales/aftersales';
import { FDatePipe, MATERIAL_UI, TPipe } from '../../../shared/ui';
import { MESSAGES } from './aftersales.i18n';
import { AftersalesFacade } from './aftersales.facade';
import { TicketModal } from './ticket-modal';

/**
 * "Doors & warranty" of the order dialog (part 19): how many doors the order has as units, when the last warranty ends, the open service requests, the sticker sheet (A4 or thermal) and a new service request.
 * It is only shown with the server and the `aftersales.view` permission; the units exist from the Installed stage on.
 */
@Component({
  selector: 'app-order-doors',
  imports: [...MATERIAL_UI, FDatePipe, TicketModal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <section>
        <h3 class="sec">{{ 'asf.order.title' | t }}</h3>
        @if (doors().length) {
          <dl class="kv">
            <dt>{{ 'asf.order.count' | t }}</dt><dd>{{ doors().length }}</dd>
            <dt>{{ 'asf.order.ends' | t }}</dt><dd>{{ endsOn() | fdate }}</dd>
            <dt>{{ 'asf.order.open' | t }}</dt><dd>{{ openTickets() }}</dd>
          </dl>
          <div class="row">
            <button matButton="outlined" type="button" [matMenuTriggerFor]="menu" [disabled]="busy()"><mat-icon svgIcon="qr" /> {{ 'asf.order.stickers' | t }}</button>
            <mat-menu #menu="matMenu">
              <button mat-menu-item type="button" (click)="print('a4-24')">{{ 'asf.order.a4' | t }}</button>
              <button mat-menu-item type="button" (click)="print('label-100x60')">{{ 'asf.order.thermal' | t }}</button>
            </mat-menu>
            @if (can('aftersales.create') && !cancelled()) {
              <button matButton="outlined" type="button" (click)="ticketOpen.set(true)"><mat-icon svgIcon="wrench" /> {{ 'asf.order.newTicket' | t }}</button>
            }
          </div>
        } @else { <p class="muted">{{ 'asf.order.none' | t }}</p> }
      </section>
      @if (ticketOpen()) { <app-ticket-modal [orderId]="orderId()" [orderLabel]="orderNo()" (closed)="ticketOpen.set(false)" (changed)="load()" /> }
    }`,
})
export class OrderDoors implements OnInit {
  protected readonly can = permChecker();
  readonly orderId = input.required<string>();
  readonly orderNo = input.required<string>();
  readonly cancelled = input(false);
  private readonly facade = inject(AftersalesFacade);
  private readonly toast = inject(Toast);
  private readonly i18n = inject(I18n);
  protected readonly doors = signal<DoorUnitRow[]>([]);
  protected readonly busy = signal(false);
  protected readonly ticketOpen = signal(false);
  protected readonly visible = computed(() => this.facade.available && this.can('aftersales.view'));
  protected readonly endsOn = computed(() => this.doors().map((d) => d.warrantyEndsOn).sort().at(-1) ?? '');
  protected readonly openTickets = computed(() => this.doors().reduce((n, d) => n + d.openTickets, 0));

  constructor() { this.i18n.add(MESSAGES); }
  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    if (!this.visible()) return;
    try { this.doors.set(await this.facade.doorsOfOrder(this.orderId())); } catch { /* the section just stays empty: the order dialog works without it */ }
  }

  protected async print(layout: StickerLayout): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try { await this.facade.openStickers({ id: this.orderId(), no: this.orderNo() }, layout); } catch (e) { this.toast.show(documentErrorText(e, this.i18n) || this.facade.errorText(e), 5000); } finally { this.busy.set(false); }
  }
}
