import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Pure builders for the "Gallery Walk" home world: a long charcoal corridor along -z with stone arches, fluted wall
 * panels, a coffered ceiling with linen light strips, niches (alcoves) holding the doors, fake light cones, dust and a
 * mashrabiya end wall. Everything static is merged / instanced so the whole shell costs ~10 draw calls.
 * No DOM access at import time (the specs import this module in node).
 */

// ---------------------------------------------------------------- layout (metres)
export const HALF = 2.1;
export const CEIL = 4.5;
export const Z_FRONT = 6;
/** the end wall (mashrabiya) with the final door */
export const Z_END = -80;
export const CHARCOAL = 0x1c1c1a;
export const LINEN = 0xf2ede4;

export type BayKind = 'niche' | 'flush' | 'glass';
export interface BayDef { id: string; z: number; side: -1 | 1; kind: BayKind }

/** alcove depth behind the wall line */
export const BAY_DEPTH: Record<BayKind, number> = { niche: 0.7, flush: 0.12, glass: 0.5 };
/** alcove mouth: width along z, height, floor-slab height (the door stands on it) */
export const MOUTH: Record<BayKind, { w: number; h: number; slab: number }> = {
  niche: { w: 1.6, h: 3.3, slab: 0.1 },
  flush: { w: 1.5, h: 2.8, slab: 0.02 },
  glass: { w: 2.4, h: 3.6, slab: 0.01 },
};

/** every alcove in the corridor, walking order (z strictly decreasing except same-z pairs, never used) */
export const BAYS: readonly BayDef[] = [
  { id: 'hero', z: -8, side: -1, kind: 'niche' },
  { id: 'f0', z: -15.5, side: 1, kind: 'niche' },
  { id: 'f1', z: -18.5, side: -1, kind: 'niche' },
  { id: 'f2', z: -21.5, side: 1, kind: 'niche' },
  { id: 'f3', z: -24.5, side: -1, kind: 'niche' },
  { id: 'f4', z: -27.5, side: 1, kind: 'niche' },
  { id: 'f5', z: -30.5, side: -1, kind: 'niche' },
  { id: 'f6', z: -33.5, side: 1, kind: 'niche' },
  { id: 'concealed', z: -38.5, side: 1, kind: 'flush' },
  { id: 'sectors', z: -43.5, side: -1, kind: 'niche' },
  { id: 'glass', z: -48, side: -1, kind: 'glass' },
  { id: 'climate', z: -50.5, side: -1, kind: 'niche' },
  { id: 'mood', z: -55, side: 1, kind: 'niche' },
  { id: 'path', z: -60.5, side: -1, kind: 'niche' },
  { id: 'p0', z: -65.5, side: 1, kind: 'niche' },
  { id: 'p1', z: -68.5, side: -1, kind: 'niche' },
  { id: 'p2', z: -71.5, side: 1, kind: 'niche' },
  { id: 'p3', z: -74.5, side: -1, kind: 'niche' },
];
/** the central plinth for the exploded anatomy beat */
export const PLINTH = { x: 0, z: -13.5, r: 1.05, h: 0.12 };

/** where a door of a bay stands (x of the door plane, y of the slab top) */
export const bayDoorPos = (b: BayDef): { x: number; y: number; z: number; yaw: number } => ({
  x: b.side * (HALF + BAY_DEPTH[b.kind]), y: MOUTH[b.kind].slab, z: b.z, yaw: -b.side * Math.PI / 2,
});

// ---------------------------------------------------------------- helpers
/** world-space planar UVs (0.5 uv per metre) so merged boxes share a tiling texture without stretching */
const planarUV = (g: THREE.BufferGeometry, scale = 0.5): THREE.BufferGeometry => {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u: number, v: number;
    if (ax >= ay && ax >= az) { u = p.getZ(i); v = p.getY(i); } else if (ay >= az) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
};
/** axis-aligned box from min/max corners */
const boxAt = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry | null => {
  if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return null;
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return planarUV(g);
};
/** box measured outwards from the corridor axis on side `s` (xa..xb are distances from the axis) */
const sideBox = (s: number, xa: number, xb: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry | null =>
  boxAt(Math.min(s * xa, s * xb), Math.max(s * xa, s * xb), y0, y1, z0, z1);
const merge = (list: (THREE.BufferGeometry | null)[]): THREE.BufferGeometry => {
  const geos = list.filter((g): g is THREE.BufferGeometry => !!g);
  const out = mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  if (!out) throw new Error('gallery: nothing to merge');
  return out;
};

/** the wall stretches between mouths, per side (z high -> low) */
export const wallRuns = (bays: readonly BayDef[]): { s: -1 | 1; hi: number; lo: number }[] => {
  const runs: { s: -1 | 1; hi: number; lo: number }[] = [];
  for (const s of [-1, 1] as const) {
    const mine = bays.filter((b) => b.side === s).sort((a, b) => b.z - a.z);
    let cursor = Z_FRONT;
    for (const b of mine) {
      const hw = MOUTH[b.kind].w / 2;
      if (cursor - (b.z + hw) > 0.01) runs.push({ s, hi: cursor, lo: b.z + hw });
      cursor = b.z - hw;
    }
    if (cursor - Z_END > 0.01) runs.push({ s, hi: cursor, lo: Z_END });
  }
  return runs;
};

/** walls, lintels, alcove returns + slabs, skirting, ceiling slab, long ceiling beams, window mullions: ONE geometry. Voids: ONE geometry. */
export const buildShell = (bays: readonly BayDef[]): { stone: THREE.BufferGeometry; voids: THREE.BufferGeometry } => {
  const stone: (THREE.BufferGeometry | null)[] = [];
  const voids: (THREE.BufferGeometry | null)[] = [];
  for (const r of wallRuns(bays)) {
    stone.push(sideBox(r.s, HALF, HALF + 0.3, 0, CEIL + 0.3, r.lo, r.hi));
    stone.push(sideBox(r.s, HALF - 0.05, HALF, 0, 0.14, r.lo, r.hi)); // skirting plinth
  }
  for (const b of bays) {
    const m = MOUTH[b.kind], D = BAY_DEPTH[b.kind], hi = b.z + m.w / 2, lo = b.z - m.w / 2, x1 = HALF + D + 0.2;
    stone.push(sideBox(b.side, HALF, HALF + D + 0.3, m.h, CEIL + 0.3, lo, hi));                 // lintel
    stone.push(sideBox(b.side, HALF + 0.3, x1, 0, m.h, hi, hi + 0.06), sideBox(b.side, HALF + 0.3, x1, 0, m.h, lo - 0.06, lo)); // returns
    if (m.slab > 0) stone.push(sideBox(b.side, HALF, x1, 0, m.slab, lo, hi));                  // niche plinth / alcove floor
    if (b.kind === 'glass') {
      // window mullions at the glass line
      const gx = HALF + 0.28, bar = 0.05;
      for (let k = 0; k <= 3; k++) { const z = lo + (m.w * k) / 3; stone.push(sideBox(b.side, gx, gx + 0.08, 0, m.h, z - bar / 2, z + bar / 2)); }
      stone.push(sideBox(b.side, gx, gx + 0.08, 1.2 - bar / 2, 1.2 + bar / 2, lo, hi), sideBox(b.side, gx, gx + 0.08, m.h - bar, m.h, lo, hi));
    } else {
      voids.push(sideBox(b.side, x1, x1 + 0.02, 0, m.h, lo, hi));
    }
  }
  // ceiling slab, entrance wall, two long beams under the ceiling
  stone.push(boxAt(-HALF - 0.3, HALF + 0.3, CEIL, CEIL + 0.3, Z_END, Z_FRONT + 0.3));
  stone.push(boxAt(-HALF - 0.3, HALF + 0.3, 0, CEIL + 0.3, Z_FRONT, Z_FRONT + 0.3));
  for (const s of [-1, 1]) stone.push(sideBox(s, HALF - 0.52, HALF - 0.36, CEIL - 0.14, CEIL, Z_END, Z_FRONT));
  return { stone: merge(stone), voids: merge(voids) };
};

/** z of the arch ribs: every ~5 m, nudged out of the way of alcove mouths and away from the end wall */
export const archZs = (bays: readonly BayDef[]): number[] => {
  const out: number[] = [];
  for (let z = 0; z > Z_END + 3; z -= 5) {
    let zz = z;
    for (let guard = 0; guard < 8 && bays.some((b) => Math.abs(b.z - zz) < MOUTH[b.kind].w / 2 + 0.4); guard++) zz -= 0.9;
    out.push(zz);
  }
  return out;
};

/** a stone rib: corridor cross-section with an elliptical arched opening (ExtrudeGeometry, hole path) */
export const buildArchGeometry = (): THREE.ExtrudeGeometry => {
  const outer = new THREE.Shape();
  const ox = HALF + 0.02;
  outer.moveTo(-ox, -0.1); outer.lineTo(ox, -0.1); outer.lineTo(ox, CEIL + 0.05); outer.lineTo(-ox, CEIL + 0.05); outer.closePath();
  const a = 1.86, spring = 2.55, rise = 1.55;
  const hole = new THREE.Path();
  hole.moveTo(-a, -0.03); hole.lineTo(a, -0.03); hole.lineTo(a, spring);
  hole.absellipse(0, spring, a, rise, 0, Math.PI, false);
  hole.closePath();
  outer.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(outer, { depth: 0.32, bevelEnabled: false, curveSegments: 20, steps: 1 });
  g.translate(0, 0, -0.16);
  return g;
};

export const makeInstanced = (geo: THREE.BufferGeometry, mat: THREE.Material, places: readonly (readonly [number, number, number])[]): THREE.InstancedMesh => {
  const m = new THREE.InstancedMesh(geo, mat, Math.max(1, places.length));
  const o = new THREE.Object3D();
  places.forEach((p, i) => { o.position.set(p[0], p[1], p[2]); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.count = places.length;
  m.instanceMatrix.needsUpdate = true;
  return m;
};

/** fluted wall panel fins: thin vertical boxes along every wall run (placements for one InstancedMesh) */
export const finPlaces = (bays: readonly BayDef[], pitch = 0.32): [number, number, number][] => {
  const out: [number, number, number][] = [];
  for (const r of wallRuns(bays)) {
    for (let z = r.hi - 0.2; z > r.lo + 0.15; z -= pitch) out.push([r.s * (HALF - 0.03), 2.05, z]);
  }
  return out;
};
/** coffer beams across the ceiling every 2.5 m, and the linen strips between them */
export const ceilingPlaces = (): { beams: [number, number, number][]; strips: [number, number, number][] } => {
  const beams: [number, number, number][] = [], strips: [number, number, number][] = [];
  for (let z = Z_FRONT - 1; z > Z_END + 0.5; z -= 2.5) {
    beams.push([0, CEIL - 0.07, z]);
    if (z - 1.25 > Z_END + 0.5) for (const x of [-1.05, 1.05]) strips.push([x, CEIL - 0.012, z - 1.25]);
  }
  return { beams, strips };
};

// ---------------------------------------------------------------- light cones
export interface ConeDef { x: number; y: number; z: number; r: number; h: number }
/** one cone per bay (apex at the alcove ceiling) + one over the plinth */
export const coneDefs = (bays: readonly BayDef[]): ConeDef[] => {
  const out: ConeDef[] = bays.filter((b) => b.kind !== 'glass').map((b) => ({
    x: b.side * (HALF + BAY_DEPTH[b.kind] * 0.55), y: MOUTH[b.kind].h - 0.05, z: b.z, r: 1.05, h: MOUTH[b.kind].h - 0.05,
  }));
  out.push({ x: PLINTH.x, y: CEIL - 0.2, z: PLINTH.z, r: 1.5, h: CEIL - 0.2 });
  return out;
};

const FOG_VS = /* glsl */`
  #ifdef USE_FOG
    varying float vFogDepth;
  #endif`;

/** all cones in one instanced draw: additive, fresnel-faded, brighter towards the apex; per-instance glow */
export const makeCones = (defs: readonly ConeDef[]): { mesh: THREE.InstancedMesh; glow: THREE.InstancedBufferAttribute; material: THREE.ShaderMaterial } => {
  const geo = new THREE.ConeGeometry(1, 1, 28, 1, true);
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(defs.length).fill(0.3), 1);
  glow.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aGlow', glow);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib['fog'], { uColor: { value: new THREE.Color(LINEN) }, uOpacity: { value: 0.26 } }]),
    vertexShader: /* glsl */`
      attribute float aGlow;
      varying float vG; varying float vF; varying float vH;
      ${FOG_VS}
      void main() {
        vec4 lp = vec4(position, 1.0); vec3 ln = normal;
        #ifdef USE_INSTANCING
          lp = instanceMatrix * lp; ln = mat3(instanceMatrix) * ln;
        #endif
        vec4 mvPosition = modelViewMatrix * lp;
        vec3 n = normalize(normalMatrix * ln);
        vF = pow(abs(dot(n, normalize(-mvPosition.xyz))), 1.4);
        vH = position.y + 0.5; vG = aGlow;
        gl_Position = projectionMatrix * mvPosition;
        #ifdef USE_FOG
          vFogDepth = -mvPosition.z;
        #endif
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uOpacity;
      varying float vG; varying float vF; varying float vH;
      #ifdef USE_FOG
        uniform float fogNear; uniform float fogFar; varying float vFogDepth;
      #endif
      void main() {
        float a = uOpacity * vG * vF * (0.12 + 0.88 * pow(vH, 1.3));
        #ifdef USE_FOG
          a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, material, defs.length);
  const o = new THREE.Object3D();
  defs.forEach((d, i) => { o.position.set(d.x, d.y - d.h / 2, d.z); o.scale.set(d.r, d.h, d.r); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return { mesh, glow, material };
};

// ---------------------------------------------------------------- dust
export interface Dust { points: THREE.Points; material: THREE.ShaderMaterial; setGlow: (i: number, v: number) => void; setScale: (px: number) => void }

/** dust motes scattered inside the cones only (so they read as light-catching particles); glow follows the cone */
export const makeDust = (count: number, defs: readonly ConeDef[]): Dust => {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count), cone = new Float32Array(count), size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const c = Math.floor(Math.random() * defs.length), d = defs[c];
    const t = 0.15 + Math.random() * 0.85;                   // 0 apex .. 1 base
    const rr = d.r * t * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
    pos[i * 3] = d.x + Math.cos(a) * rr; pos[i * 3 + 1] = Math.max(0.12, d.y - t * d.h); pos[i * 3 + 2] = d.z + Math.sin(a) * rr;
    seed[i] = Math.random(); cone[i] = c; size[i] = 0.009 + Math.random() * 0.016;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aCone', new THREE.BufferAttribute(cone, 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const N = Math.max(1, defs.length);
  const glow = new Float32Array(N).fill(0.3);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib['fog'], {
      uTime: { value: 0 }, uPx: { value: 800 }, uColor: { value: new THREE.Color(LINEN) }, uGlow: { value: glow },
    }]),
    vertexShader: /* glsl */`
      attribute float aSeed; attribute float aCone; attribute float aSize;
      uniform float uTime; uniform float uPx; uniform float uGlow[${N}];
      varying float vA;
      ${FOG_VS}
      void main() {
        vec3 p = position; float t = uTime * 0.12;
        p.x += sin(t * 1.3 + aSeed * 40.0) * 0.10; p.y += sin(t + aSeed * 17.0) * 0.12; p.z += cos(t * 0.9 + aSeed * 31.0) * 0.10;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = max(1.0, aSize * uPx / -mvPosition.z);
        gl_Position = projectionMatrix * mvPosition;
        vA = uGlow[int(aCone + 0.5)] * (0.55 + 0.45 * sin(t * 3.0 + aSeed * 90.0));
        #ifdef USE_FOG
          vFogDepth = -mvPosition.z;
        #endif
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      #ifdef USE_FOG
        uniform float fogNear; uniform float fogFar; varying float vFogDepth;
      #endif
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, r); a *= a;
        a *= vA * 1.0;
        #ifdef USE_FOG
          a *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        gl_FragColor = vec4(uColor, a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = 3;
  return {
    points, material,
    setGlow: (i, v) => { if (i >= 0 && i < N) glow[i] = v; },
    setScale: (px) => { (material.uniforms['uPx'] as { value: number }).value = px; },
  };
};

// ---------------------------------------------------------------- mashrabiya end wall
/** alphaMap: white = lattice wood, black = see-through; a clear door-shaped opening + solid frame and transom */
export const makeMashrabiyaTexture = (size = 1024, wallW = 2 * HALF, wallH = CEIL, doorW = 1.3, doorH = 2.4): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
  g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  const cell = size / 16;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
    const x = i * cell, y = j * cell, cx = x + cell / 2, cy = y + cell / 2;
    g.lineWidth = 11; g.strokeRect(x + 3, y + 3, cell - 6, cell - 6);
    g.lineWidth = 8; g.beginPath();
    g.moveTo(cx, y + 9); g.lineTo(x + cell - 9, cy); g.lineTo(cx, y + cell - 9); g.lineTo(x + 9, cy); g.closePath(); g.stroke();
    g.beginPath(); g.arc(cx, cy, 13, 0, Math.PI * 2); g.fill();
  }
  // solid frame
  g.fillRect(0, 0, size, size * 0.5); g.fillRect(0, size - 40, size, 40); g.fillRect(0, 0, 40, size); g.fillRect(size - 40, 0, 40, size);
  // door opening + transom bar
  const dw = (doorW / wallW) * size, dh = (doorH / wallH) * size, x0 = (size - dw) / 2, y0 = size - dh;
  g.fillStyle = '#000'; g.fillRect(x0, y0, dw, dh);
  g.fillStyle = '#fff'; g.fillRect(x0 - 26, y0 - 34, dw + 52, 34);
  g.fillRect(x0 - 26, y0 - 34, 26, dh + 34); g.fillRect(x0 + dw, y0 - 34, 26, dh + 34);
  g.fillStyle = '#000'; g.fillRect(x0, y0, dw, dh);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
};

/** soft radial gradient (centre -> edge colour stops) as a texture */
export const radialTexture = (stops: [number, string][]): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
