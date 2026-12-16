import * as THREE from 'three';
import { DoorAssets } from './procedural-textures';

/**
 * Photographed textures (CC0, ambientCG: Wood049 for the door veneer, WoodFloor051 for the parquet), trimmed to small WebP files
 * in public/textures. They load after the first frame; until then (or if a file fails) the generated textures stay.
 */
export const PHOTO_TEXTURES = {
  veneer: 'textures/wood-veneer.webp',
  floorColor: 'textures/floor-oak-color.webp',
  floorNormal: 'textures/floor-oak-normal.webp',
  floorRough: 'textures/floor-oak-rough.webp',
} as const;

const images = new Map<string, Promise<HTMLImageElement>>();
/** one download per file per page, shared by every viewer */
export const loadImage = (url: string): Promise<HTMLImageElement> => {
  let p = images.get(url);
  if (!p) {
    p = new THREE.ImageLoader().loadAsync(url);
    p.catch(() => images.delete(url));
    images.set(url, p);
  }
  return p;
};

/** puts the photographed veneer on the wood finishes; `done` runs when it is on (to request a frame) */
export const applyWoodPhoto = (assets: DoorAssets, done: () => void): void => {
  loadImage(PHOTO_TEXTURES.veneer)
    .then((img) => { assets.useWoodImage(img); done(); })
    .catch((err) => console.warn('[three] wood photo texture unavailable, keeping the generated grain', err));
};

export interface FloorPhoto { map: THREE.Texture; normal: THREE.Texture; rough: THREE.Texture }

/** the parquet photo set, repeated every `tileM` metres; planks run away from the viewer */
export const loadFloorPhoto = async (tileM: number, aniso: number): Promise<FloorPhoto> => {
  const [c, n, r] = await Promise.all([loadImage(PHOTO_TEXTURES.floorColor), loadImage(PHOTO_TEXTURES.floorNormal), loadImage(PHOTO_TEXTURES.floorRough)]);
  const mk = (img: HTMLImageElement, srgb: boolean): THREE.Texture => {
    const t = new THREE.Texture(img);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = aniso;
    t.repeat.set(1 / tileM, 1 / tileM);
    t.center.set(0.5, 0.5);
    t.rotation = Math.PI / 2;
    t.needsUpdate = true;
    return t;
  };
  return { map: mk(c, true), normal: mk(n, false), rough: mk(r, false) };
};
