import { Injectable, inject } from '@angular/core';
import { CalendarData, CalendarEntry, CalendarFilters, CalendarKind, EntryStatus, Holiday } from '../../domain/delivery/calendar';
import { JobWindow, LinkableUser, TeamKind } from '../../domain/delivery/delivery';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { dateOf } from './crm.mapper';
import { enumFromApi, enumToApi } from './enum-map';

/** GET /calendar (docs/modules/16-teams-calendar.md section 5) */
export interface CalendarEntryDto {
  type: 'job' | 'visit'; id: string; teamId: string; date: string; window: JobWindow; kind: CalendarKind; status: string; orderId: string; orderNo: string;
  customerName: string; address: string; doors?: number | null; notes?: string | null; version: number | string; ticketNo?: string | null; doorCode?: string | null; inWarranty?: boolean | null;
}
export interface CalendarDto {
  from: string; to: string; today: string; visitsVisible: boolean;
  days: { date: string; weekend: boolean; workDay: boolean; holiday?: { id: string; name: string; nameEn?: string | null } | null }[];
  teams: { id: string; name: string; nameEn?: string | null; kind: TeamKind; active: boolean; capacity: number; members: string[]; jobsDone?: number; onTime?: number; onTimePct?: number | null }[];
  entries: CalendarEntryDto[];
  load: { teamId: string; date: string; count: number; capacity: number; over: boolean }[];
}
export interface HolidayDto { id: string; date: string; name: string; nameEn?: string | null; version: number | string }

export function entryFromDto(d: CalendarEntryDto): CalendarEntry {
  const e: CalendarEntry = {
    type: d.type, id: d.id, teamId: d.teamId, date: dateOf(d.date), window: d.window, kind: d.kind, status: enumFromApi<EntryStatus>(d.status),
    orderId: d.orderId, orderNo: d.orderNo, customerName: d.customerName, address: d.address, version: String(d.version),
  };
  if (d.doors !== undefined && d.doors !== null) e.doors = d.doors;
  if (d.notes) e.notes = d.notes;
  if (d.ticketNo) e.ticketNo = d.ticketNo;
  if (d.doorCode) e.doorCode = d.doorCode;
  if (d.inWarranty !== undefined && d.inWarranty !== null) e.inWarranty = d.inWarranty;
  return e;
}
export const calendarFromDto = (d: CalendarDto): CalendarData => ({
  from: dateOf(d.from), to: dateOf(d.to), today: dateOf(d.today), visitsVisible: d.visitsVisible,
  days: d.days.map((x) => ({
    date: dateOf(x.date), weekend: x.weekend, workDay: x.workDay,
    holiday: x.holiday ? { id: x.holiday.id, name: x.holiday.name, ...(x.holiday.nameEn ? { nameEn: x.holiday.nameEn } : {}) } : null,
  })),
  teams: d.teams.map((t) => ({ id: t.id, name: t.name, ...(t.nameEn ? { nameEn: t.nameEn } : {}), kind: t.kind, active: t.active, capacity: t.capacity, members: [...t.members], jobsDone: t.jobsDone ?? 0, onTime: t.onTime ?? 0, onTimePct: t.onTimePct ?? null })),
  entries: d.entries.map(entryFromDto),
  load: d.load.map((l) => ({ ...l, date: dateOf(l.date) })),
});
export const holidayFromDto = (d: HolidayDto, etag?: string | null): Holiday => ({
  id: d.id, date: dateOf(d.date), name: d.name, ...(d.nameEn ? { nameEn: d.nameEn } : {}), version: etag ?? String(d.version),
});

/** part 16: the calendar, the public holidays and the users a team member can be linked to */
@Injectable({ providedIn: 'root' })
export class CalendarApi {
  private readonly api = inject(ApiClient);
  private readonly documents = inject(DocumentService);

  async calendar(from: string, to: string, f: CalendarFilters = {}): Promise<CalendarData> {
    return calendarFromDto(await this.api.get<CalendarDto>('/calendar', { from, to, teamId: f.teamId, kind: f.kind, status: f.status ? enumToApi(f.status) : undefined }));
  }
  async holidays(from: string, to: string): Promise<Holiday[]> { return (await this.api.get<HolidayDto[]>('/holidays', { from, to })).map((d) => holidayFromDto(d)); }
  async createHoliday(h: Pick<Holiday, 'date' | 'name' | 'nameEn'>): Promise<Holiday> {
    const r = await this.api.request<HolidayDto>('POST', '/holidays', { body: { date: h.date, name: h.name.trim(), nameEn: h.nameEn?.trim() || null } });
    return holidayFromDto(r.body, r.etag);
  }
  removeHoliday(h: Holiday): Promise<void> { return this.api.delete(`/holidays/${h.id}`, { ifMatch: h.version }); }
  linkableUsers(q?: string): Promise<LinkableUser[]> { return this.api.get<LinkableUser[]>('/teams/linkable-users', { q: q || undefined }); }
  /** the QR job card PDF (opened in a new tab) */
  jobCard(jobId: string, orderNo: string, lang: 'ar' | 'en'): Promise<'opened' | 'downloaded'> { return this.documents.openPdf(`/jobs/${jobId}/card.pdf`, { lang }, `job-${orderNo}.pdf`); }
  /** the day sheet PDF of a team */
  daySheet(teamId: string, date: string, lang: 'ar' | 'en'): Promise<'opened' | 'downloaded'> { return this.documents.openPdf(`/teams/${teamId}/day-sheet.pdf`, { date, lang }, `day-sheet-${date}.pdf`); }
}
