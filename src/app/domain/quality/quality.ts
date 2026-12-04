import { IsoDate } from '../shared/dates';
import { DoorType } from '../catalog/product';

export type DefectCategory = 'dimension' | 'surface' | 'hardware' | 'finish' | 'packaging';
export const DEFECT_CATEGORIES: DefectCategory[] = ['dimension', 'surface', 'hardware', 'finish', 'packaging'];
export interface ChecklistItem { id: string; ar: string; en: string; category: DefectCategory; }
export type Outcome = 'pass' | 'rework' | 'reject';
export const OUTCOMES: Outcome[] = ['pass', 'rework', 'reject'];
export interface InspectionResult { itemId: string; pass: boolean; note?: string; }
export interface Inspection {
  id: string; orderId: string; date: IsoDate; inspector: string;
  results: InspectionResult[]; outcome: Outcome; defectsCount: number; notes?: string;
}

const COMMON: ChecklistItem[] = [
  { id: 'dim-size', ar: 'مطابقة المقاسات (العرض × الارتفاع)', en: 'Dimensions match order (W × H)', category: 'dimension' },
  { id: 'dim-square', ar: 'استقامة الزوايا وعدم الالتواء', en: 'Square corners, no warping', category: 'dimension' },
  { id: 'surf-clean', ar: 'سطح خالٍ من الخدوش والبقع', en: 'Surface free of scratches and stains', category: 'surface' },
  { id: 'fin-color', ar: 'تطابق اللون مع الطلب', en: 'Colour matches order', category: 'finish' },
  { id: 'hw-hinges', ar: 'تثبيت المفصلات ومواضع الأقفال', en: 'Hinges and lock bores correct', category: 'hardware' },
  { id: 'pack-wrap', ar: 'التغليف والحماية للنقل', en: 'Protective packaging for transport', category: 'packaging' },
];
const BY_TYPE: Record<DoorType, ChecklistItem[]> = {
  PVC: [
    { id: 'pvc-seam', ar: 'التحام حواف PVC بدون فراغات', en: 'PVC edge seams sealed, no gaps', category: 'finish' },
    { id: 'pvc-thick', ar: 'سماكة الغشاء حسب المواصفة', en: 'Film thickness to spec', category: 'surface' },
  ],
  WPVC: [
    { id: 'wpc-core', ar: 'كثافة قلب WPC وخلوه من الفقاعات', en: 'WPC core density, no voids', category: 'surface' },
    { id: 'wpc-swell', ar: 'عدم تورم الحواف عند الاختبار', en: 'Edges do not swell in moisture test', category: 'finish' },
  ],
};
/** Checklist for the given door types (common items + type-specific ones, de-duplicated). */
export const checklistFor = (types: DoorType[]): ChecklistItem[] => {
  const uniq = [...new Set(types)];
  return [...COMMON, ...uniq.flatMap((t) => BY_TYPE[t] ?? [])];
};
export const ALL_ITEMS: ChecklistItem[] = [...COMMON, ...BY_TYPE.PVC, ...BY_TYPE.WPVC];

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
  return ALL_ITEMS.filter((it) => counts.has(it.id))
    .map((item) => ({ item, count: counts.get(item.id)!, pct: Math.round((counts.get(item.id)! / max) * 100) }))
    .sort((a, b) => b.count - a.count);
};
