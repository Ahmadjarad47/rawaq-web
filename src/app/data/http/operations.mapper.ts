import { Job, JobKind, JobStatus, JobWindow, Team, TeamKind, TeamMember, ToScheduleRow } from '../../domain/delivery/delivery';
import { OrderStatus } from '../../domain/orders/order';
import { DayLoad, QueueRow, Station, StationKind, StationLoad } from '../../domain/production/production';
import { ChecklistItem, Inspection, InspectionResult, Outcome, QualityQueueRow } from '../../domain/quality/quality';
import { dateOf } from './crm.mapper';
import { enumFromApi, enumToApi } from './enum-map';

/** wire shapes of the operations module (docs/modules/08-operations.md); camelCase JSON, job status kebab-case (`on-the-way`) */
const ver = (etag: string | null | undefined, v: number | string | undefined | null): string | undefined => etag ?? (v === undefined || v === null ? undefined : String(v));

// ---- stations, load, queue ----
export interface StationDto { id: string; name: string; nameEn?: string | null; kind: StationKind; doorsPerDay: number; active: boolean; sortOrder: number; version: number | string }
export interface DayLoadDto { date: string; planned: number; capacity: number; over: boolean; pct: number }
export interface ProductionLoadDto { capacity: number; days: string[]; stations: { station: StationDto; days: DayLoadDto[] }[] }
export interface QueueRowDto {
  orderId: string; orderNo: string; customerName: string; doors: number; dueDate: string; startDate: string; etaDate: string; lateByDays: number; progress: number; stage: number;
}
export interface ProductionQueueDto { capacity: number; firstWorkDay: string; rows: QueueRowDto[] }
/** the server's plan: the day grid with every station's load, and the due-date queue, both computed against the working calendar from the settings */
export interface ProductionPlan { capacity: number; days: string[]; load: StationLoad[]; queue: QueueRow[]; firstWorkDay: string }

export function stationFromDto(d: StationDto, etag?: string | null): Station {
  const s: Station = { id: d.id, name: d.name, kind: d.kind, doorsPerDay: Number(d.doorsPerDay), active: d.active, sortOrder: d.sortOrder };
  if (d.nameEn) s.nameEn = d.nameEn;
  const v = ver(etag, d.version);
  if (v !== undefined) s.version = v;
  return s;
}
/** POST/PUT body; `sortOrder` is left out for a new station (the server appends it) */
export const stationToBody = (s: Station): unknown => ({
  name: s.name.trim(), nameEn: s.nameEn?.trim() || null, kind: s.kind, doorsPerDay: s.doorsPerDay, active: s.active,
  ...(s.sortOrder !== undefined ? { sortOrder: s.sortOrder } : {}),
});
const dayFromDto = (d: DayLoadDto): DayLoad => ({ date: dateOf(d.date), planned: Number(d.planned), capacity: Number(d.capacity), over: d.over, pct: Number(d.pct) });
export const queueRowFromDto = (r: QueueRowDto): QueueRow => ({
  orderId: r.orderId, orderNo: r.orderNo, customerName: r.customerName, doors: Number(r.doors), dueDate: dateOf(r.dueDate), startDate: dateOf(r.startDate),
  etaDate: dateOf(r.etaDate), lateByDays: Number(r.lateByDays), progress: Number(r.progress), stage: r.stage,
});
export const planFromDto = (l: ProductionLoadDto, q: ProductionQueueDto): ProductionPlan => ({
  capacity: Number(q.capacity ?? l.capacity), days: l.days.map(dateOf), firstWorkDay: dateOf(q.firstWorkDay),
  load: l.stations.map((s) => ({ station: stationFromDto(s.station), days: s.days.map(dayFromDto) })),
  queue: q.rows.map(queueRowFromDto),
});

// ---- quality ----
export interface QualityQueueRowDto { orderId: string; orderNo: string; customerName: string; doors: number; dueDate: string; rejects: number }
export interface ChecklistItemDto { code: string; ar: string; en: string; category?: string | null }
export interface InspectionResultDto { itemCode: string; ar?: string; en?: string; category?: string | null; pass: boolean; note?: string | null }
export interface InspectionDto {
  id: string; orderId: string; orderNo: string; customerName: string; date: string; inspector: string; outcome: Outcome; defectsCount: number;
  stageBefore: number; stageAfter: number; notes?: string | null; version: number | string; results?: InspectionResultDto[] | null;
}
/** the order as the server left it after an inspection / job status change */
export interface OrderStateDto { id: string; stage: number; status: string; version: number | string }
export interface OrderState { id: string; stage: number; status: OrderStatus; version: string }
export interface RecordInspectionDto { inspection: InspectionDto; order: OrderStateDto }
export interface RecordInspectionResult { inspection: Inspection; order: OrderState }

export const orderStateFromDto = (d: OrderStateDto): OrderState => ({ id: d.id, stage: d.stage, status: enumFromApi<OrderStatus>(d.status), version: String(d.version) });
export const qualityQueueRowFromDto = (d: QualityQueueRowDto): QualityQueueRow => ({
  orderId: d.orderId, orderNo: d.orderNo, customerName: d.customerName, doors: Number(d.doors), dueDate: dateOf(d.dueDate), rejects: Number(d.rejects),
});
/** the API's `code` is the checklist item id (the lookup code); labels in both languages */
export const checklistItemFromDto = (d: ChecklistItemDto): ChecklistItem => ({ id: d.code, ar: d.ar, en: d.en, category: d.category ?? '' });
const resultFromDto = (d: InspectionResultDto): InspectionResult => {
  const r: InspectionResult = { itemId: d.itemCode, pass: d.pass };
  if (d.note) r.note = d.note;
  return r;
};
export function inspectionFromDto(d: InspectionDto, etag?: string | null): Inspection {
  const i: Inspection = {
    id: d.id, orderId: d.orderId, orderNo: d.orderNo, customerName: d.customerName, date: dateOf(d.date), inspector: d.inspector,
    results: (d.results ?? []).map(resultFromDto), outcome: d.outcome, defectsCount: Number(d.defectsCount), stageBefore: d.stageBefore, stageAfter: d.stageAfter,
  };
  if (d.notes) i.notes = d.notes;
  const v = ver(etag, d.version);
  if (v !== undefined) i.version = v;
  return i;
}
/** POST body: the server computes `defectsCount` (never sent); the chosen outcome is explicit */
export const inspectionToBody = (i: Inspection): unknown => ({
  orderId: i.orderId, date: i.date, inspector: i.inspector.trim(), outcome: i.outcome, notes: i.notes?.trim() || null,
  results: i.results.map((r) => ({ itemCode: r.itemId, pass: r.pass, note: !r.pass && r.note?.trim() ? r.note.trim() : null })),
});

// ---- teams and jobs ----
export interface TeamMemberDto { position: number; name: string; userId?: string | null; userName?: string | null; userNameEn?: string | null }
export interface TeamDto {
  id: string; name: string; nameEn?: string | null; kind: TeamKind; members: string[]; active: boolean; version: number | string;
  /** part 16 */ capacity?: number; memberDetails?: TeamMemberDto[];
}
export interface JobDto {
  id: string; orderId: string; orderNo: string; customerName: string; kind: JobKind; teamId: string; date: string; window: JobWindow; status: string;
  address: string; notes?: string | null; completedAt?: string | null; firstJobDate?: string | null; rescheduleCount?: number; failCount?: number; version: number | string;
}
export interface JobStatusDto { job: JobDto; order?: OrderStateDto | null }
export interface JobStatusResult { job: Job; order: OrderState | null }
export interface ReadyRowDto { orderId: string; orderNo: string; customerName: string; site: string; dueDate: string; stage: number; kind: JobKind }

export function teamFromDto(d: TeamDto, etag?: string | null): Team {
  const t: Team = { id: d.id, name: d.name, kind: d.kind, members: [...d.members], active: d.active };
  if (d.nameEn) t.nameEn = d.nameEn;
  // part 16: the capacity and the members with their user links
  if (d.capacity !== undefined) t.capacity = d.capacity;
  if (d.memberDetails) {
    t.memberDetails = [...d.memberDetails].sort((a, b) => a.position - b.position).map((m) => {
      const r: TeamMember = { name: m.name };
      if (m.userId) r.userId = m.userId;
      if (m.userName) r.userName = m.userName;
      if (m.userNameEn) r.userNameEn = m.userNameEn;
      return r;
    });
  }
  const v = ver(etag, d.version);
  if (v !== undefined) t.version = v;
  return t;
}
/** part 16: with member details the members go as `{name, userId}` (blank rows dropped) and the capacity when set; without them, the plain names of part 08 */
export const teamToBody = (t: Team): unknown => ({
  name: t.name.trim(), nameEn: t.nameEn?.trim() || null, kind: t.kind,
  ...(t.capacity !== undefined ? { capacity: t.capacity } : {}),
  members: t.memberDetails
    ? t.memberDetails.map((m) => ({ name: m.name.trim(), userId: m.userId ?? null })).filter((m) => m.name || m.userId)
    : t.members.map((m) => m.trim()).filter(Boolean),
  active: t.active ?? true,
});

/** SPA `on_the_way` <-> API `on-the-way` */
export const jobStatusToApi = (s: JobStatus): string => enumToApi(s);
export const jobStatusFromApi = (s: string): JobStatus => enumFromApi<JobStatus>(s);

export function jobFromDto(d: JobDto, etag?: string | null): Job {
  const j: Job = {
    id: d.id, orderId: d.orderId, orderNo: d.orderNo, customerName: d.customerName, kind: d.kind, teamId: d.teamId, date: dateOf(d.date), window: d.window,
    status: jobStatusFromApi(d.status), address: d.address,
  };
  if (d.notes) j.notes = d.notes;
  if (d.completedAt) j.completedAt = d.completedAt;
  // part 24: the first day the job was put on and how many times it was moved or failed
  if (d.firstJobDate) j.firstJobDate = dateOf(d.firstJobDate);
  if (d.rescheduleCount) j.rescheduleCount = d.rescheduleCount;
  if (d.failCount) j.failCount = d.failCount;
  const v = ver(etag, d.version);
  if (v !== undefined) j.version = v;
  return j;
}
/** POST body (`kind` is the team's: the server rejects another one with `Job.KindMismatch`) */
export const jobToCreateBody = (j: Job): unknown => ({
  orderId: j.orderId, teamId: j.teamId, kind: j.kind, date: j.date, window: j.window, address: j.address.trim() || undefined, notes: j.notes?.trim() || null,
});
/** PUT body: team, date, window, address and notes only (the order and kind never change) */
export const jobToUpdateBody = (j: Job): unknown => ({ teamId: j.teamId, date: j.date, window: j.window, address: j.address.trim(), notes: j.notes?.trim() || null });
/** did anything besides the status change? (a status-only edit must not PUT: a `done` job is not editable) */
export const jobFieldsChanged = (a: Job, b: Job): boolean =>
  a.teamId !== b.teamId || a.date !== b.date || a.window !== b.window || a.address.trim() !== b.address.trim() || (a.notes ?? '').trim() !== (b.notes ?? '').trim();
export const readyRowFromDto = (d: ReadyRowDto): ToScheduleRow => ({
  orderId: d.orderId, orderNo: d.orderNo, customerName: d.customerName, site: d.site, dueDate: dateOf(d.dueDate), kind: d.kind,
});
