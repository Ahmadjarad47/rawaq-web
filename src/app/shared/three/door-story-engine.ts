import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { DOOR_FAMILIES, DoorFamily } from '../../domain/catalog/product';
import { GulfCharacter, WalkPath } from './character';
import { SECTOR_LOOKS } from './home-looks';
import { DoorRig } from './door-factory';
import { DimLabels, DimensionRig } from './dimensions';
import { DEFAULT_SPEC, DoorSpec, roughOpening } from './door-spec';
import type { InstallPart } from './install-sim';
import { DoorAssets } from './procedural-textures';
import { Stage, detectQuality } from './scene-kit';
import { clamp } from './scroll-conductor';

/**
 * The home page as ONE persistent world: the Rawaq door in a night room. Every home section is a "beat" in the
 * ledger below; the ScrollConductor turns window scroll into a fractional beat value and the engine interpolates
 * camera + light + door state from it. Topology: layered reveal — the same door changes state, nothing teleports.
 */
export type Vec3 = readonly [number, number, number];

/** discrete door look for a beat (applied at the beat midpoint, so reverse scroll replays the same states) */
export interface BeatLook {
  family: DoorFamily;
  color?: string;
  /** cycle through these families across the beat (families / projects sections) */
  morph?: readonly { family: DoorFamily; color?: string }[];
  dims?: boolean;
  highlight?: InstallPart;
}
export interface Beat {
  id: string;
  cam: { p: Vec3; t: Vec3; fov: number };
  world: { open: number; explode: number; rain: number; glow: number; wall: number; key: number; cool: number; wallHex: number };
  look: BeatLook;
}

const FAMILY_COLOR: Record<DoorFamily, string> = {
  plain: 'white', engraved: 'beige', modern: 'walnut', decorative: 'oak', concealed: 'lightgrey', sliding: 'beige', luxury: 'walnut', glass: 'black',
};
/** families the scene can show (sliding has no wall, it would pop the room) */
export const STORY_FAMILIES: readonly DoorFamily[] = DOOR_FAMILIES.filter((f) => f !== 'sliding');
export const storySpec = (family: DoorFamily, colorId = FAMILY_COLOR[family]): DoorSpec => ({
  ...DEFAULT_SPEC, family, colorId, type: 'WPVC', frame: true, glassPanel: family === 'glass',
});

const W = (o: Partial<Beat['world']>): Beat['world'] => ({ open: 0, explode: 0, rain: 0, glow: 0.15, wall: 1, key: 1, cool: 0, wallHex: 0x2a2723, ...o });

/** the beat ledger, in page order (metres; door ≈ 0.9 × 2.1 m at the origin, front = +z, hinges on the left) */
export const BEATS: readonly Beat[] = [
  { id: 'hero', cam: { p: [0, 1.15, 7.1], t: [0, 1.56, 0], fov: 33 }, world: W({ open: 0.12, glow: 0.25 }), look: { family: 'modern' } },
  { id: 'statement', cam: { p: [1.15, 1.15, 1.7], t: [0.3, 1.0, 0], fov: 30 }, world: W({ key: 1.2 }), look: { family: 'modern' } },
  { id: 'anatomy', cam: { p: [3.4, 1.9, 4.0], t: [0, 1.0, 0.1], fov: 36 }, world: W({ explode: 1, wall: 0, key: 1.15, glow: 0 }), look: { family: 'modern' } },
  { id: 'families', cam: { p: [-0.9, 1.2, 5.0], t: [0, 1.05, 0], fov: 33 }, world: W({}), look: { family: 'plain', morph: STORY_FAMILIES.map((family) => ({ family })) } },
  { id: 'concealed-1', cam: { p: [0, 1.15, 5.2], t: [0, 1.1, 0], fov: 33 }, world: W({ wallHex: 0x3a3630, key: 1.1 }), look: { family: 'concealed', color: 'lightgrey' } },
  { id: 'concealed-2', cam: { p: [0.95, 1.2, 4.5], t: [0, 1.05, 0], fov: 34 }, world: W({ wallHex: 0x3a3630, open: 0.45, key: 1.1 }), look: { family: 'concealed', color: 'lightgrey' } },
  { id: 'concealed-3', cam: { p: [-0.8, 1.2, 4.8], t: [0, 1.05, 0], fov: 34 }, world: W({ wallHex: 0x2b2824, key: 1.05 }), look: { family: 'concealed', color: 'black' } },
  // one beat for all four sectors: the room cycles villa → hotel → clinic → office while the section owns the screen
  { id: 'sectors', cam: { p: [0.7, 1.22, 4.9], t: [0, 1.05, 0], fov: 33 }, world: W({ wallHex: 0x2f2b26, glow: 0.25 }), look: { family: 'luxury', morph: SECTOR_LOOKS } },
  { id: 'climate', cam: { p: [2.1, 1.4, 3.6], t: [0.1, 1.0, 0], fov: 35 }, world: W({ open: 0.3, rain: 1, glow: 0, key: 1.05, cool: 1 }), look: { family: 'modern', color: 'walnut' } },
  { id: 'mood-quiet', cam: { p: [0, 1.1, 4.6], t: [0, 1.05, 0], fov: 33 }, world: W({ key: 0.55, glow: 0.1, wallHex: 0x26231f }), look: { family: 'concealed', color: 'beige' } },
  { id: 'mood-light', cam: { p: [0.8, 1.2, 4.4], t: [0, 1.05, 0], fov: 34 }, world: W({ key: 1.35, cool: 0.25, wallHex: 0x3a3833 }), look: { family: 'glass', color: 'white' } },
  { id: 'mood-presence', cam: { p: [-0.6, 1.15, 3.8], t: [0, 1.1, 0], fov: 34 }, world: W({ key: 1.1, glow: 0.35, wallHex: 0x241f1a }), look: { family: 'luxury', color: 'walnut' } },
  { id: 'path-understand', cam: { p: [1.5, 1.5, 4.9], t: [0, 1.0, 0], fov: 36 }, world: W({ key: 1.1 }), look: { family: 'modern', color: 'oak', dims: true } },
  { id: 'path-shape', cam: { p: [0.4, 1.2, 3.6], t: [0, 1.05, 0], fov: 34 }, world: W({ key: 1.1 }), look: { family: 'engraved', color: 'beige', highlight: 'leaf' } },
  { id: 'path-deliver', cam: { p: [-0.8, 1.2, 4.4], t: [0, 1.05, 0], fov: 34 }, world: W({ open: 0.2, glow: 0.3 }), look: { family: 'engraved', color: 'beige', highlight: 'door' } },
  { id: 'projects', cam: { p: [0.9, 1.2, 4.8], t: [0, 1.05, 0], fov: 34 }, world: W({}), look: { family: 'luxury', morph: [
    { family: 'luxury', color: 'walnut' }, { family: 'modern', color: 'oak' }, { family: 'glass', color: 'white' }, { family: 'concealed', color: 'lightgrey' },
  ] } },
  { id: 'faq', cam: { p: [0, 1.6, 8.5], t: [0, 1.3, 0], fov: 30 }, world: W({ key: 0.5, glow: 0.1 }), look: { family: 'concealed', color: 'lightgrey' } },
  { id: 'final', cam: { p: [1.35, 1.35, 4.5], t: [-0.1, 1.05, -0.6], fov: 38 }, world: W({ open: 1, glow: 1, key: 0.8 }), look: { family: 'luxury', color: 'walnut' } },
];

/** pure: which door look is on screen at fractional beat `p` (exported for tests) */
export const lookAt = (p: number, preview: { family: DoorFamily; color?: string } | null = null): { family: DoorFamily; color: string; beat: number } => {
  const beat = clamp(Math.round(p), 0, BEATS.length - 1);
  const look = BEATS[beat].look;
  let family = look.family, color = look.color;
  if (look.morph?.length) {
    // the morph plays while the beat owns the screen: from half a beat before to half a beat after its anchor
    const local = clamp(p - (beat - 0.5), 0, 0.9999);
    const item = look.morph[Math.floor(local * look.morph.length)];
    family = item.family; color = item.color;
  }
  if (preview) { family = preview.family; color = preview.color; }
  return { family, color: color ?? FAMILY_COLOR[family], beat };
};

/** progress at which the guest model starts loading: 1.5 beats before 'final' */
const GUEST_LOAD_AT = Math.max(0, BEATS.findIndex((b) => b.id === 'final') - 1.5);
const smooth01 = (t: number): number => t * t * (3 - 2 * t);
const band = (v: number, a: number, b: number): number => clamp((v - a) / (b - a), 0, 1);
/** the guest's walk in the final beat (door at the origin, hinges on -x, latch/handle on +x, leaf swings to +z) */
const GUEST_IN = new WalkPath([[0.45, 2.7], [0.56, 0.86]]);
const GUEST_THROUGH = new WalkPath([[0.56, 0.86], [0.18, 0.4], [0, -0.28]]);
/** pure: guest pose + door opening at local progress k (0..1) of the final beat (exported for tests) */
export const guestAt = (k: number): { x: number; z: number; heading: number; stride: number; moving: number; reach: number; open: number } => {
  const w1 = band(k, 0, 0.42), hold = band(k, 0.42, 0.62), w2 = band(k, 0.62, 1);
  const open = smooth01(band(k, 0.46, 0.64));
  if (k < 0.42) {
    const s = w1 * GUEST_IN.length, at = GUEST_IN.at(s);
    return { x: at.x, z: at.z, heading: GUEST_IN.headingAt(s), stride: s, moving: Math.min(1, w1 * 6, (1 - w1) * 6 + 0.25), reach: band(k, 0.34, 0.42) * 0.6, open };
  }
  if (k < 0.62) {
    const at = GUEST_IN.at(GUEST_IN.length);
    return { x: at.x, z: at.z, heading: Math.PI, stride: GUEST_IN.length, moving: 0, reach: 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, hold * 1.15)), open };
  }
  const s = w2 * GUEST_THROUGH.length, at = GUEST_THROUGH.at(s);
  return { x: at.x, z: at.z, heading: GUEST_THROUGH.headingAt(s), stride: GUEST_IN.length + s, moving: Math.min(1, w2 * 6, (1 - w2) * 4 + 0.15), reach: Math.max(0, 0.4 - w2 * 2), open };
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** radial gradient as a texture (centre → edge stops) */
const radialTexture = (stops: [number, string][]): THREE.CanvasTexture => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; const grd = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};

export interface ScreenBox { x: number; y: number; w: number; h: number; fade: number }
export interface StoryCallbacks {
  onFamily?: (f: DoorFamily) => void;
  onContextLost?: () => void;
  onBounds?: (b: ScreenBox | null) => void;
}

export class DoorStoryEngine {
  private readonly stage: Stage;
  private readonly assets: DoorAssets;
  private readonly rig: DoorRig;
  private readonly dims = new DimensionRig();
  private readonly css: CSS2DRenderer;
  private readonly glowPlane: THREE.Mesh;
  private readonly glowLight: THREE.PointLight;
  private readonly glowTex: THREE.CanvasTexture;
  private readonly pool: THREE.Mesh;
  private readonly poolTex: THREE.CanvasTexture;
  private readonly rain: THREE.InstancedMesh;
  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly rainSeed: Float32Array;
  private readonly posCurve: THREE.CatmullRomCurve3;
  private readonly tgtCurve: THREE.CatmullRomCurve3;
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpT = new THREE.Vector3();
  private readonly corner = new THREE.Vector3();
  private readonly dummy = new THREE.Object3D();
  private readonly coolColor = new THREE.Color(0x9fc4ff);
  private readonly warmColor = new THREE.Color(0xffe6c4);
  private readonly wallA = new THREE.Color();
  private readonly wallB = new THREE.Color();
  private progress = 0;
  private guest: GulfCharacter | null = null;
  private guestLoading = false;
  private prefetchTimer: ReturnType<typeof setTimeout> | undefined;
  private lookKey = '';
  private preview: { family: DoorFamily; color?: string } | null = null;
  private labels: DimLabels = { unit: 'cm', opening: '', swing: '', person: '' };
  private seenVersion = -1;
  private raf = 0;
  private last = 0;
  private time = 0;
  private visible = true;
  private disposed = false;
  private width = 1;
  private height = 1;
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.cb.onContextLost?.(); };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly reduced: () => boolean, private readonly cb: StoryCallbacks = {}) {
    const quality = detectQuality();
    this.stage = new Stage(canvas, quality);
    // scroll owns the camera: no orbit controls, and touches must scroll the page
    this.stage.controls.enabled = false;
    canvas.style.touchAction = 'auto';
    this.stage.applyNight(0x2a2723);
    this.assets = new DoorAssets(Math.min(8, this.stage.renderer.capabilities.getMaxAnisotropy()));
    const first = lookAt(0);
    this.lookKey = first.family + '|' + first.color;
    this.rig = new DoorRig(storySpec(first.family, first.color), { assets: this.assets, quality, reducedMotion: reduced });
    this.stage.scene.add(this.rig.group);

    // measuring overlay for the "understand" beat (CSS2D labels, LTR layer so RTL pages don't offset them)
    this.css = new CSS2DRenderer();
    Object.assign(this.css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', direction: 'ltr' });
    this.css.domElement.classList.add('dim-layer');
    canvas.parentElement?.appendChild(this.css.domElement);
    this.dims.group.visible = false;
    this.stage.scene.add(this.dims.group);

    // a lamp-lit room behind the door: hot core fading to amber, unaffected by fog/tone mapping so it reads as light
    this.glowTex = radialTexture([[0, '#fff3dc'], [0.35, '#ffd08a'], [0.75, '#f29a3c'], [1, '#b8601e']]);
    this.glowPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.8), new THREE.MeshBasicMaterial({ map: this.glowTex, transparent: true, opacity: 0, fog: false, toneMapped: false }));
    this.glowPlane.position.set(0, 1.3, -0.9);
    this.glowLight = new THREE.PointLight(0xffb05a, 0, 7, 1.4);
    this.glowLight.position.set(0, 1.5, -0.35);
    // the warm spill that falls through the doorway onto the floor
    this.poolTex = radialTexture([[0, 'rgba(255,196,120,0.95)'], [0.45, 'rgba(255,150,60,0.35)'], [1, 'rgba(255,140,50,0)']]);
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.6), new THREE.MeshBasicMaterial({ map: this.poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false }));
    this.pool.rotation.x = -Math.PI / 2;
    this.pool.position.set(0, 0.006, 1.05);
    this.stage.scene.add(this.glowPlane, this.glowLight, this.pool);

    // rain streaks for the climate beat (one draw call)
    const n = quality === 'low' ? 140 : 260;
    this.rainMat = new THREE.MeshBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.09, 4), this.rainMat, n);
    this.rain.frustumCulled = false;
    this.rainSeed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this.rainSeed[i * 3] = Math.random() * 4.4 - 2.2; this.rainSeed[i * 3 + 1] = Math.random() * 2.8; this.rainSeed[i * 3 + 2] = 0.2 + Math.random() * 2.2; }
    this.stage.scene.add(this.rain);

    this.posCurve = new THREE.CatmullRomCurve3(BEATS.map((c) => new THREE.Vector3(...c.cam.p)), false, 'centripetal', 0.5);
    this.tgtCurve = new THREE.CatmullRomCurve3(BEATS.map((c) => new THREE.Vector3(...c.cam.t)), false, 'centripetal', 0.5);

    canvas.addEventListener('webglcontextlost', this.onLost);
    this.syncWall();
    this.request();
    // the guest (~0.3 MB) loads on demand (see setProgress); on a fast, unmetered connection it is prefetched when idle
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
    if (conn?.effectiveType === '4g' && !conn.saveData) {
      this.prefetchTimer = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(() => this.ensureGuest(), { timeout: 4000 });
        else this.ensureGuest();
      }, 4000);
    }
  }

  /** load the guest once (idempotent); safe to call from anywhere */
  private ensureGuest(): void {
    if (this.guest || this.guestLoading || this.disposed) return;
    this.guestLoading = true;
    GulfCharacter.load().then((g) => {
      if (this.disposed) { g.dispose(); return; }
      this.guest = g; g.visible = false; this.stage.scene.add(g.root); this.request();
    }).catch((err) => console.warn('[home-world] guest model unavailable', err)).finally(() => { this.guestLoading = false; });
  }

  /** fractional beat value from the conductor (damped) */
  setProgress(p: number): void {
    this.progress = clamp(p, 0, BEATS.length - 1);
    // fetch the guest ~1.5 beats before the final beat (also covers landing / jumping straight to the end)
    if (!this.guest && !this.guestLoading && this.progress >= GUEST_LOAD_AT) this.ensureGuest();
    this.request();
  }
  setVisible(v: boolean): void { this.visible = v; if (v) this.request(); }
  /** hover / focus preview of a family; never moves the camera (scroll owns the macro movement) */
  setPreview(look: { family: DoorFamily; color?: string } | null): void { this.preview = look; this.request(); }
  setDimLabels(l: DimLabels): void { this.labels = l; this.seenVersion = -1; this.request(); }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    this.width = w; this.height = h;
    this.stage.setSize(w, h);
    this.css.setSize(w, h);
    this.request();
  }

  private syncWall(): void {
    if (this.rig.version === this.seenVersion) return;
    this.seenVersion = this.rig.version;
    const M = this.rig.frameMetrics;
    this.stage.setWall(null);
    this.stage.setWall({ w: M.outerW + 0.002, h: M.outerTop + 0.001, t: M.depth }, { w: 14, h: 4.6 });
    this.stage.setContact(M.outerW + 0.1, true);
    this.dims.update(this.rig.layout, M, roughOpening(this.rig.spec), this.labels);
  }

  private request(): void { if (!this.raf && !this.disposed && this.visible) this.raf = requestAnimationFrame(this.frame); }

  private frame = (now: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 1 / 30) : 1 / 60;
    this.last = now; this.time += dt;
    const keep = this.apply();
    this.stage.render();
    this.css.render(this.stage.scene, this.stage.camera);
    if (keep) this.request(); else this.last = 0;
  };

  /** resolve the adjacent beats once and interpolate every channel; returns true while something animates on its own */
  private apply(): boolean {
    const p = this.progress;
    if (!this.guest && p >= GUEST_LOAD_AT) this.ensureGuest();
    const i = Math.min(BEATS.length - 2, Math.floor(p));
    const t = smooth01(clamp(p - i, 0, 1));
    const A = BEATS[i], B = BEATS[i + 1], a = A.world, b = B.world;
    const w = {
      open: lerp(a.open, b.open, t), explode: lerp(a.explode, b.explode, t), rain: lerp(a.rain, b.rain, t),
      glow: lerp(a.glow, b.glow, t), wall: lerp(a.wall, b.wall, t), key: lerp(a.key, b.key, t), cool: lerp(a.cool, b.cool, t),
    };

    // discrete door look (family + finish) — switches at beat midpoints, identical forwards and backwards
    const look = lookAt(p, this.preview);
    const key = look.family + '|' + look.color;
    if (key !== this.lookKey) { this.lookKey = key; this.rig.update(storySpec(look.family, look.color), false); this.cb.onFamily?.(look.family); }
    this.syncWall();
    const beatLook = BEATS[look.beat].look;

    // camera along Catmull-Rom curves, parameterised by beat progress
    const u = p / (BEATS.length - 1);
    this.posCurve.getPoint(u, this.tmpP); this.tgtCurve.getPoint(u, this.tmpT);
    const cam = this.stage.camera;
    let fov = lerp(A.cam.fov, B.cam.fov, t);
    // tall viewports: pull back along the view direction and open the lens instead of cropping
    const tall = Math.max(0, this.height / this.width - 0.9);
    if (tall > 0) { this.tmpP.sub(this.tmpT).multiplyScalar(1 + tall * 0.3).add(this.tmpT); fov += tall * 10; }
    cam.position.copy(this.tmpP); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(this.tmpT);

    // final beat: the guest walks up, opens the door and steps into the warm room (pure function of scroll)
    const fin = BEATS.length - 1;
    const gk = band(p, fin - 0.8, fin);
    if (this.guest) {
      this.guest.visible = p > fin - 0.8;
      if (this.guest.root.visible) {
        const g = guestAt(gk);
        this.guest.pose({ ...g, hand: 1 });
        w.open = g.open;
      }
    }

    // door state
    this.rig.setOpen(w.open, false);
    const e = smooth01(w.explode);
    this.rig.frameGroup.position.set(0, 0, -0.55 * e);
    this.rig.architraveGroup.position.set(0, 0.12 * e, -0.95 * e);
    this.rig.leafCarrier.position.set(0, 0.05 * e, 0.35 * e);
    this.rig.handleGroup.position.set(0, 0, 0.32 * e);
    this.rig.lockGroup.position.set(0, -0.06 * e, 0.22 * e);
    this.rig.hingeGroup.position.set(-0.22 * e, 0, 0);
    const wall = this.stage.wall;
    if (wall) { wall.group.visible = w.wall > 0.02; wall.group.position.z = -(1 - w.wall) * 2.5; }
    this.wallA.setHex(a.wallHex); this.wallB.setHex(b.wallHex);
    this.stage.wallMats.plaster.color.lerpColors(this.wallA, this.wallB, t);

    // the "path" beats: measure (dimension overlay) → shape (leaf glows) → deliver (whole door glows once)
    this.dims.group.visible = !!beatLook.dims;
    const pulse = this.reduced() ? 0.6 : 0.45 + 0.35 * Math.sin(this.time * 3);
    const near = 1 - Math.min(1, Math.abs(p - look.beat) * 2);
    this.rig.setHighlight(beatLook.highlight ?? null, beatLook.highlight ? pulse * near : 0);

    // light: warm key cools for climate / clinics; glow room for the final beat
    this.stage.key.color.copy(this.warmColor).lerp(this.coolColor, w.cool);
    this.stage.key.intensity = w.key;
    const lit = w.glow * clamp(w.open * 1.4, 0, 1);
    (this.glowPlane.material as THREE.MeshBasicMaterial).opacity = lit;
    (this.pool.material as THREE.MeshBasicMaterial).opacity = lit * 0.85;
    this.pool.visible = lit > 0.01;
    this.glowLight.intensity = 11 * lit;

    // rain
    const r = this.reduced() ? 0 : w.rain;
    this.rainMat.opacity = 0.75 * r;
    this.rain.visible = r > 0.01;
    if (this.rain.visible) {
      const n = this.rain.count;
      for (let k = 0; k < n; k++) {
        const sx = this.rainSeed[k * 3], sy = this.rainSeed[k * 3 + 1], sz = this.rainSeed[k * 3 + 2];
        const y = 2.8 - ((sy + this.time * (2.6 + sz)) % 2.8);
        this.dummy.position.set(sx, y, sz);
        this.dummy.updateMatrix();
        this.rain.setMatrixAt(k, this.dummy.matrix);
      }
      this.rain.instanceMatrix.needsUpdate = true;
    }
    this.emitBounds(p);
    // keep animating for rain and the highlight pulse
    return this.rain.visible || (!!beatLook.highlight && !this.reduced());
  }

  /** project the frame's outer box to CSS pixels while the hero beat owns the screen */
  private emitBounds(p: number): void {
    if (!this.cb.onBounds) return;
    const fade = clamp(1 - p / 0.35, 0, 1);
    if (fade <= 0) { this.cb.onBounds(null); return; }
    const M = this.rig.frameMetrics, cam = this.stage.camera;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of [[-M.outerW / 2, 0], [M.outerW / 2, 0], [-M.outerW / 2, M.outerTop], [M.outerW / 2, M.outerTop]]) {
      this.corner.set(x, y, M.depth / 2).project(cam);
      const sx = (this.corner.x * 0.5 + 0.5) * this.width, sy = (1 - (this.corner.y * 0.5 + 0.5)) * this.height;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    this.cb.onBounds({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, fade });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.prefetchTimer);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.rain.geometry.dispose(); this.rainMat.dispose(); this.rain.dispose();
    this.glowPlane.geometry.dispose(); (this.glowPlane.material as THREE.Material).dispose(); this.glowTex.dispose();
    this.pool.geometry.dispose(); (this.pool.material as THREE.Material).dispose(); this.poolTex.dispose();
    this.dims.dispose(); this.css.domElement.remove(); this.guest?.dispose();
    this.rig.dispose(); this.assets.dispose(); this.stage.dispose();
  }
}
