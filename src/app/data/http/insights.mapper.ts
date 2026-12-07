import { AgingRow, ProfitRow, ProfitStats } from '../../domain/accounting/accounting';
import { EtaSnapshot, ProductBom, Station, defaultSnapshot } from '../../domain/planning/eta-engine';
import { PlanningSettings } from '../../domain/planning/planning-settings';
import { PlanningDto, planningFromDto } from './masterdata.mapper';
import { QualityKpis } from '../../domain/quality/quality';
import { StockLevel } from '../../domain/stock/stock';
import { IsoDate } from '../../domain/shared/dates';

/* ------------------------------------------------------------------ wire shapes (docs/modules/09-insights.md §5) */
export interface StatusCountsDto { all: number; pending: number; inProgress: number; completed: number; cancelled: number; overdue: number }
export interface OrderBriefDto { orderId: string; orderNo: string; customerName: string; dueDate: string; lateDays: number; due: number | string; stage: number }
export interface DashboardDto {
  statusCounts: StatusCountsDto;
  stageCounts: number[];
  revenue: { sales: number | string; collected: number | string; outstanding: number | string; collectedPct: number };
  revenueMonth: { sales: number | string; collected: number | string };
  salesByType: { type: string; value: number | string; pct: number }[];
  profit: ProfitStatsDto;
  overdue: { count: number; top: OrderBriefDto[] };
  dueSoon: { count: number; top: OrderBriefDto[] };
  lowStock: { count: number; out: number; top: { id: string; name: string; qty: number | string; minQty: number | string; unit: string; level: string }[] };
  nextDue: { orderId: string; orderNo: string } | null;
}
export interface ProfitStatsDto { revenue: number | string; cost: number | string; profit: number | string; marginPct: number | string; ordersCosted: number; ordersMissingCost: number }
export interface ProfitRowDto { key: string; qty: number | string; revenue: number | string; cost: number | string; profit: number | string; marginPct: number | string; customerName?: string }
export interface ProfitDto { period: string; from: string | null; stats: ProfitStatsDto; byType: ProfitRowDto[]; byCustomer: ProfitRowDto[] }
export interface MonthDto { month: string; sales: number | string; collected: number | string }
export interface AgingDto {
  rows: { customerId: string; customerName: string; b30: number | string; b60: number | string; b90: number | string; total: number | string }[];
  totals: { b30: number | string; b60: number | string; b90: number | string; total: number | string };
}
export interface QualityInsightsDto {
  kpis: { total: number; firstPassYield: number; rejects: number; reworks: number; passes: number };
  pareto: { itemCode: string; ar: string; en: string; category: string | null; count: number; pct: number }[];
}
export interface DeliveryInsightsDto { today: number; week: number; failed: number; open: number; weekStart: string }
export interface StationValuesDto { cutting: number | string; assembly: number | string; finishing: number | string; packing: number | string }
export interface EtaSnapshotDto {
  today: string;
  stock: Record<string, number | string>;
  minStock: Record<string, number | string>;
  openOrdersLoad: number;
  stations: StationValuesDto;
  minutesPerDoor: StationValuesDto;
  /** added with the real-factory-data planning (older APIs omit all of these) */
  workingDays?: number[];
  hoursPerDay?: number | string;
  planning?: PlanningDto;
  leadDays?: Record<string, number | string>;
  boms?: Record<string, EtaBomDto>;
}
export interface EtaBomDto {
  refWidth: number | string; refHeight: number | string;
  minutes: StationValuesDto;
  lines: { key: string; qty: number | string; color: string | null; scalesWithArea: boolean }[];
}

/* ------------------------------------------------------------------ domain-side shapes */
/** an order row of the dashboard's "due soon" / "overdue" tables (server rows, or built from the orders in mock mode) */
export interface DueRow { id: string; no: string; customerName: string; dueDate: IsoDate; lateDays: number; due: number; stage: number }
export interface StockAlertRow { id: string; name: string; qty: number; min: number; unit: string; level: StockLevel }
export interface DashboardCounts { all: number; pending: number; in_progress: number; completed: number; cancelled: number; overdue: number }
export interface DashboardInsights {
  counts: DashboardCounts;
  stages: number[];
  revenue: { sales: number; collected: number; outstanding: number; collectedPct: number };
  month: { sales: number; collected: number };
  byType: { type: string; value: number; pct: number }[];
  profit: ProfitStats;
  overdue: { count: number; top: DueRow[] };
  dueSoon: { count: number; top: DueRow[] };
  lowStock: { count: number; out: number; top: StockAlertRow[] };
  nextDue: { orderId: string; orderNo: string } | null;
}
export interface MonthPoint { month: string; sales: number; collected: number }
export interface ProfitReport { period: string; stats: ProfitStats; byType: ProfitRow[]; byCustomer: (ProfitRow & { customerName: string })[] }
export interface AgingReport { rows: (AgingRow & { customerName: string })[]; totals: Omit<AgingRow, 'customerId'> }
export interface ParetoRow { itemCode: string; ar: string; en: string; category: string; count: number; pct: number }
export interface QualityReport { kpis: QualityKpis; pareto: ParetoRow[] }
export interface DeliveryKpis { today: number; week: number; failed: number; open: number; weekStart: IsoDate }

const n = (v: number | string | null | undefined): number => Number(v ?? 0) || 0;
const level = (v: string): StockLevel => (v === 'out' ? 'out' : v === 'low' ? 'low' : 'ok');

/* ------------------------------------------------------------------ mappers */
export const profitStatsFromDto = (d: ProfitStatsDto): ProfitStats => ({
  revenue: n(d.revenue), cost: n(d.cost), profit: n(d.profit), marginPct: n(d.marginPct), ordersCosted: n(d.ordersCosted), ordersMissingCost: n(d.ordersMissingCost),
});
const briefFromDto = (d: OrderBriefDto): DueRow => ({ id: d.orderId, no: d.orderNo, customerName: d.customerName, dueDate: d.dueDate, lateDays: n(d.lateDays), due: n(d.due), stage: n(d.stage) });

export function dashboardFromDto(d: DashboardDto): DashboardInsights {
  const stages = Array.from({ length: 6 }, (_, i) => n(d.stageCounts?.[i]));
  return {
    counts: { all: n(d.statusCounts.all), pending: n(d.statusCounts.pending), in_progress: n(d.statusCounts.inProgress), completed: n(d.statusCounts.completed), cancelled: n(d.statusCounts.cancelled), overdue: n(d.statusCounts.overdue) },
    stages,
    revenue: { sales: n(d.revenue.sales), collected: n(d.revenue.collected), outstanding: n(d.revenue.outstanding), collectedPct: n(d.revenue.collectedPct) },
    month: { sales: n(d.revenueMonth.sales), collected: n(d.revenueMonth.collected) },
    byType: d.salesByType.map((t) => ({ type: t.type, value: n(t.value), pct: n(t.pct) })),
    profit: profitStatsFromDto(d.profit),
    overdue: { count: n(d.overdue.count), top: d.overdue.top.map(briefFromDto) },
    dueSoon: { count: n(d.dueSoon.count), top: d.dueSoon.top.map(briefFromDto) },
    lowStock: { count: n(d.lowStock.count), out: n(d.lowStock.out), top: d.lowStock.top.map((k) => ({ id: k.id, name: k.name, qty: n(k.qty), min: n(k.minQty), unit: k.unit, level: level(k.level) })) },
    nextDue: d.nextDue ? { orderId: d.nextDue.orderId, orderNo: d.nextDue.orderNo } : null,
  };
}

export const monthsFromDto = (l: MonthDto[]): MonthPoint[] => l.map((m) => ({ month: m.month, sales: n(m.sales), collected: n(m.collected) }));

const profitRow = (d: ProfitRowDto): ProfitRow => ({ key: d.key, qty: n(d.qty), revenue: n(d.revenue), cost: n(d.cost), profit: n(d.profit), marginPct: n(d.marginPct) });
export const profitFromDto = (d: ProfitDto): ProfitReport => ({
  period: d.period,
  stats: profitStatsFromDto(d.stats),
  byType: d.byType.map(profitRow),
  byCustomer: d.byCustomer.map((r) => ({ ...profitRow(r), customerName: r.customerName ?? r.key })),
});

export const agingFromDto = (d: AgingDto): AgingReport => ({
  rows: d.rows.map((r) => ({ customerId: r.customerId, customerName: r.customerName, b30: n(r.b30), b60: n(r.b60), b90: n(r.b90), total: n(r.total) })),
  totals: { b30: n(d.totals.b30), b60: n(d.totals.b60), b90: n(d.totals.b90), total: n(d.totals.total) },
});

export const qualityInsightsFromDto = (d: QualityInsightsDto): QualityReport => ({
  kpis: { total: n(d.kpis.total), firstPassYield: n(d.kpis.firstPassYield), rejects: n(d.kpis.rejects), reworks: n(d.kpis.reworks), passes: n(d.kpis.passes) },
  pareto: d.pareto.map((p) => ({ itemCode: p.itemCode, ar: p.ar, en: p.en, category: p.category ?? '', count: n(p.count), pct: n(p.pct) })),
});

export const deliveryFromDto = (d: DeliveryInsightsDto): DeliveryKpis => ({ today: n(d.today), week: n(d.week), failed: n(d.failed), open: n(d.open), weekStart: d.weekStart });

const record = (r: Record<string, number | string> | null | undefined): Record<string, number> => Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [k, n(v)]));
const stationValues = (v: StationValuesDto | null | undefined, fallback: Record<Station, number>): Record<Station, number> => ({
  cutting: v ? n(v.cutting) : fallback.cutting, assembly: v ? n(v.assembly) : fallback.assembly, finishing: v ? n(v.finishing) : fallback.finishing, packing: v ? n(v.packing) : fallback.packing,
});

const bomFromDto = (b: EtaBomDto): ProductBom => ({
  refWidth: n(b.refWidth), refHeight: n(b.refHeight),
  minutes: stationValues(b.minutes, { cutting: 0, assembly: 0, finishing: 0, packing: 0 }),
  lines: (b.lines ?? []).map((l) => ({ key: l.key, qty: n(l.qty), color: l.color ?? null, scalesWithArea: !!l.scalesWithArea })),
});

/**
 * The public ETA snapshot merged with the client constants: the server owns stock / min stock / queue load / station capacity / minutes per door, the browser keeps
 * the BOM usage and supplier lead times (`defaultSnapshot` supplies them). A missing field falls back to the engine default.
 */
export function etaSnapshotFromDto(d: EtaSnapshotDto, fallbackDay: IsoDate): EtaSnapshot {
  const base = defaultSnapshot(d.today || fallbackDay);
  const planning: PlanningSettings | undefined = d.planning ? planningFromDto(d.planning) : undefined;
  const workingDays = Array.isArray(d.workingDays) && d.workingDays.length ? d.workingDays.map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : undefined;
  const hours = n(d.hoursPerDay);
  const boms = d.boms ? Object.fromEntries(Object.entries(d.boms).map(([id, b]) => [id, bomFromDto(b)])) : undefined;
  return defaultSnapshot(d.today || fallbackDay, {
    ...(d.leadDays ? { supplierLeadDays: record(d.leadDays) } : {}),
    ...(planning ? { planning, defaultLeadDays: planning.defaultSupplierLeadDays } : {}),
    ...(workingDays?.length ? { workingDays } : {}),
    ...(hours > 0 ? { workMinutesPerDay: hours * 60 } : {}),
    ...(boms ? { productBoms: boms } : {}),
    stock: record(d.stock),
    minStock: record(d.minStock),
    openOrdersLoad: n(d.openOrdersLoad),
    stations: stationValues(d.stations, base.stations),
    minutesPerDoor: stationValues(d.minutesPerDoor, base.minutesPerDoor),
  });
}
