import * as THREE from 'three';
import { fbm, vnoise } from './procedural-textures';

/**
 * Generated (no download) textures for the "installed in a room" still: a parquet floor and a painted plaster wall.
 * Generated once per page and cached: the canvases are a few hundred kB of pixels, built in well under a frame budget each.
 */

const hash = (n: number): number => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

const tex = (c: HTMLCanvasElement, srgb: boolean, aniso: number): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
};

export interface FloorSet { map: THREE.CanvasTexture; rough: THREE.CanvasTexture; bump: THREE.CanvasTexture; tileM: number }

/** oak parquet: 6 planks across a 1.2 m tile, staggered joints, per-plank tone, grain and soft bevel seams */
const makeFloor = (aniso: number): FloorSet => {
  const S = 512, planks = 6, tileM = 1.2;
  const col = document.createElement('canvas'), rgh = document.createElement('canvas'), bmp = document.createElement('canvas');
  for (const c of [col, rgh, bmp]) { c.width = c.height = S; }
  const cc = col.getContext('2d')!, rc = rgh.getContext('2d')!, bc = bmp.getContext('2d')!;
  const ci = cc.createImageData(S, S), ri = rc.createImageData(S, S), bi = bc.createImageData(S, S);
  const pw = S / planks;
  for (let x = 0; x < S; x++) {
    const p = Math.floor(x / pw), lx = (x % pw) / pw;
    // two joints per plank column per tile, staggered
    const j1 = hash(p * 3.1 + 0.7) * 0.5, j2 = j1 + 0.5;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      const seg = v < j1 ? 0 : v < j2 ? 1 : 2;
      const id = p * 7 + (seg === 2 ? 0 : seg) * 13;
      const tone = 0.86 + 0.2 * hash(id + 1.3);
      const warm = hash(id + 9.1) * 0.06;
      const u = x / S;
      const grainLine = Math.abs(Math.sin((lx * 9 + fbm(u * 3, v * 0.6, 3, 1, 3 + p, 3) * 2.2 + hash(id) * 6) * Math.PI));
      const streak = vnoise(u * 180, v * 4, 180, 4, 17 + p);
      const knot = fbm(u * 6, v * 3, 6, 3, 91, 2);
      let lum = tone * (0.8 + 0.12 * Math.pow(grainLine, 0.7) + 0.08 * streak) * (0.95 + 0.1 * knot);
      // seams: long side between planks, short side at the joints
      const dx = Math.min(lx, 1 - lx) * pw, dy = Math.min(Math.abs(v - j1), Math.abs(v - j2), v, 1 - v) * S;
      const seam = Math.min(dx, dy);
      const edge = seam < 1 ? 0.45 : seam < 2.2 ? 0.8 : 1;
      lum *= edge;
      const i = (y * S + x) * 4;
      // natural oak base (#a88a6c-ish, not orange) scaled by luminance
      ci.data[i] = Math.min(255, 168 * lum * (1 + warm)); ci.data[i + 1] = Math.min(255, 138 * lum); ci.data[i + 2] = Math.min(255, 108 * lum * (1 - warm)); ci.data[i + 3] = 255;
      const r = Math.min(255, (0.55 + 0.3 * streak + (edge < 1 ? 0.15 : 0)) * 255);
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = r; ri.data[i + 3] = 255;
      const b = Math.min(255, (edge < 1 ? 0.2 : 0.75 + 0.25 * grainLine) * 255);
      bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = b; bi.data[i + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0); rc.putImageData(ri, 0, 0); bc.putImageData(bi, 0, 0);
  return { map: tex(col, true, aniso), rough: tex(rgh, false, aniso), bump: tex(bmp, false, aniso), tileM };
};

export interface PlasterSet { tone: THREE.CanvasTexture; bump: THREE.CanvasTexture; tileM: number }

/** painted plaster: a near-white tone map (large soft clouds, multiplied by the paint colour) + a fine orange-peel bump */
const makePlaster = (aniso: number): PlasterSet => {
  const S = 256, tileM = 1.6;
  const t = document.createElement('canvas'), b = document.createElement('canvas');
  t.width = t.height = b.width = b.height = S;
  const tc = t.getContext('2d')!, bc = b.getContext('2d')!;
  const ti = tc.createImageData(S, S), bi = bc.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4;
    const cloud = fbm(u * 3, v * 3, 3, 3, 5, 4);
    const tone = Math.round((0.955 + 0.045 * cloud) * 255);
    ti.data[i] = ti.data[i + 1] = ti.data[i + 2] = tone; ti.data[i + 3] = 255;
    const peel = 0.6 * vnoise(u * 96, v * 96, 96, 96, 7) + 0.4 * vnoise(u * 40, v * 40, 40, 40, 13);
    const bb = Math.round(peel * 255);
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = bb; bi.data[i + 3] = 255;
  }
  tc.putImageData(ti, 0, 0); bc.putImageData(bi, 0, 0);
  return { tone: tex(t, true, aniso), bump: tex(b, false, aniso), tileM };
};

/** a soft dark band (bottom opaque → top clear): ambient occlusion where the wall meets the floor */
export const makeAoStrip = (): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.42)'); g.addColorStop(0.35, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
};

let floorCache: FloorSet | null = null;
let plasterCache: PlasterSet | null = null;
let users = 0;

/** shared across room engines on the page (textures are re-uploaded per renderer by three) */
export const acquireRoomTextures = (aniso: number): { floor: FloorSet; plaster: PlasterSet } => {
  users++;
  floorCache ??= makeFloor(aniso);
  plasterCache ??= makePlaster(aniso);
  return { floor: floorCache, plaster: plasterCache };
};
export const releaseRoomTextures = (): void => {
  if (--users > 0) return;
  users = 0;
  if (floorCache) { floorCache.map.dispose(); floorCache.rough.dispose(); floorCache.bump.dispose(); floorCache = null; }
  if (plasterCache) { plasterCache.tone.dispose(); plasterCache.bump.dispose(); plasterCache = null; }
};
