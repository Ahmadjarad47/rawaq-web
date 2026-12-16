import { Injectable, inject } from '@angular/core';
import {
  DoorCorrection, DoorUnit, DoorUnitRow, PublicDoor, PublicRequestResult, ServiceTicket, StickerLayout, TicketCounts, TicketEdit, TicketRow, TicketStatus, VisitWindow,
} from '../../domain/aftersales/aftersales';
import { Paged } from '../server-pager';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { PagedList } from './http-repository';
import { botTrap } from './bot-trap';

/** the filters of `GET /door-units`: one order, a text (code, customer, phone), the warranty state and the installing team */
/** `active`: true the doors in service, false the ones taken out (R22), unset both */
export interface DoorQuery { orderId?: string; q?: string; warranty?: 'active' | 'expired' | ''; teamId?: string; active?: boolean | null }
/** the filters of `GET /service-tickets` (dates are the visit date) */
export interface TicketQuery { status?: TicketStatus | 'all'; teamId?: string; from?: string; to?: string; inWarranty?: boolean | null; q?: string }
export interface NewTicket { orderId: string; doorUnitId?: string | null; contactName?: string; contactPhone?: string; description: string }

type WithVersion<T> = Omit<T, 'version'> & { version: number | string };
const withVersion = <T extends { version: string }>(body: WithVersion<T>, etag: string | null): T => ({ ...body, version: etag ?? String(body.version) }) as unknown as T;

/**
 * After-sales endpoints (docs/modules/19-aftersales.md): `aftersales.view` reads, `.create` opens a ticket, `.edit` changes doors and tickets, `.delete` removes a ticket.
 * Every change after the create carries `If-Match` (the ETag of the record read before).
 */
@Injectable({ providedIn: 'root' })
export class AftersalesApi {
  private readonly api = inject(ApiClient);
  private readonly documents = inject(DocumentService);

  async doors(f: DoorQuery, page: number, pageSize: number): Promise<Paged<DoorUnitRow>> {
    const r = await this.api.get<PagedList<DoorUnitRow>>('/door-units', { orderId: f.orderId || undefined, q: f.q?.trim() || undefined, warranty: f.warranty || undefined, teamId: f.teamId || undefined, active: f.active === null || f.active === undefined ? undefined : f.active, page, pageSize: Math.min(pageSize, 200) });
    return { items: r.items, total: r.total };
  }
  /** every door of an order (the order page) */
  async doorsOfOrder(orderId: string): Promise<DoorUnitRow[]> { return (await this.doors({ orderId }, 1, 200)).items; }
  async door(id: string): Promise<DoorUnit> {
    const r = await this.api.request<WithVersion<DoorUnit>>('GET', `/door-units/${encodeURIComponent(id)}`);
    return withVersion<DoorUnit>(r.body, r.etag);
  }
  /** R16: correct the install day, the warranty months and the next maintenance day */
  async correctDoor(d: Pick<DoorUnit, 'id' | 'version'>, c: DoorCorrection): Promise<DoorUnit> {
    const r = await this.api.request<WithVersion<DoorUnit>>('PUT', `/door-units/${d.id}`, { body: c, ifMatch: d.version });
    return withVersion<DoorUnit>(r.body, r.etag);
  }
  /** R17: a new public token; the old sticker stops working at once */
  async rotateToken(d: Pick<DoorUnit, 'id' | 'version'>): Promise<{ publicUrl: string; version: string }> {
    const r = await this.api.request<{ publicUrl: string; version: number }>('POST', `/door-units/${d.id}/rotate-token`, { ifMatch: d.version });
    return { publicUrl: r.body.publicUrl, version: r.etag ?? String(r.body.version) };
  }
  /** R22: take the door out of service (removed or replaced) with a reason of 3 to 200 characters */
  async deactivateDoor(d: Pick<DoorUnit, 'id' | 'version'>, reason: string): Promise<DoorUnit> {
    const r = await this.api.request<WithVersion<DoorUnit>>('POST', `/door-units/${d.id}/deactivate`, { body: { reason: reason.trim() }, ifMatch: d.version });
    return withVersion<DoorUnit>(r.body, r.etag);
  }
  /** R23: put a door taken out by mistake back in service */
  async reactivateDoor(d: Pick<DoorUnit, 'id' | 'version'>): Promise<DoorUnit> {
    const r = await this.api.request<WithVersion<DoorUnit>>('POST', `/door-units/${d.id}/reactivate`, { ifMatch: d.version });
    return withVersion<DoorUnit>(r.body, r.etag);
  }
  /** the sticker sheet of an order in a new tab (`unitIds` prints only some of the doors) */
  openStickers(order: { id: string; no: string }, layout: StickerLayout, unitIds: string[] = []): Promise<'opened' | 'downloaded'> {
    const query = unitIds.map((u) => `unitIds=${encodeURIComponent(u)}`).join('&');
    return this.documents.openPdf(`/orders/${order.id}/door-units/stickers.pdf${query ? '?' + query : ''}`, { layout }, `stickers-${order.no}.pdf`);
  }

  async tickets(f: TicketQuery, page: number, pageSize: number): Promise<Paged<TicketRow>> {
    const r = await this.api.get<PagedList<TicketRow>>('/service-tickets', {
      status: f.status && f.status !== 'all' ? f.status : 'all', teamId: f.teamId || undefined, from: f.from || undefined, to: f.to || undefined,
      inWarranty: f.inWarranty === null || f.inWarranty === undefined ? undefined : f.inWarranty, q: f.q?.trim() || undefined, page, pageSize: Math.min(pageSize, 200),
    });
    return { items: r.items, total: r.total };
  }
  ticketCounts(): Promise<TicketCounts> { return this.api.get<TicketCounts>('/service-tickets/counts'); }
  async ticket(id: string): Promise<ServiceTicket> {
    const r = await this.api.request<WithVersion<ServiceTicket>>('GET', `/service-tickets/${encodeURIComponent(id)}`);
    return withVersion<ServiceTicket>(r.body, r.etag);
  }
  async createTicket(t: NewTicket): Promise<ServiceTicket> {
    const r = await this.api.request<WithVersion<ServiceTicket>>('POST', '/service-tickets', { body: { orderId: t.orderId, doorUnitId: t.doorUnitId || null, contactName: t.contactName?.trim() || null, contactPhone: t.contactPhone?.trim() || null, description: t.description.trim() } });
    return withVersion<ServiceTicket>(r.body, r.etag);
  }
  async editTicket(t: Pick<ServiceTicket, 'id' | 'version'>, e: TicketEdit): Promise<ServiceTicket> {
    const r = await this.api.request<WithVersion<ServiceTicket>>('PUT', `/service-tickets/${t.id}`, { body: e, ifMatch: t.version });
    return withVersion<ServiceTicket>(r.body, r.etag);
  }
  async scheduleTicket(t: Pick<ServiceTicket, 'id' | 'version'>, visitDate: string, visitWindow: VisitWindow, teamId: string): Promise<ServiceTicket> {
    const r = await this.api.request<WithVersion<ServiceTicket>>('POST', `/service-tickets/${t.id}/schedule`, { body: { visitDate, visitWindow, teamId }, ifMatch: t.version });
    return withVersion<ServiceTicket>(r.body, r.etag);
  }
  async setTicketStatus(t: Pick<ServiceTicket, 'id' | 'version'>, status: 'open' | 'done' | 'closed' | 'cancelled', resolutionNote?: string, chargeAmount?: number | null): Promise<ServiceTicket> {
    const r = await this.api.request<WithVersion<ServiceTicket>>('POST', `/service-tickets/${t.id}/status`, { body: { status, resolutionNote: resolutionNote?.trim() || null, chargeAmount: chargeAmount ?? null }, ifMatch: t.version });
    return withVersion<ServiceTicket>(r.body, r.etag);
  }
  async removeTicket(t: Pick<ServiceTicket, 'id' | 'version'>): Promise<void> { await this.api.delete(`/service-tickets/${t.id}`, { ifMatch: t.version }); }
}

/** the anonymous door page and its service request (`/public/doors/{token}`): nothing private comes back, and the request is rate limited (429) */
@Injectable({ providedIn: 'root' })
export class PublicDoorApi {
  private readonly api = inject(ApiClient);

  door(token: string): Promise<PublicDoor> { return this.api.get<PublicDoor>(`/public/doors/${encodeURIComponent(token)}`); }
  /** 201 a new ticket, 200 the door's live ticket the request was added to; `website` is the bot trap (botTrap(): empty unless a bot filled the hidden field) */
  async request(token: string, r: { name: string; phone: string; description: string }): Promise<PublicRequestResult> {
    const res = await this.api.request<PublicRequestResult>('POST', `/public/doors/${encodeURIComponent(token)}/service-requests`, { body: { ...r, website: botTrap() } });
    return res.body;
  }
}
