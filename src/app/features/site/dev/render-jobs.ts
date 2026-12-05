import { DOOR_FAMILIES, DoorFamily, shapeOf } from '../../../domain/catalog/product';
import { DEFAULT_SPEC, DoorSpec } from '../../../shared/three/door-spec';
import type { SnapLook } from '../../../shared/three/door-engine';
import { PROJECTS } from '../site.data';
import { MEDIA } from '../site.media';

export interface RenderJob { key: string; spec: DoorSpec; look: SnapLook }

const FAMILY_COLOR: Record<DoorFamily, string> = {
  plain: 'white', engraved: 'beige', modern: 'lightgrey', decorative: 'oak', concealed: 'white', sliding: 'beige', luxury: 'walnut', glass: 'black',
};
const spec = (family: DoorFamily, colorId: string, extra: Partial<DoorSpec> = {}): DoorSpec => ({
  ...DEFAULT_SPEC, family, colorId, type: 'WPVC', frame: true, glassPanel: family === 'glass', ...extra,
});
const night = (look: SnapLook = {}): SnapLook => ({ night: true, ...look });

export const RENDER_JOBS: RenderJob[] = [
  // hero: wide, door pushed to one side so the headline has room
  { key: 'hero-1', spec: spec('modern', 'walnut', { widthCm: 100 }), look: night({ az: 0.3, el: 0.04, dist: 1.3, shift: -1.15, wallHex: 0x2a2723 }) },
  { key: 'hero-2', spec: spec('luxury', 'walnut', { widthCm: 110, heightCm: 240 }), look: night({ az: -0.28, el: 0.05, dist: 1.3, shift: 1.15, wallHex: 0x24211e }) },
  { key: 'hero-3', spec: spec('concealed', 'lightgrey', { heightCm: 240 }), look: night({ az: 0.2, el: 0.03, dist: 1.3, shift: -1.1, wallHex: 0x35322d }) },
  ...DOOR_FAMILIES.map((f): RenderJob => ({ key: 'family-' + f, spec: spec(f, FAMILY_COLOR[f]), look: night({ boost: f === 'sliding' ? 4 : 1, az: f === 'luxury' || f === 'glass' ? -0.3 : 0.28, el: 0.05, dist: 0.95, wallHex: 0x2c2925 }) })),
  { key: 'concealed-1', spec: spec('concealed', 'white'), look: night({ az: 0, el: 0.02, dist: 0.95, wallHex: 0x37342f }) },
  { key: 'concealed-2', spec: spec('concealed', 'beige', { widthCm: 110 }), look: night({ az: 0.2, el: 0.03, dist: 0.95, wallHex: 0x2c2925, open: 0.35 }) },
  { key: 'concealed-3', spec: spec('concealed', 'black'), look: night({ az: -0.22, el: 0.04, dist: 0.95, wallHex: 0x2a2825 }) },
  { key: 'feeling', spec: spec('engraved', 'black', { widthCm: 95 }), look: night({ az: 0.3, el: 0.05, dist: 1.0, wallHex: 0x34312c }) },
  { key: 'sector-villas', spec: spec('luxury', 'walnut'), look: night({ az: 0.42, el: 0.06, dist: 1.25, shift: -0.7, wallHex: 0x2f2b26 }) },
  { key: 'sector-hotels', spec: spec('modern', 'oak'), look: night({ az: -0.4, el: 0.05, dist: 1.25, shift: 0.7, wallHex: 0x2c2925 }) },
  { key: 'sector-clinics', spec: spec('glass', 'white', { widthCm: 100 }), look: night({ az: 0.3, el: 0.05, dist: 1.25, shift: -0.7, wallHex: 0x3a3a38 }) },
  { key: 'sector-offices', spec: spec('concealed', 'lightgrey'), look: night({ az: -0.3, el: 0.05, dist: 1.25, shift: 0.7, wallHex: 0x2e2e2c }) },
  ...PROJECTS.map((p): RenderJob => ({ key: 'project-' + p.id, spec: spec(shapeOf(p.family), shapeOf(p.family) === 'sliding' ? 'beige' : p.color), look: night({ boost: shapeOf(p.family) === 'sliding' ? 4 : 1, az: 0.25, el: 0.05, dist: 1.0, wallHex: 0x2c2925 }) })),
].map((j) => (MEDIA[j.key] ? j : (() => { throw new Error('missing media def ' + j.key); })()));
