import { IsoDate } from '../shared/dates';
import { DoorMaterial, DoorType, materialOf } from '../catalog/product';

/** id of a defect category (master data; label key `quality.cat.<id>`) */
export type DefectCategory = string;
/** active defect categories; refreshed in place from master data */
export const DEFECT_CATEGORIES: DefectCategory[] = ['dimension', 'surface', 'hardware', 'finish', 'packaging'];
export interface ChecklistItem {
  id: string; ar: string; en: string; category: DefectCategory;
  /** door types or materials it applies to (empty / missing = every door) */
  types?: string[];
}
export type Outcome = 'pass' | 'rework' | 'reject';
export const OUTCOMES: Outcome[] = ['pass', 'rework', 'reject'];
export interface InspectionResult { itemId: string; pass: boolean; note?: string; }
export interface Inspection {
  id: string; orderId: string; date: IsoDate; inspector: string;
  results: InspectionResult[]; outcome: Outcome; defectsCount: number; notes?: string;
  /** http: the order's number + customer, the stages around the inspection, and the ETag (inspections are immutable) */
  orderNo?: string; customerName?: string; stageBefore?: number; stageAfter?: number; version?: string;
}
/** an order waiting for its quality inspection (server `quality/queue` row, or built from the orders in mock mode) */
export interface QualityQueueRow { orderId: string; orderNo: string; customerName: string; doors: number; dueDate: IsoDate; rejects: number; }

const COMMON: ChecklistItem[] = [
  { id: 'dim-size', ar: 'مطابقة المقاسات (العرض × الارتفاع)', en: 'Dimensions match order (W × H)', category: 'dimension' },
  { id: 'dim-square', ar: 'استقامة الزوايا وعدم الالتواء', en: 'Square corners, no warping', category: 'dimension' },
  { id: 'surf-clean', ar: 'سطح خالٍ من الخدوش والبقع', en: 'Surface free of scratches and stains', category: 'surface' },
  { id: 'fin-color', ar: 'تطابق اللون مع الطلب', en: 'Colour matches order', category: 'finish' },
  { id: 'hw-hinges', ar: 'تثبيت المفصلات ومواضع الأقفال', en: 'Hinges and lock bores correct', category: 'hardware' },
  { id: 'pack-wrap', ar: 'التغليف والحماية للنقل', en: 'Protective packaging for transport', category: 'packaging' },
];
const BY_TYPE: Record<DoorMaterial, ChecklistItem[]> = {
  PVC: [
    { id: 'pvc-seam', ar: 'التحام حواف PVC بدون فراغات', en: 'PVC edge seams sealed, no gaps', category: 'finish', types: ['PVC'] },
    { id: 'pvc-thick', ar: 'سماكة الغشاء حسب المواصفة', en: 'Film thickness to spec', category: 'surface', types: ['PVC'] },
  ],
  WPVC: [
    { id: 'wpc-core', ar: 'كثافة قلب WPC وخلوه من الفقاعات', en: 'WPC core density, no voids', category: 'surface', types: ['WPVC'] },
    { id: 'wpc-swell', ar: 'عدم تورم الحواف عند الاختبار', en: 'Edges do not swell in moisture test', category: 'finish', types: ['WPVC'] },
  ],
};
/** the built-in checklist (seed for master data) */
export const ALL_ITEMS: readonly ChecklistItem[] = [...COMMON, ...BY_TYPE.PVC, ...BY_TYPE.WPVC];
/** every checklist item ever defined (inactive ones too, so old inspections keep their labels); refreshed in place */
export const CHECKLIST: ChecklistItem[] = [...ALL_ITEMS];
/** ids of the items currently in use */
const activeIds = new Set(ALL_ITEMS.map((i) => i.id));
export const applyChecklist = (all: ChecklistItem[], active: string[]): void => {
  CHECKLIST.splice(0, CHECKLIST.length, ...all);
  activeIds.clear(); for (const id of active) activeIds.add(id);
};
/** Checklist for the given door types: active items for every door + items for one of the types (or their material), de-duplicated. */
export const checklistFor = (types: DoorType[]): ChecklistItem[] => {
  const keys = new Set<string>([...types, ...types.map(materialOf)]);
  return CHECKLIST.filter((it) => activeIds.has(it.id) && (!it.types?.length || it.types.some((t) => keys.has(t))));
};

export const countDefects = (results: InspectionResult[]): number => results.filter((r) => !r.pass).length;
/** Sensible default outcome for a result set: no defects → pass; 1–2 → rework; more → reject. */
export const suggestOutcome = (results: InspectionResult[]): Outcome => {
  const n = countDefects(results);
  return n === 0 ? 'pass' : n <= 2 ? 'rework' : 'reject';
};
/** Stage an order moves to after an inspection outcome (reject stays in quality = 2). */
export const stageAfter = (o: Outcome): number => (o === 'pass' ? 3 : o === 'rework' ? 1 : 2);
export const rejectCount = (list: Inspection[], orderId: string): number =>
  list.filter((i) => i.orderId === orderId && i.outcome === 'reject').length;

export interface QualityKpis { total: number; firstPassYield: number; rejects: number; reworks: number; passes: number; }
/** First-pass yield = share of orders whose FIRST inspection passed. */
export const qualityKpis = (list: Inspection[]): QualityKpis => {
  const firsts = new Map<string, Inspection>();
  for (const i of [...list].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) if (!firsts.has(i.orderId)) firsts.set(i.orderId, i);
  const f = [...firsts.values()];
  return {
    total: list.length,
    firstPassYield: f.length ? Math.round((f.filter((i) => i.outcome === 'pass').length / f.length) * 100) : 0,
    rejects: list.filter((i) => i.outcome === 'reject').length,
    reworks: list.filter((i) => i.outcome === 'rework').length,
    passes: list.filter((i) => i.outcome === 'pass').length,
  };
};
export interface DefectStat { item: ChecklistItem; count: number; pct: number; }
/** Failed checks per checklist item, most frequent first. */
export const defectsByItem = (list: Inspection[]): DefectStat[] => {
  const counts = new Map<string, number>();
  for (const i of list) for (const r of i.results) if (!r.pass) counts.set(r.itemId, (counts.get(r.itemId) ?? 0) + 1);
  const max = Math.max(1, ...counts.values());
  return CHECKLIST.filter((it) => counts.has(it.id))
    .map((item) => ({ item, count: counts.get(item.id)!, pct: Math.round((counts.get(item.id)! / max) * 100) }))
    .sort((a, b) => b.count - a.count);
};
