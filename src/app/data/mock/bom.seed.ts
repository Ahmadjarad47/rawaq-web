import { Bom, BomLine, ProcessStage, bomIdFor } from '../../domain/bom/bom';

const L = (itemId: string, qtyPerDoor: number, wastePct = 5): BomLine => ({ itemId, qtyPerDoor, wastePct });
const bom = (productId: string, lines: BomLine[], m: [number, number, number, number]): Bom => ({
  id: bomIdFor(productId), productId, lines,
  processMinutes: { cutting: m[0], assembly: m[1], finishing: m[2], packing: m[3] } satisfies Record<ProcessStage, number>,
});

/** Realistic PVC / WPC door BOMs over stock items k1..k14 and products p1..p10. */
export const seedBoms = (): Bom[] => [
  // PVC doors: extruded profile frame + foam core
  bom('p1', [L('k1', 9.4), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k11', 1.6), L('k12', 0.25), L('k13', 1, 0)], [18, 30, 10, 6]),
  bom('p2', [L('k1', 9.4), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k11', 1.6), L('k12', 0.35), L('k13', 1, 0)], [18, 34, 18, 6]),
  bom('p3', [L('k2', 9.4), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k11', 1.6), L('k12', 0.4), L('k6', 4.2), L('k13', 1, 0)], [18, 34, 22, 6]),
  // WPC doors: WPC board leaf + film finish
  bom('p4', [L('k3', 1, 6), L('k5', 4.6), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k12', 0.3), L('k13', 1, 0)], [22, 28, 16, 6]),
  bom('p5', [L('k3', 1, 8), L('k5', 4.8), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k12', 0.4), L('k13', 1, 0)], [22, 32, 30, 6]),
  bom('p6', [L('k3', 1.2, 7), L('k4', 5.4), L('k14', 6), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k12', 0.45), L('k13', 1, 0)], [26, 34, 26, 8]),
  bom('p7', [L('k3', 1.4, 8), L('k6', 6), L('k14', 6.4), L('k7', 4, 0), L('k8', 1, 0), L('k12', 0.55), L('k11', 2.2), L('k13', 1, 0)], [32, 48, 34, 10]),
  bom('p8', [L('k3', 1.3, 8), L('k5', 5.6), L('k14', 6), L('k9', 2, 0), L('k12', 0.5), L('k13', 1, 0)], [28, 40, 24, 10]),
  bom('p9', [L('k3', 1.5, 9), L('k4', 6.4), L('k14', 6.4), L('k7', 4, 0), L('k8', 1, 0), L('k9', 1, 0), L('k12', 0.7), L('k11', 2.6), L('k13', 1, 0)], [34, 52, 48, 12]),
  bom('p10', [L('k3', 0.8, 7), L('k10', 0.9, 12), L('k6', 3.2), L('k14', 5.4), L('k7', 3, 0), L('k8', 1, 0), L('k9', 1, 0), L('k12', 0.5), L('k13', 1, 0)], [30, 44, 22, 10]),
];
