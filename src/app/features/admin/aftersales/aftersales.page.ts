import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { PageEvent } from '@angular/material/paginator';
import { debounced } from '../../../data/server-pager';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { onQueryParam } from '../shared/deep-link';
import { DoorUnit, DoorUnitRow, TICKET_STATUSES, TicketRow, TicketStatus } from '../../../domain/aftersales/aftersales';
import { Alert, Empty, FDatePipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe } from '../../../shared/ui';
import { MESSAGES } from './aftersales.i18n';
import { REVIEW_MESSAGES } from './reviews.i18n';
import { ReviewsTab } from './reviews-tab';
import { AftersalesFacade } from './aftersales.facade';
import { DoorModal } from './door-modal';
import { TICKET_KIND, TicketModal } from './ticket-modal';

/** `/admin/aftersales` (`?tab=reviews&review={id}` opens the reviews tab and one review, from the low-rating notification): the service requests (status buttons with counters, a table, the ticket dialog; `?ticket={id}` opens one directly, from the notification) and the installed doors (search, warranty filter, the door dialog). */
@Component({
  selector: 'app-aftersales-page',
  imports: [Alert, DoorModal, Empty, FDatePipe, PageHead, Pill, ReviewsTab, TicketModal, TPipe, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './aftersales.page.html',
  styleUrl: './aftersales.page.scss',
})
export default class AftersalesPage {
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(AftersalesFacade);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly tickets = this.facade.tickets;
  protected readonly doors = this.facade.doors;
  protected readonly statuses = TICKET_STATUSES;
  protected kindOf = (s: TicketStatus): PillKind => TICKET_KIND[s];
  protected readonly tab = signal(0);
  protected readonly tq = signal(this.tickets.query().q);
  protected readonly dq = signal(this.doors.query().q);
  protected readonly status = computed(() => this.tickets.query().status);
  protected readonly ticketTeam = computed(() => this.tickets.query().teamId);
  protected readonly ticketWarranty = computed(() => this.tickets.query().inWarranty);
  protected readonly doorWarranty = computed(() => this.doors.query().warranty);
  protected readonly doorActive = computed(() => this.doors.query().active);
  protected readonly ticketCols = ['no', 'door', 'customer', 'contact', 'visit', 'team', 'warranty', 'status'];
  protected readonly doorCols = ['code', 'order', 'customer', 'product', 'installed', 'ends', 'maintenance', 'tickets'];
  protected readonly ticketFiltered = computed(() => { const f = this.tickets.query(); return !!(f.teamId || f.inWarranty || f.q.trim() || f.status !== 'all'); });
  protected readonly doorFiltered = computed(() => { const f = this.doors.query(); return !!(f.warranty || f.active || f.q.trim()); });
  /** the ticket dialog: an existing ticket, or a new one for an order and a door */
  protected readonly openTicketId = signal<string | null>(null);
  protected readonly newTicket = signal<{ orderId: string; orderLabel: string; doorId: string } | null>(null);
  protected readonly openDoorId = signal<string | null>(null);
  /** part 25: `?review={id}` opens that review in the reviews tab */
  protected readonly reviewId = signal<string | null>(null);
  private readonly searchTickets = debounced((q: string) => { void this.tickets.setQuery({ q }); }, 300);
  private readonly searchDoors = debounced((q: string) => { void this.doors.setQuery({ q }); }, 300);

  constructor() {
    inject(I18n).add(MESSAGES);
    inject(I18n).add(REVIEW_MESSAGES);
    inject(DestroyRef).onDestroy(() => { this.searchTickets.cancel(); this.searchDoors.cancel(); });
    void this.facade.openTickets();
    // ?ticket={id} (the link of the notification) opens that ticket, also when the page is already open
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((p) => {
      const id = p.get('ticket'); if (id) this.openTicketId.set(id);
      const review = p.get('review');
      if (review || p.get('tab') === 'reviews') this.tab.set(2);
      if (review) this.reviewId.set(review);
    });
    // part 14: `?door={id}` (the command palette) opens that door on the installed-doors tab
    onQueryParam('door', (id) => { this.setTab(1); this.openDoorId.set(id); });
  }

  protected setTab(i: number): void { this.tab.set(i); if (i === 1) void this.facade.openDoors(); }
  protected count = (s: TicketStatus | 'all'): number => this.facade.summary()[s];
  protected setStatus(v: TicketStatus | 'all'): void { void this.tickets.setQuery({ status: v }); }
  protected setTicketQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.tq.set(v); this.searchTickets(v); }
  protected setTicketTeam(v: string): void { void this.tickets.setQuery({ teamId: v }); }
  protected setTicketWarranty(v: '' | 'yes' | 'no'): void { void this.tickets.setQuery({ inWarranty: v }); }
  protected onTicketPage(e: PageEvent): void { void this.tickets.setPage(e.pageIndex, e.pageSize); }
  protected clearTickets(): void { this.tq.set(''); void this.tickets.setQuery({ status: 'all', teamId: '', inWarranty: '', q: '' }); }
  protected setDoorQ(e: Event): void { const v = (e.target as HTMLInputElement).value; this.dq.set(v); this.searchDoors(v); }
  protected setDoorWarranty(v: '' | 'active' | 'expired'): void { void this.doors.setQuery({ warranty: v }); }
  protected setDoorActive(v: '' | 'yes' | 'no'): void { void this.doors.setQuery({ active: v }); }
  protected onDoorPage(e: PageEvent): void { void this.doors.setPage(e.pageIndex, e.pageSize); }
  protected clearDoors(): void { this.dq.set(''); void this.doors.setQuery({ q: '', warranty: '', active: '' }); }

  protected showTicket(t: TicketRow): void { this.openTicketId.set(t.id); }
  protected showDoor(d: DoorUnitRow): void { this.openDoorId.set(d.id); }
  /** the door dialog asks for a ticket on its door */
  protected ticketForDoor(d: DoorUnit): void { this.openDoorId.set(null); this.newTicket.set({ orderId: d.orderId, orderLabel: d.orderNo, doorId: d.id }); }
  protected ticketFromDoor(id: string): void { this.openDoorId.set(null); this.openTicketId.set(id); }
  protected closeTicket(): void {
    this.openTicketId.set(null); this.newTicket.set(null);
    if (this.route.snapshot.queryParamMap.has('ticket')) void this.router.navigate([], { relativeTo: this.route, queryParams: { ticket: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
  protected refresh(): void { void this.facade.refresh(); }
  /** the review dialog closed: `?review=` goes, so the same link opens it again */
  protected reviewClosed(): void {
    this.reviewId.set(null);
    if (this.route.snapshot.queryParamMap.has('review')) void this.router.navigate([], { relativeTo: this.route, queryParams: { review: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }
}
