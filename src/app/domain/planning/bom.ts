import { DOOR_FAMILIES, DoorType, materialOf, shapeOf } from '../catalog/product';

/** Material keys the ETA engine tracks. Stock items are mapped onto these by the snapshot adapter. */
export const MATERIAL_KEYS = [
  'profile_white', 'profile_grey', 'board_wpc', 'film_walnut', 'film_oak', 'film_black', 'hinges', 'lock', 'handle', 'glass', 'edge',
] as const;
export type MaterialKey = (typeof MATERIAL_KEYS)[number];

/**
 * Usage per door at the default size (≈1.9 m²). Besides material keys the placeholders
 * `$profile` (profile metres, colour dependent) and `$film` (finish film metres, colour dependent) are allowed.
 */
export type BomUsage = Record<string, number>;
/** Door area the BOM refers to (cm²) — larger doors consume proportionally more sheet material. */
export const BOM_REF_AREA = 90 * 210;
/** Materials that scale with door area (the rest are per-door hardware). */
export const AREA_SCALED = new Set<string>(['profile_white', 'profile_grey', 'board_wpc', 'film_walnut', 'film_oak', 'film_black', 'edge', 'glass']);

export const bomKey = (type: DoorType, family: string): string => `${type}:${family}`;

const round = (n: number): number => Math.round(n * 1000) / 1000;

const buildBom = (): Record<string, BomUsage> => {
  const out: Record<string, BomUsage> = {};
  for (const type of ['PVC', 'WPVC'] as DoorType[]) {
    for (const family of DOOR_FAMILIES) {
      const u: BomUsage = type === 'PVC'
        ? { $profile: 11, $film: 4, edge: 8, hinges: 3, lock: 1, handle: 1 }
        : { board_wpc: 0.55, $film: 5, edge: 8, hinges: 3, lock: 1, handle: 1 };
      const mul = (k: string, f: number) => { if (u[k] !== undefined) u[k] = round(u[k] * f); };
      switch (family) {
        case 'engraved': ['$profile', 'board_wpc', '$film'].forEach((k) => mul(k, 1.1)); break;
        case 'decorative': ['$profile', 'board_wpc', '$film'].forEach((k) => mul(k, 1.15)); break;
        case 'concealed': u['hinges'] = 4; u['lock'] = 1; delete u['handle']; ['$profile', 'board_wpc'].forEach((k) => mul(k, 1.1)); break;
        case 'sliding': u['hinges'] = 0; ['$profile', 'board_wpc'].forEach((k) => mul(k, 1.2)); break;
        case 'luxury': ['$profile', 'board_wpc'].forEach((k) => mul(k, 1.15)); mul('$film', 1.3); break;
        case 'glass': u['glass'] = 0.8; ['$profile', 'board_wpc', '$film'].forEach((k) => mul(k, 0.8)); break;
        default: break;
      }
      out[bomKey(type, family)] = u;
    }
  }
  return out;
};
export const DEFAULT_BOM: Record<string, BomUsage> = buildBom();

/** Resolves placeholders for a colour and scales sheet materials by door area. Returns material → qty per door. */
export const materialUsage = (
  bom: Record<string, BomUsage>, type: DoorType, family: string, color: string,
  opts: { widthCm?: number; heightCm?: number; glassPanel?: boolean } = {},
): Record<string, number> => {
  // a family/type added in master data falls back to the BOM of its shape/material
  const base = bom[bomKey(type, family)] ?? bom[bomKey(materialOf(type), shapeOf(family))] ?? {};
  const areaF = opts.widthCm && opts.heightCm ? Math.max(1, (opts.widthCm * opts.heightCm) / BOM_REF_AREA) : 1;
  const out: Record<string, number> = {};
  const add = (k: string, v: number) => { if (v > 0) out[k] = round((out[k] ?? 0) + v * (AREA_SCALED.has(k) ? areaF : 1)); };
  for (const [k, v] of Object.entries(base)) {
    if (k === '$profile') add(color === 'lightgrey' ? 'profile_grey' : 'profile_white', v);
    else if (k === '$film') { if (color === 'walnut' || color === 'oak' || color === 'black') add('film_' + color, v); }
    else add(k, v);
  }
  if (opts.glassPanel && family !== 'glass') add('glass', 0.5);
  return out;
};
