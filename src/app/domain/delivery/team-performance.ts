/**
 * Team performance and commission (docs/modules/24-team-performance.md): per team (not per technician) the jobs done, on time, failed and rescheduled,
 * jobs per working day, the after-sales tickets on its installs, the customers' rating and the commission. Pure shapes and rules; the server computes the report.
 */
import { IsoDate, addDays } from '../shared/dates';

export type TeamKindFilter = '' | 'delivery' | 'installation';
export const TEAM_KIND_FILTERS: TeamKindFilter[] = ['', 'delivery', 'installation'];
export type PeriodPreset = 'thisMonth' | 'lastMonth' | 'last90' | 'custom';
export const PERIOD_PRESETS: PeriodPreset[] = ['thisMonth', 'lastMonth', 'last90', 'custom'];
/** R1: the longest period of the report */
export const MAX_RANGE_DAYS = 366;

export interface TeamTickets { total: number; inWarranty: number }
export interface TeamRating { avg: number; count: number }

export interface TeamPerformanceRow {
  teamId: string; name: string; nameEn: string | null; kind: 'delivery' | 'installation'; active: boolean; members: string[];
  jobsDone: number; onTime: number; onTimePct: number | null; planned: number; rescheduled: number; failed: number; failEvents: number;
  perWorkDay: number | null;
  /** installation teams only (part 19) */
  tickets: TeamTickets | null;
  /** null = no reviews (the screen shows a dash) */
  rating: TeamRating | null;
  /** null unless the caller holds accounting.view */
  commission: number | null;
}
export interface TeamPerformanceTotal {
  jobsDone: number; onTime: number; onTimePct: number | null; planned: number; rescheduled: number; failed: number; failEvents: number;
  perWorkDay: number | null; tickets: TeamTickets | null; rating: TeamRating | null; commission: number | null;
}
export interface TeamPerformanceReport {
  from: IsoDate; to: IsoDate; workDays: number; commissionVisible: boolean;
  teams: TeamPerformanceRow[];
  totals: { all: TeamPerformanceTotal; delivery: TeamPerformanceTotal; installation: TeamPerformanceTotal };
}
export interface TeamJobItem {
  jobId: string; orderId: string; orderNo: string; customerName: string; teamId: string; teamName: string; kind: 'delivery' | 'installation';
  firstJobDate: IsoDate; jobDate: IsoDate; completedAt: string | null; status: 'planned' | 'on-the-way' | 'done' | 'failed';
  /** done jobs only */
  onTime: boolean | null; rescheduleCount: number; failCount: number;
}

/** the commission per done job, by team kind (KWD, three decimals; 0 = off) */
export interface CommissionSettings { deliveryPerJob: number; installationPerJob: number }
export const DEFAULT_COMMISSION: CommissionSettings = { deliveryPerJob: 0, installationPerJob: 0 };
export const MAX_COMMISSION = 999.999;
export type CommissionRule = 'delivery' | 'installation';

/** R13: each rate 0..999.999 with at most three decimals */
export const commissionErrors = (c: CommissionSettings): CommissionRule[] => {
  const bad = (v: number): boolean => !Number.isFinite(v) || v < 0 || v > MAX_COMMISSION || Math.abs(Math.round(v * 1000) - v * 1000) > 1e-6;
  const out: CommissionRule[] = [];
  if (bad(c.deliveryPerJob)) out.push('delivery');
  if (bad(c.installationPerJob)) out.push('installation');
  return out;
};

/** R1: ordered and at most 366 days (both ends counted) */
export const isRangeValid = (from: IsoDate, to: IsoDate): boolean => {
  if (!from || !to || from > to) return false;
  const days = Math.round((new Date(to + 'T00:00:00').getTime() - new Date(from + 'T00:00:00').getTime()) / 86_400_000) + 1;
  return days <= MAX_RANGE_DAYS;
};

const firstOfMonth = (iso: IsoDate): IsoDate => iso.slice(0, 8) + '01';
/** the period a preset stands for, as of `now` (a custom period is chosen by the user) */
export const periodFor = (preset: Exclude<PeriodPreset, 'custom'>, now: IsoDate): { from: IsoDate; to: IsoDate } => {
  if (preset === 'thisMonth') return { from: firstOfMonth(now), to: now };
  if (preset === 'last90') return { from: addDays(now, -89), to: now };
  const lastOfPrev = addDays(firstOfMonth(now), -1);
  return { from: firstOfMonth(lastOfPrev), to: lastOfPrev };
};

export type OnTimeTone = 'ok' | 'warn' | 'bad' | 'neutral';
/** the colour of an on-time percentage: green from 90, orange from 75, red below; neutral when nothing was done */
export const onTimeTone = (pct: number | null): OnTimeTone => (pct === null ? 'neutral' : pct >= 90 ? 'ok' : pct >= 75 ? 'warn' : 'bad');

/** the stars of a rating, to the nearest half: the number of full stars and whether a half star follows */
export const ratingStars = (avg: number): { full: number; half: boolean } => {
  const r = Math.round(Math.max(0, Math.min(5, avg)) * 2) / 2;
  return { full: Math.floor(r), half: r % 1 !== 0 };
};
