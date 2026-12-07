import { IsoDate, addWorkDays, diffDays } from '../shared/dates';
import { Order, doorCount, isActive } from '../orders/order';

export type StationKind = 'cutting' | 'assembly' | 'finishing' | 'packing';
export const STATION_KINDS: StationKind[] = ['cutting', 'assembly', 'finishing', 'packing'];
export interface Station {
  id: string; name: string; nameEn?: string; kind: StationKind; doorsPerDay: number; active: boolean;
  /** http: display order and the ETag used as If-Match (absent on mock data) */
  sortOrder?: number; version?: string;
}
/** workingDays use JS getDay(): 0 = Sunday … 4 = Thursday (Kuwait weekend is Fri–Sat). */
export interface ProductionSettings { workingDays: number[]; hoursPerDay: number; }
export const DEFAULT_SETTINGS: ProductionSettings = { workingDays: [0, 1, 2, 3, 4], hoursPerDay: 8 };

export interface DayLoad { date: IsoDate; planned: number; capacity: number; over: boolean; pct: number; }
export interface StationLoad { station: Station; days: DayLoad[]; }
export interface QueueRow { orderId: string; /** http: the human number and the customer (server rows) */ orderNo?: string; customerName?: string; doors: number; dueDate: IsoDate; startDate: IsoDate; etaDate: IsoDate; lateByDays: number; progress: number; stage: number; }

export const isWorkDay = (iso: IsoDate, s: ProductionSettings = DEFAULT_SETTINGS): boolean =>
  s.workingDays.includes(new Date(iso + 'T00:00:00').getDay());
/** the first working day on/after `from` */
export const firstWorkDay = (from: IsoDate, s: ProductionSettings = DEFAULT_SETTINGS): IsoDate => {
  let d = from;
  for (let i = 0; i < 7 && !isWorkDay(d, s); i++) d = addWorkDays(d, 1);
  return d;
};
/** the next `n` working days starting from `from` (inclusive when it is a working day) */
export const workDays = (from: IsoDate, n: number, s: ProductionSettings = DEFAULT_SETTINGS): IsoDate[] => {
  const out: IsoDate[] = [];
  let d = firstWorkDay(from, s);
  while (out.length < n) { out.push(d); d = addWorkDays(d, 1); }
  return out;
};
/** Doors/day the whole line can finish: every door passes every active station, so the slowest one decides. */
export const dailyCapacity = (stations: Station[]): number => {
  const act = stations.filter((s) => s.active);
  return act.length ? Math.min(...act.map((s) => s.doorsPerDay)) : 0;
};
/** orders that still occupy the factory floor (measure / production stage) */
export const isInProduction = (o: Order): boolean => isActive(o) && (o.stage === 0 || o.stage === 1);
export const orderProgress = (o: Order): number => Math.round((Math.min(o.stage, 5) / 5) * 100);

/** Spreads an order's doors evenly over the working days from `now` to its due date (all on day 1 if overdue). */
export const orderDailyDoors = (o: Order, now: IsoDate, s: ProductionSettings = DEFAULT_SETTINGS): Record<IsoDate, number> => {
  const doors = doorCount(o);
  const start = firstWorkDay(now, s);
  const span: IsoDate[] = [start];
  if (o.dueDate > start) {
    const n = Math.min(120, diffDays(o.dueDate, start));
    for (let i = 0, d = start; i < n; i++) { d = addWorkDays(d, 1); if (d > o.dueDate) break; span.push(d); }
  }
  const per = doors / span.length;
  return Object.fromEntries(span.map((d) => [d, per]));
};

/** Planned doors per station per day vs. capacity, for the given `days`. */
export const stationLoad = (orders: Order[], stations: Station[], days: IsoDate[], now: IsoDate, s: ProductionSettings = DEFAULT_SETTINGS): StationLoad[] => {
  const planned: Record<IsoDate, number> = {};
  for (const o of orders.filter(isInProduction)) {
    for (const [d, v] of Object.entries(orderDailyDoors(o, now, s))) planned[d] = (planned[d] ?? 0) + v;
  }
  return stations.map((station) => ({
    station,
    days: days.map((date) => {
      const p = station.active ? Math.round((planned[date] ?? 0) * 10) / 10 : 0;
      const capacity = station.active ? station.doorsPerDay : 0;
      return { date, planned: p, capacity, over: p > capacity, pct: capacity ? Math.min(100, Math.round((p / capacity) * 100)) : p > 0 ? 100 : 0 };
    }),
  }));
};

/** Sequential queue by due date through the bottleneck capacity → estimated finish per order. */
export const queueEta = (orders: Order[], stations: Station[], now: IsoDate, s: ProductionSettings = DEFAULT_SETTINGS): QueueRow[] => {
  const cap = dailyCapacity(stations);
  const first = firstWorkDay(now, s);
  let cumulative = 0;
  return orders.filter(isInProduction)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id.localeCompare(b.id))
    .map((o) => {
      const doors = doorCount(o);
      const startDay = cap ? Math.floor(cumulative / cap) : 0;
      cumulative += doors;
      const endDay = cap ? Math.max(0, Math.ceil(cumulative / cap) - 1) : 0;
      const startDate = startDay === 0 ? first : addWorkDays(first, startDay);
      const etaDate = endDay === 0 ? first : addWorkDays(first, endDay);
      return { orderId: o.id, doors, dueDate: o.dueDate, startDate, etaDate, lateByDays: Math.max(0, diffDays(etaDate, o.dueDate)), progress: orderProgress(o), stage: o.stage };
    });
};
