import { ProductMediaSet } from './media';

/**
 * Door catalogue vocabulary.
 *
 * Door TYPES, FAMILIES (categories) and COLOURS are master data edited in the admin ("البيانات الأساسية").
 * Their ids are plain strings. The 3D engine and the site art only know a fixed set of SHAPES (`DoorFamily`)
 * and two MATERIALS (`DoorMaterial`), so every family maps to a shape and every type to a material.
 * The live lists below are a registry that `applyCatalogLookups()` refreshes in place at start-up and after each edit.
 */

/** the door shapes the 3D engine / SVG art can draw (also the ids of the built-in families) */
export type DoorFamily = 'plain' | 'engraved' | 'modern' | 'decorative' | 'concealed' | 'sliding' | 'luxury' | 'glass';
export const DOOR_FAMILIES: readonly DoorFamily[] = ['plain', 'engraved', 'modern', 'decorative', 'concealed', 'sliding', 'luxury', 'glass'];
export const isDoorShape = (v: string): v is DoorFamily => (DOOR_FAMILIES as readonly string[]).includes(v);

/** the materials the 3D engine, quality checklist and BOM know */
export type DoorMaterial = 'PVC' | 'WPVC';
export const DOOR_MATERIALS: readonly DoorMaterial[] = ['PVC', 'WPVC'];

/** id of a door type (master data), e.g. 'PVC' */
export type DoorType = string;
/** id of a door family / category (master data), e.g. 'plain' */
export type FamilyId = string;
/** id of a door colour (master data), e.g. 'white' */
export type DoorColorId = string;

export interface DoorColor { id: DoorColorId; ar: string; en: string; hex: string }

export const DEFAULT_DOOR_COLORS: readonly DoorColor[] = [
  { id: 'white', ar: 'أبيض', en: 'White', hex: '#f5f3ef' },
  { id: 'lightgrey', ar: 'رمادي فاتح', en: 'Light grey', hex: '#c9c9c7' },
  { id: 'beige', ar: 'بيج', en: 'Beige', hex: '#d9c7a6' },
  { id: 'walnut', ar: 'جوزي', en: 'Walnut', hex: '#6b4a32' },
  { id: 'oak', ar: 'بلوط', en: 'Oak', hex: '#b88a55' },
  { id: 'black', ar: 'أسود', en: 'Black', hex: '#24211f' },
];

/** every known colour (active or not) — used to resolve hex codes; refreshed in place */
export const DOOR_COLORS: DoorColor[] = [...DEFAULT_DOOR_COLORS];
/** ids of the active door types / families / colours, in display order; refreshed in place */
export const DOOR_TYPES: DoorType[] = ['PVC', 'WPVC'];
export const FAMILY_IDS: FamilyId[] = [...DOOR_FAMILIES];
export const COLOR_IDS: DoorColorId[] = DEFAULT_DOOR_COLORS.map((c) => c.id);

const shapes = new Map<string, DoorFamily>();
const materials = new Map<string, DoorMaterial>();

export interface CatalogLookups {
  types: { id: string; material: DoorMaterial; active: boolean }[];
  families: { id: string; shape: DoorFamily; active: boolean }[];
  colors: (DoorColor & { active: boolean })[];
}
const replace = <T>(arr: T[], next: T[]): void => { arr.splice(0, arr.length, ...next); };

export const applyCatalogLookups = (l: CatalogLookups): void => {
  shapes.clear(); materials.clear();
  for (const f of l.families) shapes.set(f.id, f.shape);
  for (const t of l.types) materials.set(t.id, t.material);
  replace(DOOR_TYPES, l.types.filter((t) => t.active).map((t) => t.id));
  replace(FAMILY_IDS, l.families.filter((f) => f.active).map((f) => f.id));
  replace(DOOR_COLORS, l.colors.map(({ id, ar, en, hex }) => ({ id, ar, en, hex })));
  replace(COLOR_IDS, l.colors.filter((c) => c.active).map((c) => c.id));
};

/** the 3D / art shape of a family (unknown ids fall back to their own name when it is a shape, else 'plain') */
export const shapeOf = (family: FamilyId): DoorFamily => shapes.get(family) ?? (isDoorShape(family) ? family : 'plain');
/** the material of a door type (unknown ids: 'WPVC' stays WPVC, everything else PVC) */
export const materialOf = (type: DoorType): DoorMaterial => materials.get(type) ?? (type === 'WPVC' ? 'WPVC' : 'PVC');
export const colorHexOf = (id: string | undefined): string | undefined => DOOR_COLORS.find((c) => c.id === id)?.hex;

export interface Product {
  id: string;
  type: DoorType;
  family: FamilyId;
  name: string;
  nameEn: string;
  /** default size in cm */
  width: number;
  height: number;
  /** unit price in KWD */
  price: number;
  colors: DoorColorId[];
  active: boolean;
  description?: string;
  /** HTTP only: stable URL key (`/doors/<slug>`); the id works too */
  slug?: string;
  /** HTTP only: photos per colour and the 3D model (part 28); undefined in mock mode and when the API sends none */
  media?: ProductMediaSet;
}
