import { IsoDate, addDays } from '../shared/dates';
import { JobStatus, JobWindow, TeamKind, isWeekend, weekStart } from './delivery';

/** Part 16: the delivery calendar (GET /calendar). Pure types and rules, no Angular. */
export type CalendarView = 'week' | 'month';
export type CalendarKind = TeamKind | 'service';
export type EntryType = 'job' | 'visit';
/** a job status, or the status of a service ticket on the calendar (`scheduled` / `done`) */
export type EntryStatus = JobStatus | 'scheduled';
export const CALENDAR_KINDS: CalendarKind[] = ['delivery', 'installation', 'service'];
export const CALENDAR_STATUSES: JobStatus[] = ['planned', 'on_the_way', 'done', 'failed'];

export interface HolidayRef { id: string; name: string; nameEn?: string }
export interface Holiday extends HolidayRef { date: IsoDate; version?: string }
export interface CalendarDay { date: IsoDate; weekend: boolean; workDay: boolean; holiday: HolidayRef | null }
/** a team lane; `jobsDone`/`onTime`/`onTimePct` are the part 24 on-time share for the shown period (spec 16 R18; `onTimePct` null when the team finished nothing) */
export interface CalendarLane { id: string; name: string; nameEn?: string; kind: TeamKind; active: boolean; capacity: number; members: string[]; jobsDone?: number; onTime?: number; onTimePct?: number | null }
export interface CalendarEntry {
  type: EntryType; id: string; teamId: string; date: IsoDate; window: JobWindow; kind: CalendarKind; status: EntryStatus;
  orderId: string; orderNo: string; customerName: string; address: string; doors?: number; notes?: string; version: string;
  ticketNo?: string; doorCode?: string; inWarranty?: boolean;
}
export interface CalendarLoad { teamId: string; date: IsoDate; count: number; capacity: number; over: boolean }
export interface CalendarData {
  from: IsoDate; to: IsoDate; today: IsoDate; visitsVisible: boolean;
  days: CalendarDay[]; teams: CalendarLane[]; entries: CalendarEntry[]; load: CalendarLoad[];
}
export interface CalendarFilters { teamId?: string; kind?: CalendarKind; status?: JobStatus }

/** the period a view shows around `anchor`: the Sunday..Saturday week, or the six weeks (42 days, the API limit) from the Sunday on or before the 1st of the month */
export const periodOf = (view: CalendarView, anchor: IsoDate): { from: IsoDate; to: IsoDate } => {
  if (view === 'week') { const from = weekStart(anchor); return { from, to: addDays(from, 6) }; }
  const from = weekStart(anchor.slice(0, 8) + '01');
  return { from, to: addDays(from, 41) };
};
/** the anchor one step back or forward: a week, or a calendar month (kept on the 1st) */
export const shiftAnchor = (view: CalendarView, anchor: IsoDate, step: number): IsoDate => {
  if (view === 'week') return addDays(anchor, step * 7);
  const [y, m] = anchor.split('-').map(Number);
  const d = new Date(y, m - 1 + step, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

/** the entries of one lane on one day, morning first */
export const entriesAt = (entries: CalendarEntry[], teamId: string, date: IsoDate): CalendarEntry[] =>
  entries.filter((e) => e.teamId === teamId && e.date === date).sort((a, b) => a.window.localeCompare(b.window) || a.orderNo.localeCompare(b.orderNo));
export const entriesOn = (entries: CalendarEntry[], date: IsoDate): CalendarEntry[] =>
  entries.filter((e) => e.date === date).sort((a, b) => a.window.localeCompare(b.window) || a.orderNo.localeCompare(b.orderNo));
export const loadAt = (load: CalendarLoad[], teamId: string, date: IsoDate): CalendarLoad | undefined => load.find((l) => l.teamId === teamId && l.date === date);

/** why an entry cannot be dropped on a lane and day (null = it can): the server rules of PUT /jobs (spec 08 R16, R20, spec 16 R11) and the visit schedule (spec 19 R11, R12) */
export type DropRefusal = 'weekend' | 'kind' | 'final' | 'inactive' | 'past' | 'same';
export const dropRefusal = (e: CalendarEntry, lane: CalendarLane, date: IsoDate, today: IsoDate): DropRefusal | null => {
  if (e.teamId === lane.id && e.date === date) return 'same';
  if (isWeekend(date)) return 'weekend';
  if (e.type === 'job' && e.status === 'done') return 'final';
  if (e.type === 'visit' && (e.status === 'done' || date < today)) return e.status === 'done' ? 'final' : 'past';
  if (e.type === 'job' && e.kind !== lane.kind) return 'kind';
  if (!lane.active && lane.id !== e.teamId) return 'inactive';
  return null;
};
/** what to ask before a drop that the server allows: a public holiday, or a day the lane is already full (the moved entry counted) */
export type DropWarning = 'holiday' | 'over';
export const dropWarnings = (data: Pick<CalendarData, 'days' | 'load'>, lane: CalendarLane, date: IsoDate, e: CalendarEntry): DropWarning[] => {
  const w: DropWarning[] = [];
  if (data.days.find((d) => d.date === date)?.holiday) w.push('holiday');
  const current = loadAt(data.load, lane.id, date)?.count ?? 0;
  const counts = e.type === 'visit' || e.status !== 'failed';
  if (counts && current + 1 > lane.capacity) w.push('over');
  return w;
};

/** the chip tone of an entry */
export const entryTone = (e: CalendarEntry): 'ok' | 'bad' | 'info' | 'neutral' =>
  e.status === 'done' ? 'ok' : e.status === 'failed' ? 'bad' : e.status === 'on_the_way' ? 'info' : 'neutral';
/** the i18n key of an entry status */
export const entryStatusKey = (e: CalendarEntry): string => (e.type === 'visit' ? 'cal.visit.' + e.status : 'delivery.status.' + e.status);
