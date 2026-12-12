import { IsoDate, addDays } from '../shared/dates';
import { Order } from '../orders/order';

export type TeamKind = 'delivery' | 'installation';
export interface Team { id: string; name: string; nameEn?: string; kind: TeamKind; members: string[]; active?: boolean; /** http: ETag (If-Match) */ version?: string; }
export type JobKind = TeamKind;
export type JobWindow = 'am' | 'pm';
export type JobStatus = 'planned' | 'on_the_way' | 'done' | 'failed';
export const JOB_STATUSES: JobStatus[] = ['planned', 'on_the_way', 'done', 'failed'];
export interface Job {
  id: string; orderId: string; kind: JobKind; teamId: string; date: IsoDate; window: JobWindow;
  status: JobStatus; address: string; notes?: string;
  /** http: the order's human number + customer (server rows), the completion time and the ETag (If-Match) */
  orderNo?: string; customerName?: string; completedAt?: string; version?: string;
  /** part 24 (http): the first day the job was put on (never changes) and how many times it was moved to another day or turned to failed (absent = 0) */
  firstJobDate?: IsoDate; rescheduleCount?: number; failCount?: number;
}
/** an order waiting for its delivery/installation job (server `ready-to-schedule` row, or built from the orders in mock mode) */
export interface ToScheduleRow { orderId: string; orderNo: string; customerName: string; site: string; dueDate: IsoDate; kind: JobKind; }

/** Stage an order reaches when a job of this kind is completed. */
export const completionStage = (k: JobKind): number => (k === 'delivery' ? 4 : 5);
/** Order stage at which a job of this kind is scheduled. */
export const scheduleStage = (k: JobKind): number => (k === 'delivery' ? 3 : 4);
/** Sunday of the week containing `iso`, shifted by `weeks`. */
export const weekStart = (iso: IsoDate, weeks = 0): IsoDate => {
  const dow = new Date(iso + 'T00:00:00').getDay();
  return addDays(iso, -dow + weeks * 7);
};
export const weekDays = (start: IsoDate): IsoDate[] => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const isWeekend = (iso: IsoDate): boolean => { const d = new Date(iso + 'T00:00:00').getDay(); return d === 5 || d === 6; };
export const jobsFor = (jobs: Job[], teamId: string, date: IsoDate): Job[] =>
  jobs.filter((j) => j.teamId === teamId && j.date === date).sort((a, b) => a.window.localeCompare(b.window));
export const isOpenJob = (j: Job): boolean => j.status === 'planned' || j.status === 'on_the_way';

export interface ToSchedule { order: Order; kind: JobKind; }
/** Active orders ready for delivery (stage 3) or installation (stage 4) that have no live job of that kind yet. */
export const readyToSchedule = (orders: Order[], jobs: Job[]): ToSchedule[] =>
  orders
    .filter((o) => (o.status === 'pending' || o.status === 'in_progress') && (o.stage === 3 || o.stage === 4))
    .map((order) => ({ order, kind: (order.stage === 3 ? 'delivery' : 'installation') as JobKind }))
    .filter(({ order, kind }) => !jobs.some((j) => j.orderId === order.id && j.kind === kind && j.status !== 'failed'))
    .sort((a, b) => a.order.dueDate.localeCompare(b.order.dueDate));

export interface DeliveryKpis { today: number; week: number; failed: number; open: number; }
export const deliveryKpis = (jobs: Job[], now: IsoDate, week: IsoDate[]): DeliveryKpis => ({
  today: jobs.filter((j) => j.date === now).length,
  week: jobs.filter((j) => week.includes(j.date)).length,
  failed: jobs.filter((j) => j.status === 'failed').length,
  open: jobs.filter(isOpenJob).length,
});
/** Stage to apply after a job status change; null when the order must not move. */
export const stageForStatus = (job: Pick<Job, 'kind'>, status: JobStatus, currentStage: number): number | null =>
  status === 'done' && currentStage < completionStage(job.kind) ? completionStage(job.kind) : null;
