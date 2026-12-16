import * as THREE from 'three';

/** Procedural canvas textures (no external assets). Luminance maps are tinted by the material colour. */
export type FinishKind = 'wood' | 'pvc';
export const finishOf = (colorId: string): FinishKind => (['walnut', 'oak', 'beige'].includes(colorId) ? 'wood' : 'pvc');

// ------------------------------------------------------------------ tileable value noise
const hash2 = (x: number, y: number, s: number): number => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const smooth = (t: number): number => t * t * (3 - 2 * t);

/** value noise that repeats every px/py lattice cells (px, py integers) */
export const vnoise = (x: number, y: number, px: number, py: number, seed: number): number => {
  const xi = Math.floor(x), yi = Math.floor(y);
  const sx = smooth(x - xi), sy = smooth(y - yi);
  const x0 = ((xi % px) + px) % px, x1 = (x0 + 1) % px;
  const y0 = ((yi % py) + py) % py, y1 = (y0 + 1) % py;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
};
export const fbm = (x: number, y: number, px: number, py: number, seed: number, oct = 4): number => {
  let amp = 0.5, f = 1, sum = 0, norm = 0;
  for (let o = 0; o < oct; o++) { sum += amp * vnoise(x * f, y * f, px * f, py * f, seed + o * 17); norm += amp; f *= 2; amp *= 0.5; }
  return sum / norm;
};

export interface TextureSet { map: THREE.CanvasTexture; bump: THREE.CanvasTexture; rough: THREE.CanvasTexture }

const canvasFrom = (data: Float32Array, w: number, h: number, lo: number, hi: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(255 * (lo + (hi - lo) * Math.min(1, Math.max(0, data[i]))));
    img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
};

/** 0..1 height field. Wood: warped growth rings + fibre streaks + pores. PVC: fine grain. */
const heightField = (kind: FinishKind, w: number, h: number): { height: Float32Array; rough: Float32Array } => {
  const height = new Float32Array(w * h), rough = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const i = y * w + x;
      if (kind === 'wood') {
        const warp = fbm(u * 2, v * 0.5, 2, 1, 11, 3);
        // straight-sawn grain: tight, gently undulating growth lines running along the door height
        const rings = u * 30 + (warp - 0.5) * 2.4 + fbm(u * 5, v * 1.5, 5, 2, 23, 3) * 0.9;
        const ring = Math.abs(Math.sin(rings * Math.PI));
        const streak = vnoise(u * 240, v * 3, 240, 3, 31);
        const fine = vnoise(u * 420, v * 8, 420, 8, 41);
        const pore = vnoise(u * 300, v * 40, 300, 40, 57) > 0.84 ? 0.84 : 1;
        const lum = (0.78 + 0.22 * Math.pow(ring, 0.8)) * (0.86 + 0.14 * streak) * (0.95 + 0.05 * fine) * pore;
        height[i] = Math.min(1, lum);
        rough[i] = 0.55 + 0.45 * (1 - streak * 0.8) * (pore < 1 ? 1 : 0.85);
      } else {
        const grain = vnoise(u * w, v * h, w, h, 5);
        const low = fbm(u * 4, v * 4, 4, 4, 9, 3);
        height[i] = 0.55 + 0.3 * grain + 0.15 * low;
        rough[i] = 0.78 + 0.22 * grain;
      }
    }
  }
  return { height, rough };
};

const toTex = (c: HTMLCanvasElement, srgb: boolean, aniso: number, repeat: [number, number]): THREE.CanvasTexture => {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.repeat.set(repeat[0], repeat[1]);
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
};

/** Owns the generated textures; generation is lazy (first use) and cached. */
export class DoorAssets {
  private sets = new Map<FinishKind, TextureSet>();
  constructor(readonly anisotropy = 4) {}

  get(kind: FinishKind): TextureSet {
    let s = this.sets.get(kind);
    if (s) return s;
    const [w, h, repeat]: [number, number, [number, number]] = kind === 'wood' ? [384, 768, [1, 0.5]] : [256, 256, [2, 2]];
    const { height, rough } = heightField(kind, w, h);
    const lo = kind === 'wood' ? 0.7 : 0.9, hi = 1;
    s = {
      // UVs are in metres: the wood tile covers 1.0 x 2.0 m, the PVC grain tile 0.5 x 0.5 m
      map: toTex(canvasFrom(height, w, h, lo, hi), true, this.anisotropy, repeat),
      bump: toTex(canvasFrom(height, w, h, 0, 1), false, this.anisotropy, repeat),
      rough: toTex(canvasFrom(rough, w, h, 0.65, 1), false, this.anisotropy, repeat),
    };
    this.sets.set(kind, s);
    return s;
  }

  /**
   * Swaps the generated wood grain for a photographed one (a light greyscale grain map the door colour multiplies). The texture
   * objects stay the same, so the materials already using them pick it up on the next frame.
   */
  useWoodImage(img: TexImageSource | HTMLImageElement): void {
    if (this.disposed) return;
    const s = this.get('wood');
    for (const t of [s.map, s.bump] as THREE.Texture[]) { t.image = img; t.needsUpdate = true; }
  }

  private disposed = false;
  dispose(): void {
    this.disposed = true;
    for (const s of this.sets.values()) { s.map.dispose(); s.bump.dispose(); s.rough.dispose(); }
    this.sets.clear();
  }
}

/** small tileable grey noise texture (plaster bump etc.) */
export const makeNoiseTexture = (size: number, seed: number, repeat: [number, number], aniso = 4, srgb = false): THREE.CanvasTexture => {
  const data = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    data[y * size + x] = 0.55 * fbm(u * 8, v * 8, 8, 8, seed, 4) + 0.45 * vnoise(u * size, v * size, size, size, seed + 3);
  }
  return toTex(canvasFrom(data, size, size, srgb ? 0.8 : 0, 1), srgb, aniso, repeat);
};
