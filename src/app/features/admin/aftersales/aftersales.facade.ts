import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { AftersalesApi, NewTicket } from '../../../data/http/aftersales.api';
import { ASF_ERR_MESSAGES, asfErrorText, isAftersalesConflict } from '../../../data/http/aftersales.errors';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { OperationsApi } from '../../../data/http/operations.api';
import { ServerPager } from '../../../data/server-pager';
import { Team } from '../../../domain/delivery/delivery';
import {
  DoorCorrection, DoorUnit, DoorUnitRow, EMPTY_TICKET_COUNTS, ServiceTicket, StickerLayout, TicketCounts, TicketEdit, TicketRow, TicketStatus, VisitWindow,
} from '../../../domain/aftersales/aftersales';

const HTTP = DATA_MODE === 'http';

/** what the ticket list sends: the status button, the team, the in-warranty filter and the search text */
export interface TicketPageQuery { status: TicketStatus | 'all'; teamId: string; inWarranty: '' | 'yes' | 'no'; q: string }
/** what the door list sends: the search text, the warranty state, the installing team and in service / taken out (R22) */
export interface DoorPageQuery { q: string; warranty: '' | 'active' | 'expired'; teamId: string; active: '' | 'yes' | 'no' }

/**
 * After-sales (spec 19). The demo builds have no backend (`available` false): the screens say so. http: both lists are SERVER paged (`GET /service-tickets`, `GET /door-units`), the status counters are
 * `GET /service-tickets/counts`, one record is read with its ETag before it is edited and every change carries `If-Match`. A 412/409/404 re-reads the record and the lists.
 */
@Injectable({ providedIn: 'root' })
export class AftersalesFacade {
  private readonly api = HTTP ? inject(AftersalesApi) : null;
  private readonly ops = HTTP ? inject(OperationsApi) : null;
  private readonly i18n = inject(I18n);
  /** false in the demo / share builds (no backend) */
  readonly available = HTTP;
  readonly counts = signal<TicketCounts>(EMPTY_TICKET_COUNTS);
  readonly teams = signal<Team[]>([]);
  readonly loaded = signal(false);
  readonly summary = computed(() => this.counts());

  readonly tickets = new ServerPager<TicketRow, TicketPageQuery>(
    async (q, page, size) => this.api
      ? this.api.tickets({ status: q.status, teamId: q.teamId || undefined, inWarranty: q.inWarranty === '' ? null : q.inWarranty === 'yes', q: q.q }, page, size)
      : { items: [], total: 0 },
    { status: 'all', teamId: '', inWarranty: '', q: '' },
    { pageSize: 10 },
  );
  readonly doors = new ServerPager<DoorUnitRow, DoorPageQuery>(
    async (q, page, size) => this.api ? this.api.doors({ q: q.q, warranty: q.warranty, teamId: q.teamId || undefined, active: q.active === '' ? null : q.active === 'yes' }, page, size) : { items: [], total: 0 },
    { q: '', warranty: '', teamId: '', active: '' },
    { pageSize: 10 },
  );

  constructor() { this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(ASF_ERR_MESSAGES); }

  /** the screen opens: first page of the tickets + the counters + the teams of the filters */
  async openTickets(): Promise<void> {
    if (!this.api) { this.loaded.set(true); return; }
    await Promise.all([this.tickets.reload(), this.refreshCounts().catch(() => undefined), this.loadTeams()]);
    this.loaded.set(true);
  }
  /** the doors tab opens (first time) or a live event arrives */
  async openDoors(): Promise<void> { if (this.api && !this.doors.loadedOnce()) await this.doors.reload(); }
  /** live event / after a write */
  async refresh(): Promise<void> {
    await Promise.all([this.tickets.reload(), this.refreshCounts().catch(() => undefined), this.doors.loadedOnce() ? this.doors.reload() : Promise.resolve()]);
  }
  async refreshCounts(): Promise<void> { if (this.api) this.counts.set(await this.api.ticketCounts()); }
  async loadTeams(): Promise<void> {
    if (!this.ops || this.teams().length) return;
    try { this.teams.set((await this.ops.listTeams()).filter((t) => t.active !== false)); } catch { /* the team list is optional: the lists still work without it */ }
  }

  ticket(id: string): Promise<ServiceTicket> { return this.need().ticket(id); }
  door(id: string): Promise<DoorUnit> { return this.need().door(id); }
  doorsOfOrder(orderId: string): Promise<DoorUnitRow[]> { return this.need().doorsOfOrder(orderId); }

  async createTicket(t: NewTicket): Promise<ServiceTicket> { const r = await this.need().createTicket(t); void this.refresh(); return r; }
  async editTicket(t: ServiceTicket, e: TicketEdit): Promise<ServiceTicket> { const r = await this.need().editTicket(t, e); void this.refresh(); return r; }
  async scheduleTicket(t: ServiceTicket, date: string, window: VisitWindow, teamId: string): Promise<ServiceTicket> {
    const r = await this.need().scheduleTicket(t, date, window, teamId); void this.refresh(); return r;
  }
  async setStatus(t: ServiceTicket, status: 'open' | 'done' | 'closed' | 'cancelled', note?: string, charge?: number | null): Promise<ServiceTicket> {
    const r = await this.need().setTicketStatus(t, status, note, charge); void this.refresh(); return r;
  }
  async removeTicket(t: ServiceTicket): Promise<void> { await this.need().removeTicket(t); void this.refresh(); }
  async correctDoor(d: DoorUnit, c: DoorCorrection): Promise<DoorUnit> { const r = await this.need().correctDoor(d, c); void this.refresh(); return r; }
  async rotateToken(d: DoorUnit): Promise<DoorUnit> { await this.need().rotateToken(d); const r = await this.need().door(d.id); void this.refresh(); return r; }
  async deactivateDoor(d: DoorUnit, reason: string): Promise<DoorUnit> { const r = await this.need().deactivateDoor(d, reason); void this.refresh(); return r; }
  async reactivateDoor(d: DoorUnit): Promise<DoorUnit> { const r = await this.need().reactivateDoor(d); void this.refresh(); return r; }
  openStickers(order: { id: string; no: string }, layout: StickerLayout, unitIds: string[] = []): Promise<'opened' | 'downloaded'> { return this.need().openStickers(order, layout, unitIds); }

  errorText(e: unknown): string { return asfErrorText(e, this.i18n); }
  /** after a conflict the record and the lists are stale */
  isConflict = isAftersalesConflict;

  private need(): AftersalesApi { if (!this.api) throw new Error('After-sales needs the server'); return this.api; }
}
