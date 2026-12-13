/**
 * Margin watch (docs/modules/23-margin-watch.md): the open quote lines and the measure-stage order items whose margin fell under the limit, the material that
 * pulled each down, and the price history of the materials. Zero imports: pure shapes and rules.
 */

export type MarginDocKind = 'quote' | 'order';
/** `materials` = a material price rose inside the look-back window; `price` = the selling price itself is low (R7) */
export type MarginReason = 'materials' | 'price';
export type CostSource = 'manual' | 'po-receive' | 'import';
export type MarginSort = 'margin' | 'impact' | 'date';

export const MARGIN_SORTS: MarginSort[] = ['margin', 'impact', 'date'];
export const DEFAULT_MIN_MARGIN = 25;

export interface MarginDriver {
  stockItemId: string;
  name: string;
  unit: string;
  oldCost: number;
  newCost: number;
  changedAt: string;
  source: CostSource;
  sourceRef: string | null;
  /** what the material adds to the cost of one door (KWD) */
  impactPerDoor: number;
}

export interface MarginWatchRow {
  kind: MarginDocKind;
  docId: string;
  docNo: string;
  lineId: string;
  lineNo: number;
  customerName: string;
  productId: string;
  productName: string;
  color: string | null;
  width: number | null;
  height: number | null;
  qty: number;
  price: number;
  unitCost: number;
  /** percent of the price */
  margin: number;
  /** the margin with the materials at their price before the window's changes */
  marginBefore: number;
  minMargin: number;
  /** what the line is short of the limit, in KWD */
  lossKwd: number;
  reason: MarginReason;
  drivers: MarginDriver[];
  status: string;
  /** orders only */
  stage: number | null;
  docAt: string;
}

export interface MarginSummary {
  below: number;
  quotes: number;
  orders: number;
  uncosted: number;
  lossKwd: number;
  minMargin: number;
  worst: { margin: number; docNo: string } | null;
  lastCostChangeAt: string | null;
}

export interface CostHistoryRow {
  oldCost: number;
  newCost: number;
  changePct: number;
  source: CostSource;
  sourceRef: string | null;
  changedAt: string;
  changedByName: string | null;
}

export interface MarginSettings { minMarginPercent: number; lookbackDays: number; costFromReceipt: boolean }
export const DEFAULT_MARGIN: MarginSettings = { minMarginPercent: DEFAULT_MIN_MARGIN, lookbackDays: 30, costFromReceipt: true };

/** the failed-rule codes of `Settings.MarginInvalid` */
export type MarginRule = 'min' | 'lookback';

/** the client-side check that mirrors the server (R15): 0..90 with two decimals at most, 1..365 days */
export function marginSettingsErrors(s: MarginSettings): MarginRule[] {
  const failed: MarginRule[] = [];
  if (!Number.isFinite(s.minMarginPercent) || s.minMarginPercent < 0 || s.minMarginPercent > 90 || Math.round(s.minMarginPercent * 100) / 100 !== s.minMarginPercent) failed.push('min');
  if (!Number.isInteger(s.lookbackDays) || s.lookbackDays < 1 || s.lookbackDays > 365) failed.push('lookback');
  return failed;
}

/** how many points the margin fell because of the window's price changes (0 when nothing changed) */
export const marginDrop = (r: Pick<MarginWatchRow, 'margin' | 'marginBefore'>): number => Math.max(0, Math.round((r.marginBefore - r.margin) * 100) / 100);

/** the loudest tone a margin deserves: negative or no price = bad, otherwise warn (the list only holds lines under the limit) */
export const marginTone = (r: Pick<MarginWatchRow, 'margin' | 'price'>): 'bad' | 'warn' => (r.price <= 0 || r.margin < 0 ? 'bad' : 'warn');

/** the points to draw a small price line: x spread over 0..w, y scaled into 0..h with the highest cost at the top (oldest first in, as history comes newest first) */
export function sparkPoints(history: Pick<CostHistoryRow, 'newCost'>[], w = 160, h = 40, pad = 3): string {
  const costs = [...history].reverse().map((r) => r.newCost);
  if (costs.length < 2) return '';
  const lo = Math.min(...costs), hi = Math.max(...costs), span = hi - lo || 1;
  return costs.map((c, i) => `${(pad + (i * (w - 2 * pad)) / (costs.length - 1)).toFixed(1)},${(h - pad - ((c - lo) / span) * (h - 2 * pad)).toFixed(1)}`).join(' ');
}
