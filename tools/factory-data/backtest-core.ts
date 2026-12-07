/**
 * Pure back-test computation (no I/O): replays each historical order through the real ETA engine and compares the estimate with what happened.
 */
import { Product } from '../../src/app/domain/catalog/product';
import { EtaRequest, EtaSnapshot, estimateDelivery } from '../../src/app/domain/planning/eta-engine';
import { DEFAULT_PLANNING, PlanningSettings } from '../../src/app/domain/planning/planning-settings';
import { IsoDate, addDays } from '../../src/app/domain/shared/dates';
import { HistoryRow, norm } from './common';

export interface RowResult {
  row: number; date: IsoDate; model: string; qty: number; predicted: number; actual: number; /** predicted - actual (positive = engine too slow) */ error: number;
  delayReason: string | null; guessedModel: boolean;
}
export interface SweepPoint { efficiencyPct: number; mae: number; bias: number }
export interface BacktestResult {
  rows: RowResult[];
  skipped: { row: number; message: string }[];
  count: number;
  mae: number;
  bias: number;
  within1Pct: number;
  worst: RowResult[];
  sweep: SweepPoint[];
  currentEfficiencyPct: number;
  bestEfficiencyPct: number | null;
}

/** working days in (from, to] on the factory calendar (`workingDays` in JS getDay numbering, absent = Sunday–Thursday) */
export const workDaysBetween = (from: IsoDate, to: IsoDate, workingDays?: readonly number[]): number => {
  const custom = workingDays && workingDays.length ? new Set(workingDays) : null;
  let n = 0;
  for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) {
    const w = new Date(d + 'T00:00:00').getDay();
    if (custom ? custom.has(w) : w !== 5 && w !== 6) n++;
  }
  return n;
};

const findProduct = (products: Product[], name: string): Product | undefined => {
  const k = norm(name);
  return products.find((p) => norm(p.name) === k) ?? products.find((p) => norm(p.nameEn) === k);
};

export interface BacktestOptions {
  /** unknown models fall back to PVC / plain instead of being skipped (offline runs have no catalogue) */
  fallbackUnknownModel?: boolean;
}

/** the ETA of one historical order in working days (materials wait added on top) */
export const predictLead = (r: HistoryRow, req: EtaRequest, snap: EtaSnapshot, planning: PlanningSettings): number => {
  const s: EtaSnapshot = { ...snap, today: r.date, openOrdersLoad: r.queue ?? 0, stock: {}, minStock: {}, planning };
  return estimateDelivery(req, s).leadWorkDays + (r.materialWaitDays ?? 0);
};

const stats = (xs: number[]): { mae: number; bias: number; within1: number } => {
  if (!xs.length) return { mae: 0, bias: 0, within1: 0 };
  return {
    mae: xs.reduce((s, x) => s + Math.abs(x), 0) / xs.length,
    bias: xs.reduce((s, x) => s + x, 0) / xs.length,
    within1: (xs.filter((x) => Math.abs(x) <= 1).length / xs.length) * 100,
  };
};

export function runBacktest(history: HistoryRow[], snapshot: EtaSnapshot, products: Product[], opts: BacktestOptions = {}): BacktestResult {
  const skipped: { row: number; message: string }[] = [];
  const prepared: { r: HistoryRow; req: EtaRequest; actual: number; guessed: boolean }[] = [];
  for (const r of history) {
    const p = findProduct(products, r.model);
    if (!p && !opts.fallbackUnknownModel) { skipped.push({ row: r.row, message: `الموديل «${r.model}» غير موجود في الكتالوج.` }); continue; }
    const actual = workDaysBetween(r.date, r.actualDate, snapshot.workingDays);
    const req: EtaRequest = {
      type: p?.type ?? 'PVC', family: p?.family ?? 'plain', color: r.color, qty: r.qty,
      ...(r.widthCm && r.heightCm ? { widthCm: r.widthCm, heightCm: r.heightCm } : {}),
      ...(p ? { modelId: p.id } : {}),
    };
    prepared.push({ r, req, actual, guessed: !p });
  }
  const basePlanning = snapshot.planning ?? DEFAULT_PLANNING;
  const evaluate = (planning: PlanningSettings): RowResult[] => prepared.map(({ r, req, actual, guessed }) => {
    const predicted = predictLead(r, req, snapshot, planning);
    return { row: r.row, date: r.date, model: r.model, qty: r.qty, predicted, actual, error: predicted - actual, delayReason: r.delayReason, guessedModel: guessed };
  });

  const rows = evaluate(basePlanning);
  const s = stats(rows.map((x) => x.error));
  const sweep: SweepPoint[] = [];
  for (let eff = 50; eff <= 100; eff += 5) {
    const errs = evaluate({ ...basePlanning, efficiencyPct: eff }).map((x) => x.error);
    const st = stats(errs);
    sweep.push({ efficiencyPct: eff, mae: st.mae, bias: st.bias });
  }
  const cur = basePlanning.efficiencyPct;
  const best = rows.length
    ? [...sweep].sort((a, b) => a.mae - b.mae || Math.abs(a.efficiencyPct - cur) - Math.abs(b.efficiencyPct - cur))[0]!.efficiencyPct
    : null;
  return {
    rows, skipped, count: rows.length, mae: s.mae, bias: s.bias, within1Pct: s.within1,
    worst: [...rows].sort((a, b) => Math.abs(b.error) - Math.abs(a.error)).slice(0, 10),
    sweep, currentEfficiencyPct: cur, bestEfficiencyPct: best,
  };
}
