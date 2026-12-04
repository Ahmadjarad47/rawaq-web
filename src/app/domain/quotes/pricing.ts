import { DoorFamily } from '../catalog/product';
import { QuoteAccessory } from './quote';

export const SIZE_LIMITS = { minW: 60, maxW: 120, minH: 180, maxH: 260 } as const;
export const SIZE_PRESETS: { w: number; h: number }[] = [
  { w: 80, h: 200 }, { w: 90, h: 210 }, { w: 100, h: 220 }, { w: 90, h: 230 }, { w: 120, h: 240 },
];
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

export type AccessoryKind = 'handle' | 'lock' | 'hinges' | 'frame' | 'glass';
export interface Accessory { id: string; kind: AccessoryKind; ar: string; en: string; price: number; glassOnly?: boolean; defaultOn?: boolean; }
export const ACCESSORIES: Accessory[] = [
  { id: 'handle', kind: 'handle', ar: 'مقبض ألمنيوم', en: 'Aluminium handle', price: 6, defaultOn: true },
  { id: 'lock', kind: 'lock', ar: 'قفل داخلي', en: 'Interior lock', price: 8, defaultOn: true },
  { id: 'hinges', kind: 'hinges', ar: 'طقم مفصلات ستانلس', en: 'Stainless hinge set', price: 4, defaultOn: true },
  { id: 'frame', kind: 'frame', ar: 'حلق وإطار (أرشيتراف)', en: 'Frame & architrave', price: 22 },
  { id: 'glass', kind: 'glass', ar: 'لوح زجاج مقسّى', en: 'Tempered glass panel', price: 35, glassOnly: true },
];
export const accessoriesFor = (family: DoorFamily): Accessory[] => ACCESSORIES.filter((a) => !a.glassOnly || family === 'glass');
export const defaultAccessories = (family: DoorFamily): string[] => accessoriesFor(family).filter((a) => a.defaultOn).map((a) => a.id);
export const resolveAccessories = (ids: string[], family: DoorFamily): QuoteAccessory[] =>
  accessoriesFor(family).filter((a) => ids.includes(a.id)).map((a) => ({ id: a.id, price: a.price }));
export const accessoriesPerDoor = (acc: QuoteAccessory[]): number => acc.reduce((s, a) => s + a.price, 0);
export const lineTotal = (unitPrice: number, acc: QuoteAccessory[], qty: number): number => (unitPrice + accessoriesPerDoor(acc)) * Math.max(1, qty);
