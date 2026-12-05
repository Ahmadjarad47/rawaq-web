import { FamilyId, shapeOf } from '../catalog/product';
import { QuoteAccessory } from './quote';

export interface SizeLimits { minW: number; maxW: number; minH: number; maxH: number }
export interface SizePreset { w: number; h: number }
export const DEFAULT_SIZE_LIMITS: Readonly<SizeLimits> = { minW: 60, maxW: 120, minH: 180, maxH: 260 };
export const DEFAULT_SIZE_PRESETS: readonly SizePreset[] = [
  { w: 80, h: 200 }, { w: 90, h: 210 }, { w: 100, h: 220 }, { w: 90, h: 230 }, { w: 120, h: 240 },
];
/** live values (master data → settings); refreshed in place by `applySizeSettings()` */
export const SIZE_LIMITS: SizeLimits = { ...DEFAULT_SIZE_LIMITS };
export const SIZE_PRESETS: SizePreset[] = [...DEFAULT_SIZE_PRESETS];
export const applySizeSettings = (limits: SizeLimits, presets: SizePreset[]): void => {
  Object.assign(SIZE_LIMITS, limits);
  SIZE_PRESETS.splice(0, SIZE_PRESETS.length, ...presets);
};
export type SizeError = 'invalid' | 'minW' | 'maxW' | 'minH' | 'maxH';

export const validateSize = (w: number, h: number): SizeError[] => {
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return ['invalid'];
  const e: SizeError[] = [];
  if (w < SIZE_LIMITS.minW) e.push('minW');
  if (w > SIZE_LIMITS.maxW) e.push('maxW');
  if (h < SIZE_LIMITS.minH) e.push('minH');
  if (h > SIZE_LIMITS.maxH) e.push('maxH');
  return e;
};

/** rounds to the nearest 0.5 KWD */
export const roundHalf = (n: number): number => Math.round(n * 2) / 2;

/** (area / default area)^0.8, never below 1 (a smaller door costs the base price). */
export const sizeFactor = (w: number, h: number, defW: number, defH: number): number =>
  Math.pow(Math.max(1, (w * h) / (defW * defH)), 0.8);

/** price = unit price × max(1, area/defaultArea)^0.8 rounded to 0.5 KWD */
export const scaledUnitPrice = (unit: number, w: number, h: number, defW: number, defH: number): number =>
  roundHalf(unit * sizeFactor(w, h, defW, defH));

/** what the 3D viewer draws for an accessory ('other' = priced only) */
export type AccessoryKind = 'handle' | 'lock' | 'hinges' | 'frame' | 'glass' | 'other';
export interface Accessory { id: string; kind: AccessoryKind; ar: string; en: string; price: number; glassOnly?: boolean; defaultOn?: boolean; }
export const DEFAULT_ACCESSORIES: readonly Accessory[] = [
  { id: 'handle', kind: 'handle', ar: 'مقبض ألمنيوم', en: 'Aluminium handle', price: 6, defaultOn: true },
  { id: 'lock', kind: 'lock', ar: 'قفل داخلي', en: 'Interior lock', price: 8, defaultOn: true },
  { id: 'hinges', kind: 'hinges', ar: 'طقم مفصلات ستانلس', en: 'Stainless hinge set', price: 4, defaultOn: true },
  { id: 'frame', kind: 'frame', ar: 'حلق وإطار (أرشيتراف)', en: 'Frame & architrave', price: 22 },
  { id: 'glass', kind: 'glass', ar: 'لوح زجاج مقسّى', en: 'Tempered glass panel', price: 35, glassOnly: true },
];
/** active accessories (master data); refreshed in place by `applyAccessories()` */
export const ACCESSORIES: Accessory[] = [...DEFAULT_ACCESSORIES];
export const applyAccessories = (list: Accessory[]): void => { ACCESSORIES.splice(0, ACCESSORIES.length, ...list); };
/** glass-only accessories are offered only for families drawn with the glass shape */
export const accessoriesFor = (family: FamilyId): Accessory[] => ACCESSORIES.filter((a) => !a.glassOnly || shapeOf(family) === 'glass');
export const defaultAccessories = (family: FamilyId): string[] => accessoriesFor(family).filter((a) => a.defaultOn).map((a) => a.id);
export const resolveAccessories = (ids: string[], family: FamilyId): QuoteAccessory[] =>
  accessoriesFor(family).filter((a) => ids.includes(a.id)).map((a) => ({ id: a.id, price: a.price }));
export const accessoriesPerDoor = (acc: QuoteAccessory[]): number => acc.reduce((s, a) => s + a.price, 0);
export const lineTotal = (unitPrice: number, acc: QuoteAccessory[], qty: number): number => (unitPrice + accessoriesPerDoor(acc)) * Math.max(1, qty);
