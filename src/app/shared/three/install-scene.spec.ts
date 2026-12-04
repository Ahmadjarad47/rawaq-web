import * as THREE from 'three';
import { DoorRig, createDoor, updateDoor } from './door-factory';
import { DEFAULT_SPEC, DoorSpec } from './door-spec';
import { InstallScene } from './install-scene';
import { INSTALL_STEPS, InstallSim, stepStart } from './install-sim';
import { DoorAssets } from './procedural-textures';
import type { Stage } from './scene-kit';

/** jsdom has no 2d canvas: a permissive stub context is enough to run the scene logic */
const stubCanvas = (): void => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function () {
    const base: Record<string, unknown> = {
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      createLinearGradient: () => ({ addColorStop: () => undefined }),
    };
    return new Proxy(base, { get: (t, k) => (k in t ? t[k as string] : () => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
  } as never);
};

const fakeStage = (): Stage => ({
  wall: null, dark: false, scene: new THREE.Scene(), contact: { visible: true },
  wallMats: { plaster: new THREE.MeshStandardMaterial(), raw: new THREE.MeshStandardMaterial() },
} as unknown as Stage);

const visible = (o: THREE.Object3D): boolean => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

describe('install scene (state is a pure function of time)', () => {
  beforeEach(stubCanvas);
  afterEach(() => vi.restoreAllMocks());

  const setup = (o: Partial<DoorSpec> = {}): { rig: DoorRig; sim: InstallSim; scene: InstallScene; assets: DoorAssets } => {
    const assets = new DoorAssets(1);
    const rig = createDoor({ ...DEFAULT_SPEC, frame: true, ...o }, { assets, quality: 'low' });
    const sim = new InstallSim();
    const scene = new InstallScene(fakeStage(), rig, sim);
    scene.enter();
    return { rig, sim, scene, assets };
  };

  it('reveals the door part by part and ends with a closed, complete door', () => {
    const { rig, sim, scene, assets } = setup();
    scene.applyAt(0);
    expect(visible(rig.frameGroup)).toBe(false); expect(visible(rig.leafCarrier)).toBe(false);
    scene.applyAt(stepStart(2) + 4000);
    expect(visible(rig.frameGroup)).toBe(true); expect(rig.frameGroup.position.z).toBeCloseTo(0, 3);
    scene.applyAt(stepStart(3) + 100);
    expect(visible(rig.leafCarrier)).toBe(true); expect(rig.leafCarrier.position.z).toBeGreaterThan(0.5);
    expect(visible(rig.hardware)).toBe(false);
    scene.applyAt(stepStart(4) + 100);
    expect(visible(rig.hardware)).toBe(true);
    scene.applyAt(stepStart(6) + 0.6 * INSTALL_STEPS[6].durationMs);
    expect(rig.open).toBeGreaterThan(0.5);
    scene.applyAt(sim.total);
    expect(rig.open).toBeCloseTo(0, 5);
    expect(rig.leafCarrier.position.length()).toBeCloseTo(0, 3);
    expect(rig.architraveGroup.position.z).toBeCloseTo(0, 5);
    // scrubbing backwards restores the earlier state
    scene.applyAt(0);
    expect(visible(rig.frameGroup)).toBe(false);
    scene.dispose(); rig.dispose(); assets.dispose();
  });

  it('works for sliding doors and cleans up after exit', () => {
    const { rig, scene, assets } = setup({ family: 'sliding' });
    for (let t = 0; t <= 31300; t += 700) scene.applyAt(t);
    scene.exit();
    expect(visible(rig.frameGroup)).toBe(true); expect(visible(rig.hardware)).toBe(true);
    updateDoor(rig, { ...DEFAULT_SPEC }, false);
    scene.dispose(); rig.dispose(); assets.dispose();
  });
});
