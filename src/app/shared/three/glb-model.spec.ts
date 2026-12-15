import * as THREE from 'three';
import { applyTint, disposeModel, fitToDoor, isOwnOriginUrl, materialNames } from './glb-model';

/** a hand-built "uploaded model": a leaf with a textured `leaf` material, a handle in `metal`, a second leaf mesh sharing the name */
const buildModel = () => {
  const map = new THREE.Texture();
  const leaf = new THREE.MeshStandardMaterial({ name: 'leaf', color: 0xffffff, map });
  const leafBack = new THREE.MeshStandardMaterial({ name: 'leaf', color: 0xeeeeee });
  const metal = new THREE.MeshStandardMaterial({ name: 'metal', color: 0xc4c7cb });
  const unnamed = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const root = new THREE.Group();
  const leafMesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.04), leaf);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 0.05), [metal, unnamed]);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2, 0.01), leafBack);
  const inner = new THREE.Group();
  inner.add(back, handle);
  root.add(leafMesh, inner);
  return { root, map, leaf, leafBack, metal, unnamed };
};

const height = (o: THREE.Object3D): number => { const b = new THREE.Box3().setFromObject(o); return b.max.y - b.min.y; };

describe('uploaded GLB helpers (plain THREE objects, no loader)', () => {
  it('applyTint recolours every material with that name, keeps its map and leaves the others alone', () => {
    const { root, map, leaf, leafBack, metal, unnamed } = buildModel();
    expect(applyTint(root, 'leaf', '#6b4a32')).toBe(true);
    expect(leaf.color.getHexString()).toBe('6b4a32');
    expect(leafBack.color.getHexString()).toBe('6b4a32');
    expect(leaf.map).toBe(map);
    expect(metal.color.getHexString()).toBe('c4c7cb');
    expect(unnamed.color.getHexString()).toBe('111111');
  });

  it('applyTint returns false and changes nothing when no material has that name', () => {
    const { root, leaf, metal } = buildModel();
    expect(applyTint(root, 'frame', '#24211f')).toBe(false);
    expect(leaf.color.getHexString()).toBe('ffffff');
    expect(metal.color.getHexString()).toBe('c4c7cb');
  });

  it('materialNames lists each name once, in scene order, without unnamed materials', () => {
    expect(materialNames(buildModel().root)).toEqual(['leaf', 'metal']);
  });

  it('fitToDoor scales the model to the door height and stands it on the floor, centred', () => {
    const { root } = buildModel();
    root.position.set(3, 5, -2);
    fitToDoor(root, 90, 210);
    const b = new THREE.Box3().setFromObject(root);
    expect(b.max.y - b.min.y).toBeCloseTo(2.1, 6);
    expect(b.min.y).toBeCloseTo(0, 6);
    expect((b.min.x + b.max.x) / 2).toBeCloseTo(0, 6);
    expect((b.min.z + b.max.z) / 2).toBeCloseTo(0, 6);
    // proportions are kept (the 0.9 x 2 leaf stays 0.9 / 2 as wide as tall)
    expect((b.max.x - b.min.x) / (b.max.y - b.min.y)).toBeCloseTo(0.9 / 2, 6);
  });

  it('fitToDoor can run again for a new height (it does not compound the previous scale)', () => {
    const { root } = buildModel();
    fitToDoor(root, 90, 210);
    fitToDoor(root, 90, 240);
    expect(height(root)).toBeCloseTo(2.4, 6);
  });

  it('fitToDoor throws for a model with nothing to show (the viewer then keeps the generated door)', () => {
    expect(() => fitToDoor(new THREE.Group(), 90, 210)).toThrow();
  });

  it('disposeModel frees the geometries, materials and textures and detaches the model', () => {
    const { root, map, leaf, metal } = buildModel();
    const scene = new THREE.Scene();
    scene.add(root);
    const geos: THREE.BufferGeometry[] = [];
    root.traverse((o) => { if ((o as THREE.Mesh).isMesh) geos.push((o as THREE.Mesh).geometry); });
    const spies = [...geos, leaf, metal, map].map((x) => vi.spyOn(x, 'dispose'));
    disposeModel(root);
    for (const s of spies) expect(s).toHaveBeenCalled();
    expect(root.parent).toBeNull();
  });

  it('isOwnOriginUrl only lets the loader fetch from our own origin (relative, same host, local blob:, data:)', () => {
    const page = 'https://rawaq.example/doors/oak';
    expect(isOwnOriginUrl('/api/v1/public/media/m1/0a1b2c3d/model.glb', page)).toBe(true);
    expect(isOwnOriginUrl('https://rawaq.example/three/draco/draco_decoder.wasm', page)).toBe(true);
    expect(isOwnOriginUrl('blob:https://rawaq.example/5f0c', page)).toBe(true);
    expect(isOwnOriginUrl('data:application/octet-stream;base64,AAAA', page)).toBe(true);
    expect(isOwnOriginUrl('https://cdn.example/draco_decoder.wasm', page)).toBe(false);
    expect(isOwnOriginUrl('//cdn.example/tex.png', page)).toBe(false);
    expect(isOwnOriginUrl('blob:https://evil.example/5f0c', page)).toBe(false);
    expect(isOwnOriginUrl('http://rawaq.example/model.glb', page)).toBe(false);
  });
});
