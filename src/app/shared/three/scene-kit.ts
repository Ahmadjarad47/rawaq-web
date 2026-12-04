import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeNoiseTexture } from './procedural-textures';

export type Quality = 'high' | 'low';

/** true on touch / small screens -> cheaper shadows + pixel ratio */
export const detectQuality = (): Quality => {
  if (typeof matchMedia !== 'function') return 'high';
  return matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600 ? 'low' : 'high';
};

/** weak device: few cores, little memory or a touch-first screen -> no MSAA, lower pixel ratio, smaller shadow map */
export const detectLowEnd = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { deviceMemory?: number };
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4 || coarse;
};

/** true when a WebGL context can be created (checked before the three chunk is downloaded) */
export const webglAvailable = (): boolean => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
};

// ---------------------------------------------------------------- theme
let probe: CanvasRenderingContext2D | null = null;
/** resolves any CSS colour string (hex, rgb, hsl, oklch, color-mix…) through a 1px canvas */
export const cssToColor = (css: string, fallback: string): THREE.Color => {
  probe ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!probe) return new THREE.Color(fallback);
  probe.canvas.width = probe.canvas.height = 1;
  probe.fillStyle = '#000';
  probe.fillStyle = fallback;
  if (css) probe.fillStyle = css;
  probe.fillRect(0, 0, 1, 1);
  const d = probe.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
};
export const cssVar = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const isDarkTheme = (): boolean => document.documentElement.dataset['theme'] === 'dark';

// ---------------------------------------------------------------- wall
export interface WallMaterials { plaster: THREE.MeshStandardMaterial; raw: THREE.MeshStandardMaterial }

/** A wall slab built from four boxes around a rectangular opening (no CSG). Origin: floor centre of the opening. */
export class Wall {
  readonly group = new THREE.Group();
  private geos: THREE.BufferGeometry[] = [];
  constructor(private readonly mats: WallMaterials, private readonly size = { w: 4.6, h: 2.9 }) { this.group.name = 'wall'; }

  setOpening(openW: number, openH: number, thickness: number, opts: { leftX?: number } = {}): void {
    for (const c of [...this.group.children]) this.group.remove(c);
    for (const g of this.geos) g.dispose();
    this.geos = [];
    const { w, h } = this.size;
    const p = this.mats.plaster, r = this.mats.raw;
    // BoxGeometry material order: +x -x +y -y +z -z
    const box = (x0: number, x1: number, y0: number, y1: number, mats: THREE.Material[]): void => {
      if (x1 - x0 <= 0 || y1 - y0 <= 0) return;
      const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, thickness);
      const uv = g.getAttribute('uv') as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (y1 - y0));
      this.geos.push(g);
      const m = new THREE.Mesh(g, mats);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
    };
    const hx = openW / 2;
    const lx = opts.leftX ?? -w / 2;
    box(lx, -hx, 0, h, [r, p, p, p, p, p]);
    box(hx, lx + w, 0, h, [p, r, p, p, p, p]);
    box(-hx, hx, openH, h, [p, p, p, r, p, p]);
  }
  dispose(): void {
    for (const g of this.geos) g.dispose();
    this.geos = [];
    this.group.removeFromParent();
  }
}

// ---------------------------------------------------------------- stage
export interface CameraPoseV { position: THREE.Vector3; target: THREE.Vector3 }

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  readonly controls: OrbitControls;
  readonly key: THREE.DirectionalLight;
  readonly fill: THREE.DirectionalLight;
  readonly rim: THREE.DirectionalLight;
  readonly floor: THREE.Mesh;
  readonly contact: THREE.Mesh;
  readonly wallMats: WallMaterials;
  wall: Wall | null = null;
  dark = false;
  private wash: THREE.SpotLight | null = null;

  private readonly pmrem: THREE.PMREMGenerator;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly contactMat: THREE.MeshBasicMaterial;
  private readonly contactTex: THREE.CanvasTexture;
  private readonly plasterBump: THREE.CanvasTexture;
  private disposed = false;

  constructor(readonly canvas: HTMLCanvasElement, readonly quality: Quality = 'high') {
    const lowEnd = detectLowEnd();
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1.25 : quality === 'low' ? 1.5 : 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    // three r18x folds PCFSoftShadowMap into PCFShadowMap (already filtered/soft) — `radius` softens it further
    r.shadowMap.type = THREE.PCFShadowMap;

    // image based lighting from the built-in room (no external assets)
    this.pmrem = new THREE.PMREMGenerator(r);
    const room = new RoomEnvironment();
    this.env = this.pmrem.fromScene(room, 0.04);
    room.dispose();
    this.scene.environment = this.env.texture;

    // lights
    const shadowSize = quality === 'low' || lowEnd ? 1024 : 2048;
    this.key = new THREE.DirectionalLight(0xfff3e2, 2.6);
    this.key.position.set(2.2, 3.8, 3.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(shadowSize, shadowSize);
    Object.assign(this.key.shadow.camera, { left: -2.2, right: 2.2, top: 3, bottom: -1.2, near: 0.5, far: 14 });
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.radius = quality === 'low' ? 2 : 4;
    this.key.target.position.set(0, 1, 0);
    this.fill = new THREE.DirectionalLight(0xdfe9ff, 0.7);
    this.fill.position.set(-3, 1.8, 2.4);
    this.rim = new THREE.DirectionalLight(0xffe0b8, 1.1);
    this.rim.position.set(-1.5, 3, -3.5);
    this.scene.add(this.key, this.key.target, this.fill, this.rim);

    // floor + contact shadow
    this.floorMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.4 });
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(6, 72), this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    const c = document.createElement('canvas'); c.width = c.height = 128;
    const cx = c.getContext('2d')!;
    const grd = cx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,0.65)'); grd.addColorStop(0.55, 'rgba(0,0,0,0.28)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = grd; cx.fillRect(0, 0, 128, 128);
    this.contactTex = new THREE.CanvasTexture(c);
    this.contactMat = new THREE.MeshBasicMaterial({ map: this.contactTex, transparent: true, depthWrite: false, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
    this.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.contactMat);
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.004;
    this.contact.renderOrder = 1;
    this.scene.add(this.contact);

    this.plasterBump = makeNoiseTexture(256, 77, [1, 1], 4);
    this.wallMats = {
      plaster: new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0, bumpMap: this.plasterBump, bumpScale: 0.35, envMapIntensity: 0.6 }),
      raw: new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, bumpMap: this.plasterBump, bumpScale: 1.1, envMapIntensity: 0.4 }),
    };

    // controls
    this.controls = new OrbitControls(this.camera, canvas);
    const o = this.controls;
    o.enableDamping = true; o.dampingFactor = 0.09;
    o.enablePan = false; o.rotateSpeed = 0.7; o.zoomSpeed = 0.8;
    o.minPolarAngle = 0.35; o.maxPolarAngle = Math.PI / 2 - 0.04;
    o.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
    // touch screens: a vertical swipe must still scroll the page (horizontal drag rotates, pinch zooms);
    // 'none' turned every tall viewer into a scroll trap on phones
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    canvas.style.touchAction = coarse ? 'pan-y' : 'none';

    this.applyTheme();
  }

  /** re-reads --bg/--card (called on theme change) */
  applyTheme(): void {
    const bg = cssToColor(cssVar('--bg'), '#f6f4ef');
    const card = cssToColor(cssVar('--card'), '#ffffff');
    this.dark = isDarkTheme() || (0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b) < 0.1;
    this.scene.background = bg;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) fog.color.copy(bg); else this.scene.fog = new THREE.Fog(bg, 6.5, 13);
    this.floorMat.color.copy(card).lerp(bg, 0.5).multiplyScalar(this.dark ? 1.15 : 0.97);
    this.scene.environmentIntensity = this.dark ? 0.42 : 0.7;
    this.key.intensity = this.dark ? 2.1 : 2.6;
    this.rim.intensity = this.dark ? 1.4 : 1.1;
    this.contactMat.opacity = this.dark ? 1 : 0.85;
    this.wallMats.plaster.color.set(this.dark ? 0x4b4345 : 0xece7de);
    this.wallMats.raw.color.set(this.dark ? 0x38312f : 0xcdc6b8);
  }

  /** brass-lit evening look used for the marketing stills (dev render studio): dark void, warm grazing wash on the wall */
  applyNight(wallHex = 0x3a332b, boost = 1): void {
    const bg = new THREE.Color(0x0a0b09);
    this.dark = true;
    this.scene.background = bg;
    this.scene.fog = new THREE.Fog(bg, 5.5, 12);
    this.floorMat.color.set(0x14120f); this.floorMat.roughness = 0.3; this.floorMat.metalness = 0.15;
    this.scene.environmentIntensity = 0.13 * boost;
    this.key.color.set(0xffe6c4); this.key.intensity = 1.0 * boost;
    this.fill.color.set(0x8ea0c8); this.fill.intensity = 0.22;
    this.rim.color.set(0xffe2b8); this.rim.intensity = 0.8;
    this.contactMat.opacity = 1;
    this.wallMats.plaster.color.set(wallHex); this.wallMats.raw.color.set(0x2b2520);
    if (!this.wash) {
      const w = new THREE.SpotLight(0xffe0b0, 30, 10, 0.62, 1, 1.4);
      w.position.set(0.3, 3.3, 1.5);
      w.target.position.set(0, 1.0, -0.05);
      this.scene.add(w, w.target);
      this.wash = w;
    }
    this.wash.intensity = 30 * boost;
  }

  /** builds / updates the wall around an opening (metres). null removes it. */
  setWall(opening: { w: number; h: number; t: number } | null, size?: { w: number; h: number }): void {
    if (!opening) { this.wall?.dispose(); this.wall = null; return; }
    if (!this.wall) { this.wall = new Wall(this.wallMats, size); this.scene.add(this.wall.group); }
    this.wall.setOpening(opening.w, opening.h, opening.t);
  }

  setContact(widthM: number, visible = true): void {
    this.contact.visible = visible;
    this.contact.scale.set(widthM + 0.9, 0.9, 1);
  }

  /** default camera pose that frames a door of the given size (metres) */
  homePose(wM: number, hM: number, aspect: number): CameraPoseV & { minD: number; maxD: number } {
    const vf = THREE.MathUtils.degToRad(this.camera.fov);
    const tanV = Math.tan(vf / 2);
    const fitH = (hM * 1.28) / 2 / tanV;
    const fitW = (Math.max(wM, 0.7) * 1.9) / 2 / (tanV * Math.max(0.4, aspect));
    const dist = Math.max(fitH, fitW);
    const az = 0.42, el = 0.1;
    const target = new THREE.Vector3(0, hM * 0.48, 0);
    const position = new THREE.Vector3(
      target.x + dist * Math.sin(az) * Math.cos(el), target.y + dist * Math.sin(el), target.z + dist * Math.cos(az) * Math.cos(el),
    );
    return { position, target, minD: dist * 0.38, maxD: dist * 1.7 };
  }

  setSize(w: number, h: number): void {
    const W = Math.max(1, Math.floor(w)), H = Math.max(1, Math.floor(h));
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    this.camera.updateProjectionMatrix();
  }

  render(): void { this.renderer.render(this.scene, this.camera); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.controls.dispose();
    this.wall?.dispose();
    this.floor.geometry.dispose(); this.floorMat.dispose();
    this.contact.geometry.dispose(); this.contactMat.dispose(); this.contactTex.dispose();
    this.wallMats.plaster.dispose(); this.wallMats.raw.dispose(); this.plasterBump.dispose();
    this.key.shadow.map?.dispose();
    this.env.dispose();
    this.pmrem.dispose();
    this.scene.environment = null;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
