import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The uploaded 3D model of a product (one GLB, Part 28): load it, recolour its tint material, fit it to the door size, free it.
 * Plain three, no Angular, so it can be tested on hand-built groups.
 */

/** three's Draco decoder, copied from node_modules/three/examples/jsm/libs/draco/gltf/ by angular.json: our own origin, no CDN */
export const DRACO_DECODER_PATH = '/three/draco/';

/** true when `url` stays on the page's own origin (relative, same host, a local `blob:`) or needs no request at all (`data:`) */
export const isOwnOriginUrl = (url: string, page: string = globalThis.location?.href ?? ''): boolean => {
  try {
    const u = new URL(url, page);
    return u.protocol === 'data:' || u.origin === new URL(page).origin;
  } catch {
    return false;
  }
};

/**
 * Loads a GLB (Draco, meshopt and quantized meshes included). Every request the loaders make, the model and the decoder files,
 * must stay on our own origin: anything else rejects. Rejects on any load or parse error.
 */
export const loadGlb = async (url: string): Promise<THREE.Group> => {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((u) => {
    if (!isOwnOriginUrl(u)) throw new Error(`[glb-model] blocked a request to another origin: ${u}`);
    return u;
  });
  const draco = new DRACOLoader(manager).setDecoderPath(DRACO_DECODER_PATH);
  try {
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader(manager).setDRACOLoader(draco).setMeshoptDecoder(MeshoptDecoder);
    return (await loader.loadAsync(url)).scene;
  } finally {
    // stops the decoder workers; every Draco mesh is decoded once the load settles
    draco.dispose();
  }
};

/** every distinct material in the model (a mesh may carry an array of them) */
export const materialsOf = (root: THREE.Object3D): THREE.Material[] => {
  const out = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) out.add(x);
  });
  return [...out];
};

/** the material names of the model, each once, in scene order (unnamed materials cannot be picked, so they are left out) */
export const materialNames = (root: THREE.Object3D): string[] => [...new Set(materialsOf(root).map((m) => m.name).filter((n) => n))];

/**
 * Sets `color` on every material called `materialName`; its `map` stays, so the texture (wood grain, panels) shows through the tint.
 * Returns false when no material has that name.
 */
export const applyTint = (root: THREE.Object3D, materialName: string, hex: string): boolean => {
  let found = false;
  for (const m of materialsOf(root)) {
    const color = (m as THREE.MeshStandardMaterial).color;
    if (m.name !== materialName || !color?.isColor) continue;
    color.set(hex);
    found = true;
  }
  return found;
};

/**
 * Scales the model (keeping its proportions) so its bounding box is `heightCm / 100` metres tall, stands it on the floor (y = 0)
 * and centres it on the door's axis (x = z = 0), where the generated door stands. Safe to call again when the size changes.
 * The model keeps its own width: `widthCm` does not stretch it. Throws when the model has no height to scale (nothing to show).
 */
export const fitToDoor = (root: THREE.Object3D, widthCm: number, heightCm: number): void => {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = box.max.y - box.min.y;
  if (box.isEmpty() || !(h > 0) || !Number.isFinite(h)) throw new Error(`[glb-model] the model has no size to fit a ${widthCm} x ${heightCm} cm door`);
  const k = heightCm / 100 / h;
  const centre = box.getCenter(new THREE.Vector3());
  root.scale.setScalar(k);
  root.position.set(-centre.x * k, -box.min.y * k, -centre.z * k);
  root.updateMatrixWorld(true);
};

/** frees the model's GPU resources (geometries, materials, textures) and takes it out of the scene */
export const disposeModel = (root: THREE.Object3D): void => {
  root.removeFromParent();
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  for (const m of materialsOf(root)) {
    for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
    m.dispose();
  }
  for (const t of textures) {
    t.dispose();
    // GLTFLoader decodes textures to ImageBitmaps, which are only released by close()
    const img: unknown = t.source.data;
    if (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap) img.close();
  }
};
