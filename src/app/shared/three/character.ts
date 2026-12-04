import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * The Gulf character (public/models/gulf-character.glb, 1.78 m, faces +z, static mesh — no skeleton).
 * We make it walk procedurally: on load, each mesh is split by triangle into body / arms / feet groups that hang
 * from shoulder and ankle pivots, so the arms can swing and reach and the sandals can step. The long thobe hides
 * the legs, so stepping feet + body bob + arm swing read as a natural walk.
 */
export const CHARACTER_URL = 'models/gulf-character.glb';

type Region = 'body' | 'armL' | 'armR' | 'footL' | 'footR';
const SHOULDER = { y: 1.42, x: 0.2 };
const ANKLE = { y: 0.1, x: 0.09, z: 0.03 };

/** a plain float32 copy of any (quantized / normalized / interleaved) attribute — getX/Y/Z de-normalize */
export const toFloat32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): THREE.BufferAttribute => {
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out[i * a.itemSize + c] = a.getComponent(i, c);
  return new THREE.BufferAttribute(out, a.itemSize);
};

const regionOf = (cx: number, cy: number): Region => {
  if (cy < 0.16) return cx < 0 ? 'footL' : 'footR';
  if (cy > 0.72 && cy < 1.46 && Math.abs(cx) > 0.205) return cx < 0 ? 'armL' : 'armR';
  return 'body';
};

/** one point of a walk: where, which way, how far along the walk cycle */
export interface CharacterPose {
  x: number; z: number;
  /** yaw in radians; 0 = facing +z (towards the viewer) */
  heading: number;
  /** distance walked so far (drives the step cycle) */
  stride: number;
  /** 0 = standing, 1 = full walking motion */
  moving: number;
  /** 0..1: right hand reaches forward to the handle */
  reach: number;
  /** which hand reaches: +1 = the character's +x hand, -1 = the -x hand */
  hand?: 1 | -1;
}

export class GulfCharacter {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly pivots: Record<Exclude<Region, 'body'>, THREE.Group> = {
    armL: new THREE.Group(), armR: new THREE.Group(), footL: new THREE.Group(), footR: new THREE.Group(),
  };
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mats = new Set<THREE.Material>();
  private readonly textures = new Set<THREE.Texture>();

  private constructor(scene: THREE.Object3D) {
    this.root.name = 'gulf-character';
    this.root.add(this.body);
    this.pivots.armL.position.set(-SHOULDER.x, SHOULDER.y, 0);
    this.pivots.armR.position.set(SHOULDER.x, SHOULDER.y, 0);
    this.pivots.footL.position.set(-ANKLE.x, ANKLE.y, ANKLE.z);
    this.pivots.footR.position.set(ANKLE.x, ANKLE.y, ANKLE.z);
    for (const p of Object.values(this.pivots)) this.body.add(p);

    scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    for (const m of meshes) this.split(m);
  }

  static async load(url = CHARACTER_URL): Promise<GulfCharacter> {
    // the GLB is meshopt-compressed (tools/optimize-models.mjs)
    const loader = new GLTFLoader();
    const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
    loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(url);
    return new GulfCharacter(gltf.scene);
  }

  /** split one source mesh into region meshes that share its vertex buffers (only the index differs) */
  private split(src: THREE.Mesh): void {
    const g = src.geometry.clone();
    // the GLB is quantized (KHR_mesh_quantization: normalized int16 positions / int8 normals scaled by the node transform).
    // Baking the world matrix into such an attribute would clamp metres to ±1 (head/shoulders flattened) — go float first.
    for (const name of ['position', 'normal'] as const) {
      const a = g.getAttribute(name);
      if (a) g.setAttribute(name, toFloat32(a));
    }
    g.applyMatrix4(src.matrixWorld);
    const pos = g.getAttribute('position');
    const index = g.index ? Array.from(g.index.array) : Array.from({ length: pos.count }, (_, i) => i);
    const buckets: Record<Region, number[]> = { body: [], armL: [], armR: [], footL: [], footR: [] };
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, cy = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      buckets[regionOf(cx, cy)].push(a, b, c);
    }
    const mat = src.material as THREE.Material;
    this.mats.add(mat);
    for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) this.textures.add(v as THREE.Texture);
    this.geos.push(g);
    for (const [region, idx] of Object.entries(buckets) as [Region, number[]][]) {
      if (!idx.length) continue;
      const part = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) part.setAttribute(name, attr);
      part.setIndex(idx);
      part.computeBoundingSphere();
      this.geos.push(part);
      const mesh = new THREE.Mesh(part, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      if (region === 'body') this.body.add(mesh);
      else { const p = this.pivots[region]; mesh.position.copy(p.position).multiplyScalar(-1); p.add(mesh); }
    }
  }

  /** place and animate (pure function of the pose, so scrubbing/scrolling backwards is exact) */
  pose(p: CharacterPose): void {
    this.root.position.set(p.x, 0, p.z);
    this.root.rotation.y = p.heading;
    const m = Math.max(0, Math.min(1, p.moving));
    const phi = (p.stride / 1.25) * Math.PI * 2; // one full gait cycle per 1.25 m
    const s = Math.sin(phi);
    // body: bob twice per cycle, slight roll
    this.body.position.y = (Math.abs(Math.cos(phi)) * 0.022 - 0.011) * m;
    this.body.rotation.z = 0.02 * s * m;
    this.body.rotation.x = 0.03 * m; // a little forward lean while walking
    // feet step under the thobe (one forward while the other goes back, lifted on the swing)
    const fL = this.pivots.footL, fR = this.pivots.footR;
    fL.position.z = ANKLE.z + 0.14 * s * m; fL.position.y = ANKLE.y + Math.max(0, Math.cos(phi)) * 0.035 * m;
    fR.position.z = ANKLE.z - 0.14 * s * m; fR.position.y = ANKLE.y + Math.max(0, -Math.cos(phi)) * 0.035 * m;
    fL.rotation.x = -0.25 * Math.max(0, Math.cos(phi)) * m; fR.rotation.x = -0.25 * Math.max(0, -Math.cos(phi)) * m;
    // arms swing opposite to the feet; the reaching hand lifts towards the handle
    const reach = Math.max(0, Math.min(1, p.reach));
    const hand = p.hand ?? 1;
    const swingL = -0.24 * s * m, swingR = 0.24 * s * m;
    const reachRot = -1.05 * reach; // forward and up
    this.pivots.armL.rotation.set(hand === -1 ? swingL * (1 - reach) + reachRot : swingL, 0, hand === -1 ? -0.12 * reach : 0);
    this.pivots.armR.rotation.set(hand === 1 ? swingR * (1 - reach) + reachRot : swingR, 0, hand === 1 ? 0.12 * reach : 0);
  }

  set visible(v: boolean) { this.root.visible = v; }

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/** a polyline path walked at constant speed; `at(s)` gives position + heading at distance s (pure) */
export class WalkPath {
  readonly length: number;
  private readonly seg: number[] = [];
  constructor(private readonly pts: readonly [number, number][]) {
    let L = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); this.seg.push(d); L += d; }
    this.length = L;
  }
  /** heading from a short look-behind/look-ahead window, so corners turn smoothly instead of snapping */
  headingAt(s: number, win = 0.22): number {
    const a = this.at(s - win), b = this.at(s + win);
    return Math.hypot(b.x - a.x, b.z - a.z) < 1e-4 ? this.at(s).heading : Math.atan2(b.x - a.x, b.z - a.z);
  }
  at(s: number): { x: number; z: number; heading: number } {
    let d = Math.max(0, Math.min(this.length, s));
    for (let i = 0; i < this.seg.length; i++) {
      const L = this.seg[i];
      if (d <= L || i === this.seg.length - 1) {
        const k = L > 0 ? Math.min(1, d / L) : 0;
        const [x0, z0] = this.pts[i], [x1, z1] = this.pts[i + 1];
        return { x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, heading: Math.atan2(x1 - x0, z1 - z0) };
      }
      d -= L;
    }
    const [x, z] = this.pts[this.pts.length - 1];
    return { x, z, heading: 0 };
  }
}
