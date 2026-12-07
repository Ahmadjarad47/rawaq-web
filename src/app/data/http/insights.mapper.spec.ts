import { describe, expect, it } from 'vitest';
import { DEFAULT_MINUTES, DEFAULT_STATIONS, DEFAULT_SUPPLIER_LEAD, defaultSnapshot, estimateDelivery } from '../../domain/planning/eta-engine';
import { DEFAULT_PLANNING } from '../../domain/planning/planning-settings';
import {
  DashboardDto, agingFromDto, dashboardFromDto, deliveryFromDto, etaSnapshotFromDto, monthsFromDto, profitFromDto, qualityInsightsFromDto,
} from './insights.mapper';

const dashboard = (over: Partial<DashboardDto> = {}): DashboardDto => ({
  statusCounts: { all: 12, pending: 3, inProgress: 4, completed: 2, cancelled: 1, overdue: 2 },
  stageCounts: [3, 2, 1],
  revenue: { sales: '1520.500', collected: 900, outstanding: '620.5', collectedPct: 59 },
  revenueMonth: { sales: 300, collected: '120.25' },
  salesByType: [{ type: 'PVC', value: '900', pct: 60 }, { type: 'WPVC', value: 600.5, pct: 40 }],
  profit: { revenue: 1000, cost: 700, profit: 300, marginPct: 30, ordersCosted: 5, ordersMissingCost: 1 },
  overdue: { count: 2, top: [{ orderId: 'o1', orderNo: 'ORD-2026-00001', customerName: 'منى', dueDate: '2026-12-01', lateDays: 6, due: '50.000', stage: 1 }] },
  dueSoon: { count: 1, top: [{ orderId: 'o2', orderNo: 'ORD-2026-00002', customerName: 'فهد', dueDate: '2026-12-09', lateDays: 0, due: 10, stage: 2 }] },
  lowStock: { count: 3, out: 1, top: [{ id: 's1', name: 'مفصلات', qty: 0, minQty: '40', unit: 'قطعة', level: 'out' }, { id: 's2', name: 'زجاج', qty: 3, minQty: 5, unit: 'م', level: 'low' }] },
  nextDue: { orderId: 'o2', orderNo: 'ORD-2026-00002' },
  ...over,
});

describe('insights mappers', () => {
  it('the dashboard: snake status keys, numeric strings -> numbers, stages padded to 6, low stock renamed (minQty -> min)', () => {
    const d = dashboardFromDto(dashboard());
    expect(d.counts).toEqual({ all: 12, pending: 3, in_progress: 4, completed: 2, cancelled: 1, overdue: 2 });
    expect(d.stages).toEqual([3, 2, 1, 0, 0, 0]);
    expect(d.revenue).toEqual({ sales: 1520.5, collected: 900, outstanding: 620.5, collectedPct: 59 });
    expect(d.month).toEqual({ sales: 300, collected: 120.25 });
    expect(d.byType).toEqual([{ type: 'PVC', value: 900, pct: 60 }, { type: 'WPVC', value: 600.5, pct: 40 }]);
    expect(d.overdue.top[0]).toEqual({ id: 'o1', no: 'ORD-2026-00001', customerName: 'منى', dueDate: '2026-12-01', lateDays: 6, due: 50, stage: 1 });
    expect(d.dueSoon.count).toBe(1);
    expect(d.lowStock).toEqual({
      count: 3, out: 1,
      top: [
        { id: 's1', name: 'مفصلات', qty: 0, min: 40, unit: 'قطعة', level: 'out' },
        { id: 's2', name: 'زجاج', qty: 3, min: 5, unit: 'م', level: 'low' },
      ],
    });
    expect(d.nextDue).toEqual({ orderId: 'o2', orderNo: 'ORD-2026-00002' });
    expect(d.profit).toEqual({ revenue: 1000, cost: 700, profit: 300, marginPct: 30, ordersCosted: 5, ordersMissingCost: 1 });
  });
  it('no next order -> null', () => { expect(dashboardFromDto(dashboard({ nextDue: null })).nextDue).toBeNull(); });

  it('monthly points keep their order and become numbers', () => {
    expect(monthsFromDto([{ month: '2026-11', sales: '10', collected: 4 }, { month: '2026-12', sales: 0, collected: '0' }])).toEqual([
      { month: '2026-11', sales: 10, collected: 4 }, { month: '2026-12', sales: 0, collected: 0 },
    ]);
  });

  it('profit: the stats, the door-type rows and the customer rows (key = customer id + name)', () => {
    const p = profitFromDto({
      period: 'all', from: null,
      stats: { revenue: 100, cost: 60, profit: 40, marginPct: '40.0', ordersCosted: 2, ordersMissingCost: 0 },
      byType: [{ key: 'PVC', qty: '3', revenue: 100, cost: 60, profit: 40, marginPct: 40 }],
      byCustomer: [{ key: 'c1', customerName: 'منى', qty: 3, revenue: 100, cost: 60, profit: 40, marginPct: 40 }],
    });
    expect(p.stats.marginPct).toBe(40);
    expect(p.byType[0]).toEqual({ key: 'PVC', qty: 3, revenue: 100, cost: 60, profit: 40, marginPct: 40 });
    expect(p.byCustomer[0]).toMatchObject({ key: 'c1', customerName: 'منى', profit: 40 });
  });

  it('receivables aging rows and totals', () => {
    const a = agingFromDto({ rows: [{ customerId: 'c1', customerName: 'منى', b30: '10', b60: 5, b90: 0, total: '15' }], totals: { b30: 10, b60: 5, b90: 0, total: 15 } });
    expect(a.rows[0]).toEqual({ customerId: 'c1', customerName: 'منى', b30: 10, b60: 5, b90: 0, total: 15 });
    expect(a.totals).toEqual({ b30: 10, b60: 5, b90: 0, total: 15 });
  });

  it('quality KPIs + Pareto (a null category becomes empty)', () => {
    const q = qualityInsightsFromDto({
      kpis: { total: 9, firstPassYield: 56, rejects: 1, reworks: 3, passes: 5 },
      pareto: [
        { itemCode: 'surf-clean', ar: 'السطح', en: 'Surface', category: 'surface', count: 2, pct: 100 },
        { itemCode: 'old', ar: 'قديم', en: 'Old', category: null, count: 1, pct: 50 },
      ],
    });
    expect(q.kpis.firstPassYield).toBe(56);
    expect(q.pareto.map((p) => [p.itemCode, p.category, p.pct])).toEqual([['surf-clean', 'surface', 100], ['old', '', 50]]);
  });

  it('delivery KPIs', () => {
    expect(deliveryFromDto({ today: 2, week: 5, failed: 1, open: 4, weekStart: '2026-12-06' })).toEqual({ today: 2, week: 5, failed: 1, open: 4, weekStart: '2026-12-06' });
  });
});

describe('etaSnapshotFromDto: the server numbers merged with the client constants', () => {
  const dto = {
    today: '2026-12-07', stock: { film_walnut: '0', film_oak: 260 }, minStock: { film_walnut: 150 }, openOrdersLoad: 15,
    stations: { cutting: 14, assembly: '20', finishing: 12, packing: 20 }, minutesPerDoor: { cutting: 18, assembly: 45, finishing: 30, packing: 12 },
  };
  it('stock, min stock, queue load, capacity and minutes come from the server; BOM usage and lead times stay the client constants', () => {
    const s = etaSnapshotFromDto(dto, '2026-01-01');
    expect(s.today).toBe('2026-12-07');
    expect(s.stock).toEqual({ film_walnut: 0, film_oak: 260 });
    expect(s.minStock).toEqual({ film_walnut: 150 });
    expect(s.openOrdersLoad).toBe(15);
    expect(s.stations).toEqual({ cutting: 14, assembly: 20, finishing: 12, packing: 20 });
    expect(s.minutesPerDoor.assembly).toBe(45);
    expect(s.supplierLeadDays).toBe(DEFAULT_SUPPLIER_LEAD);
    expect(s.defaultLeadDays).toBe(5);
    expect(Object.keys(s.bomPerDoor).length).toBeGreaterThan(0);
  });
  it('missing sections fall back to the engine defaults (and the given day)', () => {
    const s = etaSnapshotFromDto({ today: '', stock: {}, minStock: {}, openOrdersLoad: 0, stations: undefined as never, minutesPerDoor: undefined as never }, '2026-12-06');
    expect(s.today).toBe('2026-12-06');
    expect(s.stations).toEqual(DEFAULT_STATIONS);
    expect(s.minutesPerDoor).toEqual(DEFAULT_MINUTES);
  });
  it('the engine runs on the merged snapshot: a material at 0 stock delays the estimate', () => {
    const snap = etaSnapshotFromDto(dto, '2026-12-07');
    const out = estimateDelivery({ type: 'WPC', family: 'plain', color: 'walnut', qty: 2 } as never, snap);
    expect(out.available).toBe(false);
    expect(out.shortages[0].material).toBe('film_walnut');
  });
});

describe('etaSnapshotFromDto: real factory data', () => {
  const base = {
    today: '2026-12-07', stock: {}, minStock: {}, openOrdersLoad: 0,
    stations: { cutting: 14, assembly: 10, finishing: 12, packing: 20 }, minutesPerDoor: { cutting: 18, assembly: 40, finishing: 30, packing: 12 },
  };
  const full = {
    ...base,
    workingDays: [6, 0, 1, 2, 3], hoursPerDay: '7.5',
    planning: { efficiencyPct: '85.5', setupMinutesPerOrder: 20, waitHours: '2', reworkPct: 4, deliveryDays: 2, bigOrderDoors: 40, bigOrderDeliveryDays: 3, minLeadDays: 6, defaultSupplierLeadDays: 8 },
    leadDays: { film_walnut: 9, '3f2a7c1e-0000-4000-8000-000000000001': '11' },
    boms: {
      p1: {
        refWidth: '90', refHeight: 210, minutes: { cutting: 10, assembly: '20', finishing: 5, packing: 3 },
        lines: [{ key: 'board_wpc', qty: '0.55', color: null, scalesWithArea: true }, { key: 'film_oak', qty: 5, color: 'oak', scalesWithArea: false }],
      },
    },
  };

  it('reads working days, hours per day, planning, lead days and product BOMs (numbers or numeric strings)', () => {
    const s = etaSnapshotFromDto(full, '2026-01-01');
    expect(s.workingDays).toEqual([6, 0, 1, 2, 3]);
    expect(s.workMinutesPerDay).toBe(450);
    expect(s.planning).toEqual({ efficiencyPct: 85.5, setupMinutesPerOrder: 20, waitHours: 2, reworkPct: 4, deliveryDays: 2, bigOrderDoors: 40, bigOrderDeliveryDays: 3, minLeadDays: 6, defaultSupplierLeadDays: 8 });
    expect(s.defaultLeadDays).toBe(8);
    expect(s.supplierLeadDays).toEqual({ film_walnut: 9, '3f2a7c1e-0000-4000-8000-000000000001': 11 });
    expect(s.productBoms?.['p1']).toEqual({
      refWidth: 90, refHeight: 210, minutes: { cutting: 10, assembly: 20, finishing: 5, packing: 3 },
      lines: [{ key: 'board_wpc', qty: 0.55, color: null, scalesWithArea: true }, { key: 'film_oak', qty: 5, color: 'oak', scalesWithArea: false }],
    });
  });

  it('an older API (none of the new fields) keeps today\'s defaults', () => {
    const s = etaSnapshotFromDto(base, '2026-12-06');
    expect(s.workingDays).toBeUndefined();
    expect(s.workMinutesPerDay).toBeUndefined();
    expect(s.planning).toBeUndefined();
    expect(s.productBoms).toBeUndefined();
    expect(s.supplierLeadDays).toBe(DEFAULT_SUPPLIER_LEAD);
    expect(s.defaultLeadDays).toBe(5);
    const r = { type: 'WPVC', family: 'plain', color: 'oak', qty: 31 } as never;
    expect(estimateDelivery(r, s)).toEqual(estimateDelivery(r, defaultSnapshot('2026-12-07')));
  });

  it('a partial planning object fills the missing fields with the defaults', () => {
    const s = etaSnapshotFromDto({ ...base, planning: { efficiencyPct: 90, reworkPct: null } }, '2026-12-06');
    expect(s.planning).toEqual({ ...DEFAULT_PLANNING, efficiencyPct: 90 });
  });

  it('the engine runs on the mapped snapshot: planning, BOM colours and working days all apply', () => {
    const snap = etaSnapshotFromDto({ ...full, stock: { film_oak: 1000, board_wpc: 1000 } }, '2026-12-07');
    const out = estimateDelivery({ type: 'WPVC', family: 'plain', color: 'oak', qty: 1, modelId: 'p1' } as never, snap);
    expect(out.available).toBe(true);
    expect(out.leadWorkDays).toBeGreaterThanOrEqual(6); // minLeadDays
    const walnut = estimateDelivery({ type: 'WPVC', family: 'plain', color: 'walnut', qty: 1, modelId: 'p1' } as never, { ...snap, stock: { film_walnut: 0 } });
    expect(walnut.available).toBe(true); // the BOM has no walnut line, so walnut stock is not a constraint
  });
});
