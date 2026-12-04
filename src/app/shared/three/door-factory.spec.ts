import * as THREE from 'three';
import { DOOR_FAMILIES } from '../../domain/catalog/product';
import { DoorRig, createDoor, updateDoor } from './door-factory';
import { DEFAULT_SPEC, DoorSpec } from './door-spec';
import { DoorAssets } from './procedural-textures';

/** jsdom has no 2d canvas: provide just enough surface for the procedural textures */
const stubCanvas = (): void => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData: () => undefined,
    } as unknown as CanvasRenderingContext2D;
  } as never);
};

const bounds = (rig: DoorRig): THREE.Box3 => new THREE.Box3().setFromObject(rig.group);
const spec = (o: Partial<DoorSpec> = {}): DoorSpec => ({ ...DEFAULT_SPEC, ...o });

describe('door factory (geometry only, no WebGL)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.restoreAllMocks());

  it('builds every family with finite geometry in real-world metres', () => {
    const assets = new DoorAssets(1);
    for (const family of DOOR_FAMILIES) for (const opening of ['left', 'right'] as const) {
      const rig = createDoor(spec({ family, opening, frame: true, glassPanel: family === 'plain' }), { assets, quality: 'low' });
      const b = bounds(rig);
      expect(Number.isFinite(b.min.x) && Number.isFinite(b.max.y) && Number.isFinite(b.max.z)).toBe(true);
      expect(b.max.y).toBeGreaterThan(2.0); expect(b.max.y).toBeLessThan(2.6);
      expect(b.max.x - b.min.x).toBeGreaterThan(0.9);
      let meshes = 0;
      rig.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { meshes++; const p = (o as THREE.Mesh).geometry.getAttribute('position'); expect(p.count).toBeGreaterThan(0); expect(Number.isNaN(p.array[0])).toBe(false); } });
      expect(meshes).toBeGreaterThan(8);
      rig.dispose();
    }
    assets.dispose();
  });

  it('swings the leaf about the hinge edge (side follows spec.opening, up to ~100 deg)', () => {
    const assets = new DoorAssets(1);
    for (const opening of ['left', 'right'] as const) {
      const rig = createDoor(spec({ opening }), { assets, quality: 'low' });
      const sign = opening === 'left' ? -1 : 1;
      expect(rig.leafPivot.position.x).toBeCloseTo(sign * 0.45, 3);
      rig.setOpen(1, false);
      expect(Math.abs(rig.leafPivot.rotation.y)).toBeCloseTo((100 * Math.PI) / 180, 3);
      expect(Math.sign(rig.leafPivot.rotation.y)).toBe(sign);
      rig.setOpen(0, false);
      expect(rig.leafPivot.rotation.y).toBeCloseTo(0, 5);
      rig.dispose();
    }
    assets.dispose();
  });

  it('tweens size changes instead of popping, and jumps with reduced motion', () => {
    const assets = new DoorAssets(1);
    const rig = createDoor(spec(), { assets, quality: 'low' });
    updateDoor(rig, spec({ widthCm: 120, heightCm: 240 }));
    expect(rig.animating).toBe(true);
    rig.tick(100);
    const mid = rig.displaySpec.widthCm;
    expect(mid).toBeGreaterThan(90); expect(mid).toBeLessThan(120);
    for (let i = 0; i < 40; i++) rig.tick(16);
    expect(rig.displaySpec.widthCm).toBe(120); expect(rig.displaySpec.heightCm).toBe(240);
    expect(rig.animating).toBe(false);
    rig.dispose();

    const reduced = createDoor(spec(), { assets, quality: 'low', reducedMotion: () => true });
    updateDoor(reduced, spec({ widthCm: 130 }));
    expect(reduced.displaySpec.widthCm).toBe(130);
    expect(reduced.animating).toBe(false);
    reduced.dispose();
    assets.dispose();
  });

  it('rebuilds structure when accessories change and keeps clamping', () => {
    const assets = new DoorAssets(1);
    const rig = createDoor(spec(), { assets, quality: 'low' });
    const v = rig.version;
    updateDoor(rig, spec({ handle: false }), false);
    expect(rig.version).toBeGreaterThan(v);
    expect(rig.layout.handle).toBeNull();
    updateDoor(rig, spec({ widthCm: 999, heightCm: 5 }), false);
    expect(rig.displaySpec.widthCm).toBe(150); expect(rig.displaySpec.heightCm).toBe(180);
    rig.setColor('walnut', false);
    rig.tick(16);
    rig.dispose();
    assets.dispose();
  });
});
