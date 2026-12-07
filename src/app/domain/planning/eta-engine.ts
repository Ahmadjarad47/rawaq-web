import { FamilyId as DoorFamily, DoorType } from '../catalog/product';
import { IsoDate, addWorkDays } from '../shared/dates';
import { BOM_REF_AREA, BomUsage, DEFAULT_BOM, materialUsage } from './bom';
import { DEFAULT_PLANNING, PlanningSettings } from './planning-settings';

export type Station = 'cutting' | 'assembly' | 'finishing' | 'packing';

export interface EtaRequest {
  type: DoorType;
  family: DoorFamily;
  color: string;
  qty: number;
  widthCm?: number;
  heightCm?: number;
  glassPanel?: boolean;
  /** catalog product id (only used to avoid suggesting the same model) */
  modelId?: string;
}

/** A product's own bill of materials and step minutes (from the factory's BOM editor). */
export interface ProductBomLine { key: string; qty: number; /** null = every colour */ color: string | null; /** true = grows with door area relative to the reference size */ scalesWithArea: boolean }
export interface ProductBom {
  refWidth: number;
  refHeight: number;
  minutes: Record<Station, number>;
  lines: ProductBomLine[];
}

/**
 * Everything the engine needs to know about the factory right now.
 * Working days are Sunday–Thursday (see `addWorkDays`); all "days" below are working days.
 */
export interface EtaSnapshot {
  today: IsoDate;
  /** on-hand quantity per material key; a material that is absent is not tracked → never a constraint */
  stock: Record<string, number>;
  /** reorder level per material key (optional, only used for the "low stock" hint) */
  minStock?: Record<string, number>;
  bomPerDoor: Record<string, BomUsage>;
  /** doors ahead of a new order in the production queue (from active orders) */
  openOrdersLoad: number;
  /** capacity in doors/day */
  stations: Record<Station, number>;
  /** hands-on manufacturing minutes per door */
  minutesPerDoor: Record<Station, number>;
  /** supplier lead time (working days) per material key */
  supplierLeadDays: Record<string, number>;
  /** used when a material has no explicit supplier lead time */
  defaultLeadDays: number;
  /** production days (JS getDay numbering, 0 = Sunday); absent = Sunday–Thursday */
  workingDays?: number[];
  /** working minutes in one production day (hoursPerDay × 60); absent = `WORK_MINUTES_PER_DAY` */
  workMinutesPerDay?: number;
  /** planning rules; absent = the neutral defaults (results identical to the pre-planning engine) */
  planning?: PlanningSettings;
  /** per catalog product id: its own BOM; a product without one uses `bomPerDoor` */
  productBoms?: Record<string, ProductBom>;
}

export const DEFAULT_STATIONS: Record<Station, number> = { cutting: 14, assembly: 10, finishing: 12, packing: 20 };
export const DEFAULT_MINUTES: Record<Station, number> = { cutting: 18, assembly: 40, finishing: 30, packing: 12 };
export const DEFAULT_SUPPLIER_LEAD: Record<string, number> = {
  profile_white: 5, profile_grey: 5, board_wpc: 12, film_walnut: 7, film_oak: 7, film_black: 7, hinges: 4, lock: 4, handle: 6, glass: 5, edge: 3,
};
export const WORK_MINUTES_PER_DAY = 480;

export interface Shortage { material: string; missingQty: number; restockDays: number; }
export interface EtaStep { label: string; days: number; }
export type Confidence = 'high' | 'medium' | 'low';
export interface EtaResult {
  available: boolean;
  shortages: Shortage[];
  leadWorkDays: number;
  deliveryDate: IsoDate;
  confidence: Confidence;
  /** materials wait → queue wait → production → quality+packing → delivery (sums to leadWorkDays) */
  breakdown: EtaStep[];
  reasons: string[];
  /** doors that can start immediately from stock (for split shipments) */
  inStockQty: number;
}

export const defaultSnapshot = (today: IsoDate, overrides: Partial<EtaSnapshot> = {}): EtaSnapshot => ({
  today,
  stock: {},
  bomPerDoor: DEFAULT_BOM,
  openOrdersLoad: 0,
  stations: DEFAULT_STATIONS,
  minutesPerDoor: DEFAULT_MINUTES,
  supplierLeadDays: DEFAULT_SUPPLIER_LEAD,
  defaultLeadDays: 5,
  ...overrides,
});

const r2 = (n: number): number => Math.round(n * 100) / 100;
const leadFor = (s: EtaSnapshot, m: string): number => s.supplierLeadDays[m] ?? s.planning?.defaultSupplierLeadDays ?? s.defaultLeadDays;

/** Material → qty per door from a product's own BOM: colour-specific lines and area scaling (only when a size is given). */
const productUsage = (bom: ProductBom, req: EtaRequest): Record<string, number> => {
  const refArea = bom.refWidth * bom.refHeight;
  const areaF = req.widthCm && req.heightCm && refArea > 0 ? Math.max(1, (req.widthCm * req.heightCm) / refArea) : 1;
  const out: Record<string, number> = {};
  const add = (k: string, v: number) => { if (v > 0) out[k] = Math.round(((out[k] ?? 0) + v) * 1000) / 1000; };
  for (const l of bom.lines) {
    if (l.color !== null && l.color !== undefined && l.color !== req.color) continue;
    add(l.key, l.qty * (l.scalesWithArea ? areaF : 1));
  }
  if (req.glassPanel && req.family !== 'glass') add('glass', 0.5 * areaF);
  return out;
};

export const estimateDelivery = (req: EtaRequest, snap: EtaSnapshot): EtaResult => {
  const qty = Math.max(1, Math.floor(req.qty || 1));
  const pl = snap.planning ?? DEFAULT_PLANNING;
  const bom = req.modelId ? snap.productBoms?.[req.modelId] : undefined;
  const usage = bom && bom.lines.length
    ? productUsage(bom, req)
    : materialUsage(snap.bomPerDoor, req.type, req.family, req.color, { widthCm: req.widthCm, heightCm: req.heightCm, glassPanel: req.glassPanel });

  const shortages: Shortage[] = [];
  const lowAfter: string[] = [];
  let inStockQty = qty;
  for (const [material, per] of Object.entries(usage)) {
    const have = snap.stock[material];
    if (have === undefined) continue; // untracked
    inStockQty = Math.min(inStockQty, Math.floor(have / per));
    const need = r2(per * qty);
    if (have < need) shortages.push({ material, missingQty: r2(need - have), restockDays: leadFor(snap, material) });
    else {
      const min = snap.minStock?.[material];
      if (min !== undefined && have - need <= min) lowAfter.push(material);
    }
  }
  inStockQty = Math.max(0, inStockQty);

  const st = snap.stations;
  const eff = Math.max(1, pl.efficiencyPct) / 100;
  const workMin = snap.workMinutesPerDay && snap.workMinutesPerDay > 0 ? snap.workMinutesPerDay : WORK_MINUTES_PER_DAY;
  const bottleneck = Math.max(1, Math.min(st.cutting, st.assembly, st.finishing)) * eff;
  const effQty = qty * (1 + Math.max(0, pl.reworkPct) / 100);
  const queueDays = Math.ceil(Math.max(0, snap.openOrdersLoad) / bottleneck);
  const materialsDays = shortages.reduce((m, s) => Math.max(m, s.restockDays), 0);
  // the queue is worked off while we wait for materials, so only the excess adds time
  let queueExtra = Math.max(0, queueDays - materialsDays);
  const own = bom?.minutes;
  const mp = own && own.cutting + own.assembly + own.finishing + own.packing > 0 ? own : snap.minutesPerDoor;
  const touch = (mp.cutting + mp.assembly + mp.finishing + Math.max(0, pl.setupMinutesPerOrder)) / workMin + Math.max(0, pl.waitHours) / (workMin / 60);
  const production = Math.max(1, Math.ceil(effQty / bottleneck + touch));
  const qualityPacking = Math.max(1, Math.ceil(effQty / (Math.max(1, st.packing) * eff)));
  const delivery = qty > pl.bigOrderDoors ? pl.bigOrderDeliveryDays : pl.deliveryDays;

  // the promise floor: top the queue step up so the breakdown still sums to the lead time
  const rawTotal = materialsDays + queueExtra + production + qualityPacking + delivery;
  if (rawTotal < pl.minLeadDays) queueExtra += pl.minLeadDays - rawTotal;

  const breakdown: EtaStep[] = [
    { label: 'eta.step.materials', days: materialsDays },
    { label: 'eta.step.queue', days: queueExtra },
    { label: 'eta.step.production', days: production },
    { label: 'eta.step.quality', days: qualityPacking },
    { label: 'eta.step.delivery', days: delivery },
  ];
  const leadWorkDays = breakdown.reduce((s, b) => s + b.days, 0);

  const reasons: string[] = [];
  if (shortages.length) reasons.push('eta.reason.shortage');
  else reasons.push('eta.reason.inStock');
  if (!shortages.length && lowAfter.length) reasons.push('eta.reason.lowStock');
  reasons.push(queueDays >= 8 ? 'eta.reason.queueBusy' : queueDays >= 3 ? 'eta.reason.queueNormal' : 'eta.reason.queueLight');
  if (qty > bottleneck * 2) reasons.push('eta.reason.bigOrder');
  if (req.glassPanel && req.family !== 'glass') reasons.push('eta.reason.glassPanel');

  const confidence: Confidence = shortages.length ? 'low' : lowAfter.length || queueDays >= 8 ? 'medium' : 'high';

  return {
    available: shortages.length === 0,
    shortages,
    leadWorkDays,
    deliveryDate: addWorkDays(snap.today, leadWorkDays, snap.workingDays),
    confidence,
    breakdown,
    reasons,
    inStockQty,
  };
};

// ---------------------------------------------------------------- alternatives

export interface AltModel { id: string; type: DoorType; family: DoorFamily; colors: string[]; ar: string; en: string; }
export interface AlternativeOptions {
  /** colours offered by the requested model (defaults to none → no colour suggestions) */
  colors?: string[];
  /** other catalog models that could replace the requested one */
  models?: AltModel[];
}
export type AlternativeKind = 'color' | 'model' | 'split';
export interface Alternative {
  kind: AlternativeKind;
  color?: string;
  model?: AltModel;
  splitNow?: number;
  splitLater?: number;
  daysSaved: number;
  deliveryDate: IsoDate;
  /** the request to apply when the customer accepts this option */
  request: EtaRequest;
}

const KIND_ORDER: Record<AlternativeKind, number> = { color: 0, model: 1, split: 2 };

/** Up to 3 faster options: another colour in stock, an equivalent model, or a split shipment. */
export const suggestAlternatives = (req: EtaRequest, snap: EtaSnapshot, options: AlternativeOptions = {}): Alternative[] => {
  const base = estimateDelivery(req, snap);
  const found: Alternative[] = [];

  // 1. same model, other colours that are available and faster
  const colorHits: Alternative[] = [];
  for (const color of options.colors ?? []) {
    if (color === req.color) continue;
    const next = { ...req, color };
    const e = estimateDelivery(next, snap);
    const saved = base.leadWorkDays - e.leadWorkDays;
    if (e.available && saved >= 1) colorHits.push({ kind: 'color', color, daysSaved: saved, deliveryDate: e.deliveryDate, request: next });
  }
  colorHits.sort((a, b) => b.daysSaved - a.daysSaved);
  found.push(...colorHits.slice(0, 2));

  // 2. an equivalent model (same family or same material) that is faster
  const modelHits: Alternative[] = [];
  for (const m of options.models ?? []) {
    if (m.id === req.modelId || !(m.family === req.family || m.type === req.type)) continue;
    for (const color of m.colors) {
      const next: EtaRequest = { ...req, type: m.type, family: m.family, color, modelId: m.id };
      const e = estimateDelivery(next, snap);
      const saved = base.leadWorkDays - e.leadWorkDays;
      if (e.available && saved >= 1) modelHits.push({ kind: 'model', model: m, color, daysSaved: saved, deliveryDate: e.deliveryDate, request: next });
    }
  }
  modelHits.sort((a, b) => b.daysSaved - a.daysSaved || Number(b.color === req.color) - Number(a.color === req.color));
  if (modelHits[0]) found.push(modelHits[0]);

  // 3. split shipment: what is in stock now, the rest when materials arrive
  if (!base.available && base.inStockQty >= 1 && base.inStockQty < Math.floor(req.qty)) {
    const now = base.inStockQty;
    const next = { ...req, qty: now };
    const e = estimateDelivery(next, snap);
    const saved = base.leadWorkDays - e.leadWorkDays;
    if (saved >= 1) found.push({ kind: 'split', splitNow: now, splitLater: Math.floor(req.qty) - now, daysSaved: saved, deliveryDate: e.deliveryDate, request: next });
  }

  return found
    .sort((a, b) => b.daysSaved - a.daysSaved || KIND_ORDER[a.kind] - KIND_ORDER[b.kind])
    .slice(0, 3);
};
