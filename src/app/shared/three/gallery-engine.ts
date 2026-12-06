import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { DOOR_FAMILIES, DoorFamily } from '../../domain/catalog/product';
import { GulfCharacter, WalkPath } from './character';
import { SECTOR_LOOKS } from './home-looks';
import { DoorRig } from './door-factory';
import { DimLabels, DimensionRig } from './dimensions';
import { DEFAULT_SPEC, DoorSpec, roughOpening } from './door-spec';
import type { InstallPart } from './install-sim';
import { DoorAssets, makeNoiseTexture } from './procedural-textures';
import { Stage, Wall, detectQuality } from './scene-kit';
import { clamp } from './scroll-conductor';
import {
  BAYS, BAY_DEPTH, BayDef, CEIL, CHARCOAL, HALF, LINEN, MOUTH, PLINTH, Z_END, Z_FRONT,
  archZs, bayDoorPos, buildArchGeometry, buildShell, ceilingPlaces, coneDefs, finPlaces, makeCones, makeDust, makeInstanced,
  makeMashrabiyaTexture, radialTexture,
} from './gallery-geometry';

/**
 * The home page as ONE persistent world, the "Gallery Walk": the camera walks forward (-z) through a long charcoal
 * gallery of stone arches; every bay (niche) holds a door under a linen spotlight; at the end the last door opens onto
 * light. Same public surface as the old DoorStoryEngine so home-world only swaps the import. Every home section is a
 * "beat" in the ledger below; the ScrollConductor turns window scroll into a fractional beat value and the engine
 * interpolates camera + light + door state from it.
 */
export type Vec3 = readonly [number, number, number];

/** discrete door look for a beat (applied at the beat midpoint, so reverse scroll replays the same states) */
export interface BeatLook {
  family: DoorFamily;
  color?: string;
  /** cycle through these looks across the beat (families / sectors / projects sections) */
  morph?: readonly { family: DoorFamily; color?: string }[];
  dims?: boolean;
  highlight?: InstallPart;
}
export interface SweepKey { p: Vec3; t: Vec3; fov?: number }
export interface Beat {
  id: string;
  /** camera pose (metres, world). `sweep` = several evenly spaced poses across the beat (the camera dollies past niches) */
  cam: { p: Vec3; t: Vec3; fov: number; sweep?: readonly SweepKey[] };
  world: { open: number; explode: number; rain: number; glow: number; wall: number; key: number; cool: number; wallHex: number };
  look: BeatLook;
  /** where the camera target sits on screen, in NDC; x is mirrored so positive = towards the END side of the page (left in RTL) */
  frame?: { x: number; y: number };
  /** bay id whose door carries this beat's look; an array follows the morph index */
  focus: string | readonly string[];
}

const FAMILY_COLOR: Record<DoorFamily, string> = {
  plain: 'white', engraved: 'beige', modern: 'walnut', decorative: 'oak', concealed: 'lightgrey', sliding: 'beige', luxury: 'walnut', glass: 'black',
};
/** families the scene can show (sliding has no wall, it would pop the room) */
export const STORY_FAMILIES: readonly DoorFamily[] = DOOR_FAMILIES.filter((f) => f !== 'sliding');
export const storySpec = (family: DoorFamily, colorId = FAMILY_COLOR[family]): DoorSpec => ({
  ...DEFAULT_SPEC, family, colorId, type: 'WPVC', frame: true, glassPanel: family === 'glass',
});

const W = (o: Partial<Beat['world']>): Beat['world'] => ({ open: 0, explode: 0, rain: 0, glow: 0.15, wall: 1, key: 1, cool: 0, wallHex: 0x2a2927, ...o });

const bay = (id: string): BayDef => BAYS.find((b) => b.id === id)!;
const doorCenter = (id: string, y = 1.15): Vec3 => { const b = bay(id), d = bayDoorPos(b); return [d.x, y, b.z]; };
/** a camera standing across the corridor, square-on to a bay's door (door ~ 60-70 % of the viewport height) */
const abeam = (id: string, fov = 44, y = 1.3, dz = 0): { p: Vec3; t: Vec3; fov: number } => {
  const b = bay(id), d = bayDoorPos(b);
  return { p: [-b.side * (b.kind === 'flush' ? 1.95 : 1.8), y, b.z + dz], t: [d.x, 1.2, b.z], fov };
};
const FAMILY_BAYS = STORY_FAMILIES.map((_, i) => 'f' + i);
const PROJECT_BAYS = ['p0', 'p1', 'p2', 'p3'];
const sweepOf = (ids: readonly string[], fov: number): SweepKey[] => ids.map((id) => { const c = abeam(id, fov, 1.35); return { p: c.p, t: c.t, fov }; });
const FAM_SWEEP = sweepOf(FAMILY_BAYS, 44), PRJ_SWEEP = sweepOf(PROJECT_BAYS, 44);
const mid = <T>(a: readonly T[]): T => a[Math.floor(a.length / 2)];

/**
 * the beat ledger, in page order. Metres. The corridor runs along -z (hero at +z ≈ 3.5, the end door at z = -80), so the
 * camera z only ever decreases. Doors stand in niches and face the corridor axis (door-local +z = towards the camera).
 */
export const GALLERY_BEATS: readonly Beat[] = [
  { id: 'hero', frame: { x: 0, y: 0 }, cam: { p: [0.5, 1.55, 3.5], t: [-1.0, 1.5, -9], fov: 38 }, world: W({ open: 0.12, glow: 0.25 }), look: { family: 'modern' }, focus: 'hero' },
  { id: 'statement', frame: { x: 0.14, y: -0.24 }, cam: { p: [-1.7, 1.25, -7.0], t: [-2.75, 1.0, -8.36], fov: 28 }, world: W({ key: 1.2 }), look: { family: 'modern' }, focus: 'hero' },
  { id: 'anatomy', frame: { x: 0.1, y: -0.1 }, cam: { p: [1.8, 1.55, -8.9], t: [0, 1.05, PLINTH.z], fov: 43 }, world: W({ explode: 1, wall: 0, key: 1.15, glow: 0 }), look: { family: 'modern' }, focus: 'hero' },
  { id: 'families', cam: { ...mid(FAM_SWEEP), fov: 36, sweep: FAM_SWEEP }, world: W({}), look: { family: 'plain', morph: STORY_FAMILIES.map((family) => ({ family })) }, focus: FAMILY_BAYS },
  { id: 'concealed-1', cam: abeam('concealed', 46, 1.3, 1.1), world: W({ wallHex: 0x33312d, key: 1.1 }), look: { family: 'concealed', color: 'lightgrey' }, focus: 'concealed' },
  { id: 'concealed-2', cam: abeam('concealed', 46, 1.3, 0), world: W({ wallHex: 0x33312d, open: 0.45, key: 1.1 }), look: { family: 'concealed', color: 'lightgrey' }, focus: 'concealed' },
  { id: 'concealed-3', cam: abeam('concealed', 46, 1.3, -1.0), world: W({ wallHex: 0x2b2a27, key: 1.05 }), look: { family: 'concealed', color: 'black' }, focus: 'concealed' },
  // one beat for all four sectors: the bay's door cycles villa → hotel → clinic → office while the section owns the screen
  { id: 'sectors', cam: abeam('sectors', 44), world: W({ wallHex: 0x2f2d2a, glow: 0.25 }), look: { family: 'luxury', morph: SECTOR_LOOKS }, focus: 'sectors' },
  { id: 'climate', cam: { p: [1.8, 1.5, -49.2], t: [-2.7, 1.55, -48.9], fov: 44 }, world: W({ open: 0.3, rain: 1, glow: 0, key: 1.05, cool: 1 }), look: { family: 'modern', color: 'walnut' }, focus: 'climate' },
  { id: 'mood-quiet', cam: abeam('mood', 44, 1.3, 1.0), world: W({ key: 0.4, glow: 0.1, wallHex: 0x1d1c1a }), look: { family: 'concealed', color: 'beige' }, focus: 'mood' },
  { id: 'mood-light', cam: abeam('mood', 44, 1.3, 0), world: W({ key: 2.0, cool: 0.45, wallHex: 0x4a4944 }), look: { family: 'glass', color: 'white' }, focus: 'mood' },
  { id: 'mood-presence', cam: abeam('mood', 44, 1.3, -1.0), world: W({ key: 1.3, glow: 0.35, wallHex: 0x2a241e }), look: { family: 'luxury', color: 'walnut' }, focus: 'mood' },
  { id: 'path', cam: abeam('path', 44, 1.45), world: W({ key: 1.1 }), look: { family: 'modern', color: 'oak', dims: true, highlight: 'leaf' }, focus: 'path' },
  { id: 'projects', cam: { ...mid(PRJ_SWEEP), fov: 36, sweep: PRJ_SWEEP }, world: W({}), look: { family: 'luxury', morph: [
    { family: 'luxury', color: 'walnut' }, { family: 'modern', color: 'oak' }, { family: 'glass', color: 'white' }, { family: 'concealed', color: 'lightgrey' },
  ] }, focus: PROJECT_BAYS },
  { id: 'final', frame: { x: 0.3, y: -0.16 }, cam: { p: [1.0, 1.45, Z_END + 5.2], t: [0, 1.2, Z_END], fov: 38 }, world: W({ open: 1, glow: 1, key: 0.8 }), look: { family: 'luxury', color: 'walnut' }, focus: 'hero' },
];
/** compatibility alias: the old engine called its ledger BEATS */
export const BEATS = GALLERY_BEATS;
const FRAME_DEFAULT = { x: 0.24, y: -0.1 };
/** fastest the camera travels on a normal scroll (m/s): a fast flick passes doors at a readable pace */
const CAM_MAX_SPEED = 8;

/** pure: the niche door look on screen at fractional beat `p` (exported for tests) */
export const nicheAt = (p: number, preview: { family: DoorFamily; color?: string } | null = null): { family: DoorFamily; color: string; beat: number } => {
  const beat = clamp(Math.round(p), 0, GALLERY_BEATS.length - 1);
  const look = GALLERY_BEATS[beat].look;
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
/** compatibility alias for the old lookAt */
export const lookAt = nicheAt;

/** pure: id of the bay whose door is "in front of the camera" at progress p */
export const focusAt = (p: number): string => {
  const beat = clamp(Math.round(p), 0, GALLERY_BEATS.length - 1), b = GALLERY_BEATS[beat];
  if (typeof b.focus === 'string') return b.focus;
  const n = b.look.morph?.length ?? b.focus.length;
  const idx = Math.floor(clamp(p - (beat - 0.5), 0, 0.9999) * n);
  return b.focus[Math.min(idx, b.focus.length - 1)];
};

// ---------------------------------------------------------------- camera: monotone cubic Hermite through the beat poses
interface CamKey { p: number; v: number[] }
const camKeys = (): CamKey[] => {
  const keys: CamKey[] = [];
  GALLERY_BEATS.forEach((b, i) => {
    if (b.cam.sweep?.length) {
      const n = b.cam.sweep.length;
      // two equal keys per door: the camera rests in front of each door for ~44% of its slice, then travels
      b.cam.sweep.forEach((s, j) => {
        const v = [...s.p, ...s.t, s.fov ?? b.cam.fov];
        keys.push({ p: i - 0.5 + (j + 0.28) / n, v }, { p: i - 0.5 + (j + 0.72) / n, v: [...v] });
      });
    } else keys.push({ p: i, v: [...b.cam.p, ...b.cam.t, b.cam.fov] });
  });
  return keys;
};
/** every camera key (progress + position/target/fov), sorted; exported for tests */
export const CAMERA_KEYS: readonly CamKey[] = camKeys();
const SLOPES: number[][] = (() => {
  const n = CAMERA_KEYS.length;
  return Array.from({ length: 7 }, (_, c) => {
    const d: number[] = [];
    for (let k = 0; k < n - 1; k++) d.push((CAMERA_KEYS[k + 1].v[c] - CAMERA_KEYS[k].v[c]) / (CAMERA_KEYS[k + 1].p - CAMERA_KEYS[k].p));
    const m: number[] = [d[0]];
    for (let k = 1; k < n - 1; k++) m.push(d[k - 1] * d[k] <= 0 ? 0 : (2 * d[k - 1] * d[k]) / (d[k - 1] + d[k])); // Fritsch–Butland: no overshoot
    m.push(d[n - 2]);
    return m;
  });
})();
/** pure: camera position / target / fov at beat progress p (monotone per channel, so z never goes back) */
export const cameraAt = (p: number, out: { p: number[]; t: number[]; fov: number } = { p: [0, 0, 0], t: [0, 0, 0], fov: 0 }): { p: number[]; t: number[]; fov: number } => {
  const K = CAMERA_KEYS, n = K.length;
  const x = clamp(p, K[0].p, K[n - 1].p);
  let k = 0;
  while (k < n - 2 && x > K[k + 1].p) k++;
  const h = K[k + 1].p - K[k].p, s = (x - K[k].p) / h, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  const val = (c: number): number => h00 * K[k].v[c] + h10 * h * SLOPES[c][k] + h01 * K[k + 1].v[c] + h11 * h * SLOPES[c][k + 1];
  out.p[0] = val(0); out.p[1] = val(1); out.p[2] = val(2); out.t[0] = val(3); out.t[1] = val(4); out.t[2] = val(5); out.fov = val(6);
  return out;
};

const PROBE_A = { p: [0, 0, 0], t: [0, 0, 0], fov: 0 }, PROBE_B = { p: [0, 0, 0], t: [0, 0, 0], fov: 0 };
const dist3 = (u: number[], v: number[]): number => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
/** pure: one frame of the shown progress chasing the scroll target, the eye moving at most CAM_MAX_SPEED m/s
 *  (position + half the look-at travel); only very long jumps (> 30 m) speed up. Exported for tests. */
export const followStep = (shown: number, target: number, dt: number): number => {
  const diff = target - shown;
  if (Math.abs(diff) < 1e-4) return target;
  const from = cameraAt(shown, PROBE_A);
  const eye = (q: number): number => { const c = cameraAt(q, PROBE_B); return dist3(from.p, c.p) + 0.5 * dist3(from.t, c.t); };
  const remaining = eye(target);
  const budget = (CAM_MAX_SPEED + Math.max(0, remaining - 30) * 0.6) * dt;
  if (remaining <= budget) return target;
  // largest fraction of the way whose real eye travel fits this frame's budget (binary search; the path is monotone)
  let lo = 0, hi = 1;
  for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (eye(shown + diff * mid) <= budget) lo = mid; else hi = mid; }
  return shown + diff * lo;
};

// ---------------------------------------------------------------- guest (final walk-in)
const IDX_FINAL = GALLERY_BEATS.findIndex((b) => b.id === 'final');
/** progress at which the guest model starts loading: 1.5 beats before 'final' */
const GUEST_LOAD_AT = Math.max(0, IDX_FINAL - 1.5);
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

// ---------------------------------------------------------------- public surface
export interface ScreenBox { x: number; y: number; w: number; h: number; fade: number }
export interface AnchorPoint { id: string; x: number; y: number; visible: boolean }
export interface StoryCallbacks {
  onFamily?: (f: DoorFamily) => void;
  onContextLost?: () => void;
  onBounds?: (b: ScreenBox | null) => void;
  /** screen-space (CSS px, relative to the canvas) positions of the named 3D anchors of the active beat */
  onAnchors?: (list: AnchorPoint[]) => void;
}

/** the finish tint of the stand-in slab shown in niches whose real door isn't built yet */
const FINISH_HEX: Record<string, number> = { walnut: 0x4a3626, oak: 0x6b5339, beige: 0x7a6c58, black: 0x161615, white: 0xb7b3aa, lightgrey: 0x84837f };
const MAX_ALIVE = 3;

interface Slot {
  def: BayDef;
  mount: THREE.Group;
  base: { family: DoorFamily; color: string };
  rig: DoorRig | null;
  wall: Wall | null;
  key: string;
  seen: number;
  open: number;
  hl: InstallPart | null;
  idx: number;
}

export class GalleryEngine {
  private readonly stage: Stage;
  private readonly quality: 'high' | 'low';
  private readonly assets: DoorAssets;
  private readonly heroRig: DoorRig;
  private readonly heroMount = new THREE.Group();
  private heroWall: Wall | null = null;
  private heroSeen = -1;
  private heroKey = '';
  private readonly slots: Slot[] = [];
  private readonly dims = new DimensionRig();
  private readonly css: CSS2DRenderer;
  private readonly cleanup: (() => void)[] = [];
  private readonly spot: THREE.SpotLight;
  private readonly spotTarget = new THREE.Object3D();
  private readonly spotPos = new THREE.Vector3(0, 4, 0);
  private readonly spotAim = new THREE.Vector3();
  private readonly hemi: THREE.HemisphereLight;
  private readonly glowLight: THREE.PointLight;
  private readonly lightMat: THREE.MeshBasicMaterial;
  private readonly poolMat: THREE.MeshBasicMaterial;
  private readonly poolTex: THREE.CanvasTexture;
  private readonly plinth: THREE.Mesh;
  private readonly cones: ReturnType<typeof makeCones>;
  private readonly coneGlow: Float32Array;
  private readonly dust: ReturnType<typeof makeDust>;
  private readonly placeholders: THREE.InstancedMesh;
  private reflector: Reflector | null = null;
  private readonly floorOverlay: THREE.Mesh;
  private readonly rain: THREE.InstancedMesh;
  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly rainSeed: Float32Array;
  private readonly glassBay: BayDef;
  private readonly dummy = new THREE.Object3D();
  private readonly tmp = new THREE.Vector3();
  private readonly cam = { p: [0, 0, 0], t: [0, 0, 0], fov: 0 };
  private readonly tmpP = new THREE.Vector3();
  private readonly tmpT = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3();
  private readonly rgt = new THREE.Vector3();
  private readonly upc = new THREE.Vector3();
  private readonly upV = new THREE.Vector3(0, 1, 0);
  private readonly bayLight: THREE.PointLight;
  private readonly coolColor = new THREE.Color(0xdbe5f2);
  private readonly warmColor = new THREE.Color(0xf6efe2);
  private readonly wallA = new THREE.Color();
  private readonly wallB = new THREE.Color();
  private readonly linen = new THREE.Color(LINEN);
  private progress = 0;
  /** progress actually shown: follows `progress` but the camera never travels faster than CAM_MAX_SPEED */
  private shown = -1;
  private guest: GulfCharacter | null = null;
  private guestLoading = false;
  private prefetchTimer: ReturnType<typeof setTimeout> | undefined;
  private lastFamily: DoorFamily | null = null;
  private preview: { family: DoorFamily; color?: string } | null = null;
  private labels: DimLabels = { unit: 'cm', opening: '', swing: '', person: '' };
  private labelsVersion = 0;
  private dimsFor = '';
  private raf = 0;
  private last = 0;
  private lastDraw = 0;
  private lastInput = 0;
  private dirty = true;
  private time = 0;
  private visible = true;
  private disposed = false;
  private width = 1;
  private height = 1;
  private anchorsOut: AnchorPoint[] = [];
  private pendingBuild = false;
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.cb.onContextLost?.(); };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly reduced: () => boolean, private readonly cb: StoryCallbacks = {}) {
    const quality = this.quality = detectQuality();
    this.stage = new Stage(canvas, quality);
    const st = this.stage, scene = st.scene;
    // scroll owns the camera: no orbit controls, and touches must scroll the page
    st.controls.enabled = false;
    canvas.style.touchAction = 'auto';
    st.camera.far = 70; st.camera.updateProjectionMatrix();
    // the Stage ships a studio (floor disc, three directional lights); the gallery brings its own
    st.floor.visible = false; st.contact.visible = false;
    for (const l of [st.key, st.key.target, st.fill, st.rim]) scene.remove(l);
    st.key.castShadow = false;
    scene.background = new THREE.Color(CHARCOAL);
    scene.fog = new THREE.Fog(CHARCOAL, 5, 27);
    scene.environmentIntensity = 0.5;
    st.renderer.toneMappingExposure = 1.3;
    st.wallMats.plaster.color.set(0x2a2927);
    st.wallMats.raw.color.set(0x242321);

    this.assets = new DoorAssets(Math.min(8, st.renderer.capabilities.getMaxAnisotropy()));
    this.hemi = new THREE.HemisphereLight(LINEN, 0x1a1917, 1.7);
    this.spot = new THREE.SpotLight(0xf6efe2, 150, 16, 0.75, 0.8, 1.5);
    this.spot.castShadow = quality === 'high';
    this.spot.shadow.mapSize.set(1024, 1024);
    this.spot.shadow.bias = -0.0005; this.spot.shadow.normalBias = 0.02; this.spot.shadow.camera.near = 0.4; this.spot.shadow.camera.far = 12;
    this.spot.target = this.spotTarget;
    scene.add(this.hemi, this.spot, this.spotTarget);

    // ---- static shell: one merged stone mesh, one for the voids, instanced ribs / fins / beams / strips
    const shell = buildShell(BAYS);
    const noise = makeNoiseTexture(256, 91, [1, 1], 4);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x403e39, roughness: 0.88, bumpMap: noise, bumpScale: 0.5, envMapIntensity: 0.5 });
    const archMat = new THREE.MeshStandardMaterial({ color: 0x55524c, roughness: 0.7, envMapIntensity: 0.5 });
    const finMat = new THREE.MeshStandardMaterial({ color: 0x2c2b28, roughness: 0.7, envMapIntensity: 0.6 });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x2a2926, roughness: 0.8 });
    const voidMat = new THREE.MeshBasicMaterial({ color: 0x070706 });
    const stripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(LINEN).multiplyScalar(2.6) });
    const archGeo = buildArchGeometry();
    const finGeo = new THREE.BoxGeometry(0.06, 3.0, 0.1);
    const beamGeo = new THREE.BoxGeometry(2 * HALF, 0.14, 0.16);
    const stripGeo = new THREE.BoxGeometry(0.22, 0.02, 1.9);
    const cp = ceilingPlaces();
    const shellMesh = new THREE.Mesh(shell.stone, stoneMat);
    shellMesh.frustumCulled = false;
    const voidMesh = new THREE.Mesh(shell.voids, voidMat);
    voidMesh.frustumCulled = false;
    const arches = makeInstanced(archGeo, archMat, archZs(BAYS).map((z) => [0, 0, z] as const));
    const fins = makeInstanced(finGeo, finMat, finPlaces(BAYS));
    const beams = makeInstanced(beamGeo, beamMat, cp.beams);
    const strips = makeInstanced(stripGeo, stripMat, cp.strips);
    for (const m of [arches, fins, beams, strips]) m.frustumCulled = false;
    scene.add(shellMesh, voidMesh, arches, fins, beams, strips);
    this.cleanup.push(() => {
      for (const g of [shell.stone, shell.voids, archGeo, finGeo, beamGeo, stripGeo]) g.dispose();
      for (const m of [stoneMat, archMat, finMat, beamMat, voidMat, stripMat]) m.dispose();
      noise.dispose();
      for (const m of [arches, fins, beams, strips]) m.dispose();
    });

    // ---- floor: polished stone. high = half-res planar reflection under a rough, slightly transparent stone plane; low = glossy PBR + IBL
    const floorLen = Z_FRONT - Z_END;
    const floorGeo = new THREE.PlaneGeometry(2 * HALF, floorLen);
    const stoneTex = makeNoiseTexture(256, 5, [2, floorLen / 2.5], 4);
    const floorMat = new THREE.MeshStandardMaterial(quality === 'high'
      ? { color: 0x242320, roughness: 0.6, roughnessMap: stoneTex, metalness: 0.05, transparent: true, opacity: 0.62, envMapIntensity: 0.8 }
      : { color: 0x1f1f1d, roughness: 0.3, roughnessMap: stoneTex, metalness: 0.15, envMapIntensity: 1.5 });
    this.floorOverlay = new THREE.Mesh(floorGeo, floorMat);
    this.floorOverlay.rotation.x = -Math.PI / 2;
    this.floorOverlay.position.set(0, quality === 'high' ? 0.003 : 0, (Z_FRONT + Z_END) / 2);
    this.floorOverlay.renderOrder = 1;
    this.floorOverlay.frustumCulled = false;
    this.floorOverlay.receiveShadow = true;
    scene.add(this.floorOverlay);
    if (quality === 'high') {
      const tex = THREE.MathUtils.clamp(Math.round((innerWidth * Math.min(devicePixelRatio || 1, 1.5)) / 2), 256, 768);
      const refl = new Reflector(new THREE.PlaneGeometry(2 * HALF, floorLen), { color: 0x777772, textureWidth: tex, textureHeight: tex, multisample: 0, clipBias: 0.003 });
      refl.rotation.x = -Math.PI / 2;
      refl.position.set(0, 0, (Z_FRONT + Z_END) / 2);
      refl.frustumCulled = false;
      // keep the mirror pass cheap: no cones / dust / rain / floor overlay in the reflection
      const orig = refl.onBeforeRender.bind(refl) as unknown as (...a: unknown[]) => void;
      (refl as unknown as { onBeforeRender: (...a: unknown[]) => void }).onBeforeRender = (...a: unknown[]): void => {
        const hide = [this.cones.mesh, this.dust.points, this.rain, this.floorOverlay, this.pool];
        const was = hide.map((o) => o.visible);
        hide.forEach((o) => (o.visible = false));
        orig(...a);
        hide.forEach((o, i) => (o.visible = was[i]));
      };
      scene.add(refl);
      this.reflector = refl;
    }
    this.cleanup.push(() => { floorGeo.dispose(); floorMat.dispose(); stoneTex.dispose(); this.reflector?.geometry.dispose(); this.reflector?.dispose(); });

    // ---- fake light cones + dust (mostly visible inside the cones)
    const defs = coneDefs(BAYS);
    this.cones = makeCones(defs);
    this.coneGlow = new Float32Array(defs.length).fill(0.28);
    scene.add(this.cones.mesh);
    this.dust = makeDust(quality === 'low' ? 400 : 1500, defs);
    scene.add(this.dust.points);
    this.cleanup.push(() => { this.cones.mesh.geometry.dispose(); this.cones.material.dispose(); this.cones.mesh.dispose(); this.dust.points.geometry.dispose(); this.dust.material.dispose(); });

    // ---- door slots (lazy): each bay gets a mount; real doors are built when the camera approaches
    const baseOf = (id: string): { family: DoorFamily; color: string } => {
      const fi = FAMILY_BAYS.indexOf(id), pi = PROJECT_BAYS.indexOf(id);
      if (fi >= 0) { const f = STORY_FAMILIES[fi]; return { family: f, color: FAMILY_COLOR[f] }; }
      if (pi >= 0) { const l = GALLERY_BEATS[IDX_FINAL - 1].look.morph![pi]; return { family: l.family, color: l.color ?? FAMILY_COLOR[l.family] }; }
      const map: Record<string, { family: DoorFamily; color: string }> = {
        concealed: { family: 'concealed', color: 'lightgrey' }, sectors: { family: SECTOR_LOOKS[0].family, color: SECTOR_LOOKS[0].color },
        climate: { family: 'modern', color: 'walnut' }, mood: { family: 'concealed', color: 'beige' }, path: { family: 'modern', color: 'oak' },
        hero: { family: 'modern', color: 'walnut' },
      };
      return map[id] ?? { family: 'plain', color: 'white' };
    };
    const doorBays = BAYS.filter((b) => b.kind !== 'glass');
    this.placeholders = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 2.1, 0.06), new THREE.MeshStandardMaterial({ roughness: 0.7, envMapIntensity: 0.6 }), doorBays.length);
    this.placeholders.frustumCulled = false;
    doorBays.forEach((b, i) => {
      const mount = new THREE.Group();
      const d = bayDoorPos(b);
      mount.position.set(d.x, d.y, d.z); mount.rotation.y = d.yaw;
      scene.add(mount);
      const slot: Slot = { def: b, mount, base: baseOf(b.id), rig: null, wall: null, key: '', seen: -1, open: 0, hl: null, idx: i };
      this.slots.push(slot);
      this.placeSlab(slot, b.id !== 'hero');
    });
    this.placeholders.instanceMatrix.needsUpdate = true;
    if (this.placeholders.instanceColor) this.placeholders.instanceColor.needsUpdate = true;
    scene.add(this.placeholders);
    this.cleanup.push(() => { this.placeholders.geometry.dispose(); (this.placeholders.material as THREE.Material).dispose(); this.placeholders.dispose(); });

    // ---- the hero door: full quality; macro (statement), exploded on the plinth (anatomy), and the final door in the end wall
    const first = nicheAt(0);
    this.heroKey = first.family + '|' + first.color;
    this.heroRig = new DoorRig(storySpec(first.family, first.color), { assets: this.assets, quality, reducedMotion: reduced });
    this.heroMount.add(this.heroRig.group);
    scene.add(this.heroMount);
    const hs = this.slots.find((s) => s.def.id === 'hero')!;
    this.heroWall = new Wall(st.wallMats, { w: MOUTH.niche.w + 0.1, h: MOUTH.niche.h - MOUTH.niche.slab });
    hs.mount.add(this.heroWall.group);

    // the plinth the exploded door stands on
    this.plinth = new THREE.Mesh(new THREE.CylinderGeometry(PLINTH.r, PLINTH.r + 0.08, PLINTH.h, 48), new THREE.MeshStandardMaterial({ color: 0x3a3935, roughness: 0.6, envMapIntensity: 0.7 }));
    this.plinth.position.set(PLINTH.x, PLINTH.h / 2, PLINTH.z);
    this.plinth.receiveShadow = true;
    scene.add(this.plinth);
    this.cleanup.push(() => { this.plinth.geometry.dispose(); (this.plinth.material as THREE.Material).dispose(); });

    // ---- end wall: mashrabiya lattice (alphaMap) with the door opening, the light beyond it, the spill on the floor
    const mashTex = makeMashrabiyaTexture();
    const mashMat = new THREE.MeshStandardMaterial({ color: 0x171716, roughness: 0.9, envMapIntensity: 0.15, alphaMap: mashTex, alphaTest: 0.5, side: THREE.DoubleSide });
    const mash = new THREE.Mesh(new THREE.PlaneGeometry(2 * HALF, CEIL), mashMat);
    mash.position.set(0, CEIL / 2, Z_END);
    mash.frustumCulled = false;
    this.lightMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(LINEN).multiplyScalar(0.45), fog: false, toneMapped: false });
    const light = new THREE.Mesh(new THREE.PlaneGeometry(16, 9), this.lightMat);
    light.position.set(0, 3.2, Z_END - 4);
    const lightFloor = new THREE.Mesh(new THREE.PlaneGeometry(10, 12), this.lightMat);
    lightFloor.rotation.x = -Math.PI / 2; lightFloor.position.set(0, 0.002, Z_END - 6);
    this.glowLight = new THREE.PointLight(LINEN, 0, 9, 1.4);
    this.glowLight.position.set(0, 1.5, Z_END - 0.6);
    this.poolTex = radialTexture([[0, 'rgba(242,237,228,0.95)'], [0.45, 'rgba(242,237,228,0.32)'], [1, 'rgba(242,237,228,0)']]);
    this.poolMat = new THREE.MeshBasicMaterial({ map: this.poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 3.0), this.poolMat);
    this.pool.rotation.x = -Math.PI / 2; this.pool.position.set(0, 0.008, Z_END + 1.3);
    this.pool.renderOrder = 2;
    scene.add(mash, light, lightFloor, this.glowLight, this.pool);
    this.cleanup.push(() => { mashTex.dispose(); mash.geometry.dispose(); mashMat.dispose(); light.geometry.dispose(); lightFloor.geometry.dispose(); this.lightMat.dispose(); this.pool.geometry.dispose(); this.poolMat.dispose(); this.poolTex.dispose(); });

    // ---- the climate bay: a tall glass window with an overcast sky and the rain behind the glass
    this.glassBay = BAYS.find((b) => b.kind === 'glass')!;
    const gb = this.glassBay, gm = MOUTH.glass;
    const glassMat = new THREE.MeshStandardMaterial({ color: 0xdfe6ec, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(gm.w, gm.h), glassMat);
    glass.rotation.y = -gb.side * Math.PI / 2;
    glass.position.set(gb.side * (HALF + 0.32), gm.h / 2, gb.z);
    const skyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4a5c72), fog: false });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(gm.w + 0.2, gm.h), skyMat);
    sky.rotation.y = -gb.side * Math.PI / 2;
    sky.position.set(gb.side * (HALF + 0.62), gm.h / 2, gb.z);
    scene.add(glass, sky);
    this.bayLight = new THREE.PointLight(0xa8c8f0, 0, 9, 1.6);
    this.bayLight.position.set(gb.side * (HALF - 0.4), 2.2, gb.z);
    scene.add(this.bayLight);
    const n = quality === 'low' ? 140 : 260;
    this.rainMat = new THREE.MeshBasicMaterial({ color: 0xeaf2ff, transparent: true, opacity: 0, depthWrite: false });
    this.rain = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.006, 0.006, 0.3, 4), this.rainMat, n);
    this.rain.frustumCulled = false;
    this.rainSeed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { this.rainSeed[i * 3] = Math.random(); this.rainSeed[i * 3 + 1] = Math.random() * gm.h; this.rainSeed[i * 3 + 2] = Math.random(); }
    this.rain.visible = false;
    scene.add(this.rain);
    this.cleanup.push(() => { glass.geometry.dispose(); glassMat.dispose(); sky.geometry.dispose(); skyMat.dispose(); this.rain.geometry.dispose(); this.rainMat.dispose(); this.rain.dispose(); });

    // measuring overlay for the "path" beat (CSS2D labels, LTR layer so RTL pages don't offset them)
    this.css = new CSS2DRenderer();
    Object.assign(this.css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', direction: 'ltr' });
    this.css.domElement.classList.add('dim-layer');
    canvas.parentElement?.appendChild(this.css.domElement);
    this.dims.group.visible = false;
    this.slots.find((s) => s.def.id === 'path')!.mount.add(this.dims.group);

    canvas.addEventListener('webglcontextlost', this.onLost);
    this.syncHeroWall();
    this.request();
    // compile every shader up front (in parallel where supported) so the first scroll doesn't stall on it
    void st.renderer.compileAsync(scene, st.camera).then(() => this.request()).catch(() => { /* first render compiles instead */ });
    // the guest (~0.3 MB) loads on demand (see setProgress); on a fast, unmetered connection it is prefetched when idle
    const conn = (navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }).connection;
    if (conn?.effectiveType === '4g' && !conn.saveData) {
      this.prefetchTimer = setTimeout(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(() => this.ensureGuest(), { timeout: 4000 });
        else this.ensureGuest();
      }, 4000);
    }
  }
  private readonly pool: THREE.Mesh;

  /** the stand-in slab of a slot (visible while its real door isn't built) */
  private placeSlab(slot: Slot, show: boolean): void {
    const d = bayDoorPos(slot.def);
    this.dummy.position.set(d.x, d.y + 1.05, slot.def.z); this.dummy.rotation.set(0, d.yaw, 0);
    this.dummy.scale.setScalar(show && !slot.rig ? 1 : 0.0001);
    this.dummy.updateMatrix();
    this.placeholders.setMatrixAt(slot.idx, this.dummy.matrix);
    this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1);
    const hex = FINISH_HEX[slot.base.color] ?? 0x555450;
    this.placeholders.setColorAt(slot.idx, new THREE.Color(hex));
    this.placeholders.instanceMatrix.needsUpdate = true;
    if (this.placeholders.instanceColor) this.placeholders.instanceColor.needsUpdate = true;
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
    const np = clamp(p, 0, GALLERY_BEATS.length - 1);
    if (Math.abs(np - this.progress) > 1e-5) this.lastInput = performance.now();
    this.progress = np;
    // fetch the guest ~1.5 beats before the final beat (also covers landing / jumping straight to the end)
    if (!this.guest && !this.guestLoading && this.progress >= GUEST_LOAD_AT) this.ensureGuest();
    this.request();
  }
  setVisible(v: boolean): void { this.visible = v; if (v) this.request(); }
  /** hover / focus preview of a family; never moves the camera (scroll owns the macro movement) */
  setPreview(look: { family: DoorFamily; color?: string } | null): void { this.preview = look; this.request(); }
  setDimLabels(l: DimLabels): void { this.labels = l; this.labelsVersion++; this.request(); }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    this.width = w; this.height = h;
    this.stage.setSize(w, h);
    this.css.setSize(w, h);
    this.dust.setScale(h * this.stage.renderer.getPixelRatio() * 0.9);
    this.request();
  }

  private syncHeroWall(): void {
    if (this.heroRig.version === this.heroSeen) return;
    this.heroSeen = this.heroRig.version;
    const M = this.heroRig.frameMetrics;
    this.heroWall?.setOpening(M.outerW + 0.002, M.outerTop + 0.001, M.depth);
  }

  private again(): void { if (!this.raf && !this.disposed && this.visible) this.raf = requestAnimationFrame(this.frame); }
  private request(): void { this.dirty = true; this.again(); }

  private frame = (now: number): void => {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.last ? Math.min((now - this.last) / 1000, 0.1) : 1 / 60;
    // idle (no scroll for a moment): only the dust drifts, at ~15 fps
    if (!this.dirty && now - this.lastDraw < 66) { this.again(); return; }
    this.last = now; this.lastDraw = now; this.dirty = false;
    if (!this.reduced()) this.time += dt;
    const keep = this.apply(dt);
    this.stage.render();
    this.css.render(this.stage.scene, this.stage.camera);
    if (keep) this.again(); else this.last = 0;
  };

  // ------------------------------------------------------------------ lazy doors
  private slotSpec(s: Slot, focus: string, look: { family: DoorFamily; color: string }): DoorSpec {
    const l = s.def.id === focus ? look : s.base;
    return storySpec(l.family, l.color);
  }
  private buildSlot(s: Slot, focus: string, look: { family: DoorFamily; color: string }): void {
    const spec = this.slotSpec(s, focus, look);
    s.rig = new DoorRig(spec, { assets: this.assets, quality: 'low', reducedMotion: this.reduced });
    s.key = spec.family + '|' + spec.colorId; s.seen = -1; s.open = 0;
    s.mount.add(s.rig.group);
    s.wall = new Wall(this.stage.wallMats, { w: MOUTH[s.def.kind].w + 0.1, h: MOUTH[s.def.kind].h - MOUTH[s.def.kind].slab });
    s.mount.add(s.wall.group);
    const M = s.rig.frameMetrics;
    s.wall.setOpening(M.outerW + 0.002, M.outerTop + 0.001, M.depth);
    s.seen = s.rig.version;
    this.placeSlab(s, false);
  }
  private disposeSlot(s: Slot): void {
    if (!s.rig) return;
    s.rig.dispose(); s.wall?.dispose();
    s.rig = null; s.wall = null; s.key = ''; s.hl = null;
    this.dimsFor = this.dimsFor.startsWith(s.def.id) ? '' : this.dimsFor;
    this.placeSlab(s, true);
  }
  /** at most MAX_ALIVE niche doors: the one in focus + the nearest ahead; passed ones are disposed; builds one per frame */
  private ensureSlots(camZ: number, focus: string, look: { family: DoorFamily; color: string }): void {
    const cand = this.slots.filter((s) => s.def.id !== 'hero' && s.def.z <= camZ + 4 && s.def.z >= camZ - 24)
      .sort((a, b) => (a.def.id === focus ? -1 : b.def.id === focus ? 1 : Math.abs(a.def.z - camZ) - Math.abs(b.def.z - camZ)));
    const want = cand.slice(0, MAX_ALIVE);
    for (const s of this.slots) if (s.rig && !want.includes(s) && (s.def.z > camZ + 5.5 || this.slots.filter((x) => x.rig).length >= MAX_ALIVE)) this.disposeSlot(s);
    const next = want.find((s) => !s.rig);
    if (next && this.slots.filter((x) => x.rig).length < MAX_ALIVE) this.buildSlot(next, focus, look);
    this.pendingBuild = want.some((x) => !x.rig);
  }

  // ------------------------------------------------------------------ the frame
  /** advance `shown` toward `progress` with the camera speed capped (see followStep); true while catching up */
  private follow(dt: number): boolean {
    if (this.shown < 0 || this.reduced()) { this.shown = this.progress; return false; }
    this.shown = followStep(this.shown, this.progress, dt);
    return this.shown !== this.progress;
  }

  /** resolve the adjacent beats once and interpolate every channel; returns true while something animates on its own */
  private apply(dt: number): boolean {
    const catching = this.follow(dt);
    const p = this.shown;
    if (!this.guest && p >= GUEST_LOAD_AT) this.ensureGuest();
    const i = Math.min(GALLERY_BEATS.length - 2, Math.floor(p));
    const t = smooth01(clamp(p - i, 0, 1));
    const A = GALLERY_BEATS[i], B = GALLERY_BEATS[i + 1], a = A.world, b = B.world;
    const w = {
      open: lerp(a.open, b.open, t), explode: lerp(a.explode, b.explode, t), rain: lerp(a.rain, b.rain, t),
      glow: lerp(a.glow, b.glow, t), key: lerp(a.key, b.key, t), cool: lerp(a.cool, b.cool, t),
    };

    // discrete look (family + finish) of the door in focus — switches at beat midpoints, identical forwards and backwards
    const look = nicheAt(p, this.preview);
    const focus = focusAt(p);
    const beatLook = GALLERY_BEATS[look.beat].look;
    if (look.family !== this.lastFamily) { this.lastFamily = look.family; this.cb.onFamily?.(look.family); }

    // camera along the monotone Hermite path, parameterised by beat progress
    const c = cameraAt(p, this.cam);
    const cam = this.stage.camera;
    this.tmpP.set(c.p[0], c.p[1], c.p[2]); this.tmpT.set(c.t[0], c.t[1], c.t[2]);
    let fov = c.fov;
    // portrait viewports: never pull back (the abeam cameras stand near a wall and would end up inside it);
    // open the lens so ~70% of the landscape (16:10) horizontal view stays on screen, capped against distortion
    const aspectNow = this.width / Math.max(1, this.height);
    if (aspectNow < 1) {
      const half = THREE.MathUtils.degToRad(c.fov) / 2;
      const hHalf = Math.atan(Math.tan(half) * 1.6) * 0.7;
      fov = Math.max(c.fov, Math.min(80, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hHalf) / aspectNow))));
    }
    // composition: headline top-start, facts bottom, the subject (camera target) toward the END side of the page
    {
      const fa = A.frame ?? FRAME_DEFAULT, fb2 = B.frame ?? FRAME_DEFAULT, aspect = this.width / this.height;
      const rtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      const side = (rtl ? -1 : 1) * clamp((aspect - 0.9) * 2, 0, 1);
      const dx = lerp(fa.x, fb2.x, t) * side, dy = lerp(fa.y, fb2.y, t);
      this.fwd.subVectors(this.tmpT, this.tmpP);
      const dist = this.fwd.length(); this.fwd.divideScalar(dist || 1);
      this.rgt.crossVectors(this.fwd, this.upV).normalize(); this.upc.crossVectors(this.rgt, this.fwd);
      const hh = Math.tan(THREE.MathUtils.degToRad(fov) / 2) * dist;
      this.tmp.copy(this.rgt).multiplyScalar(dx * hh * aspect).addScaledVector(this.upc, dy * hh);
      this.tmpP.sub(this.tmp); this.tmpT.sub(this.tmp);
    }
    cam.position.copy(this.tmpP); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(this.tmpT);
    cam.updateMatrixWorld();
    const camZ = cam.position.z;

    // final beat: the guest walks up, opens the door and steps into the light (pure function of scroll)
    const gk = band(p, IDX_FINAL - 0.8, IDX_FINAL);
    let heroOpen = w.open;
    if (this.guest) {
      this.guest.visible = p > IDX_FINAL - 0.8;
      if (this.guest.root.visible) {
        const g = guestAt(gk);
        this.guest.pose({ ...g, z: g.z + Z_END, hand: 1 });
        heroOpen = g.open;
      }
    }

    // ---------------- hero door: niche → plinth (anatomy) → hidden → the end door
    const heroPlay = focus === 'hero';
    const heroLookP = p < 2.75 ? Math.min(p, 2) : IDX_FINAL;
    const hl = nicheAt(heroLookP, heroPlay ? this.preview : null);
    const hk = hl.family + '|' + hl.color;
    const heroShown = p <= 2.75 || (p >= IDX_FINAL - 2 && camZ < Z_END + 26);
    this.heroMount.visible = heroShown;
    if (heroShown) {
      if (hk !== this.heroKey) { this.heroKey = hk; this.heroRig.update(storySpec(hl.family, hl.color), false); }
      this.syncHeroWall();
      const hs = bayDoorPos(bay('hero'));
      if (p <= 2.75) {
        const m = smooth01(band(p, 1.35, 1.95));
        this.heroMount.position.set(lerp(hs.x, PLINTH.x, m), lerp(hs.y, PLINTH.h, m), lerp(bay('hero').z, PLINTH.z, m));
        this.heroMount.rotation.y = lerp(hs.yaw, 1.0, m);
      } else { this.heroMount.position.set(0, 0, Z_END + 0.03); this.heroMount.rotation.y = 0; }
      this.heroMount.updateMatrixWorld(true);
      const e = smooth01(w.explode) * 1.3;
      const r = this.heroRig;
      r.setOpen(heroOpen, false);
      r.frameGroup.position.set(0, 0, -0.55 * e);
      r.architraveGroup.position.set(0, 0.12 * e, -0.95 * e);
      r.leafCarrier.position.set(0, 0.05 * e, 0.35 * e);
      r.handleGroup.position.set(0, 0, 0.32 * e);
      r.lockGroup.position.set(0, -0.06 * e, 0.22 * e);
      r.hingeGroup.position.set(-0.22 * e, 0, 0);
    }
    this.plinth.visible = p > 1.2 && p < 2.8;
    if (this.plinth.visible) this.plinth.scale.y = smooth01(band(p, 1.2, 1.8)) * 0.999 + 0.001;
    this.wallA.setHex(a.wallHex); this.wallB.setHex(b.wallHex); this.stage.wallMats.plaster.color.lerpColors(this.wallA, this.wallB, t);

    // ---------------- niche doors (lazy, ≤3 alive)
    this.ensureSlots(camZ, focus, look);
    const pulse = this.reduced() ? 0.6 : 0.45 + 0.35 * Math.sin(this.time * 3);
    const near = 1 - Math.min(1, Math.abs(p - look.beat) * 2);
    let animating = this.pendingBuild;
    const k = 1 - Math.exp(-8 * dt);
    for (const s of this.slots) {
      const r = s.rig; if (!r) continue;
      const spec = this.slotSpec(s, focus, look);
      const key = spec.family + '|' + spec.colorId;
      if (key !== s.key) { s.key = key; r.update(spec, false); }
      if (r.version !== s.seen) {
        s.seen = r.version;
        const M = r.frameMetrics;
        s.wall?.setOpening(M.outerW + 0.002, M.outerTop + 0.001, M.depth);
      }
      const target = s.def.id === focus ? w.open : 0;
      s.open += (target - s.open) * (this.reduced() ? 1 : k);
      if (Math.abs(target - s.open) > 0.004) animating = true; else s.open = target;
      r.setOpen(s.open, false);
      const want: InstallPart | null = s.def.id === focus ? beatLook.highlight ?? null : null;
      if (want || s.hl) { r.setHighlight(want, want ? pulse * near : 0); s.hl = want; }
      if (want && !this.reduced()) animating = true;
    }

    // the path beat: measure (dimension overlay) → shape (leaf glows)
    const path = this.slots.find((s) => s.def.id === 'path')!;
    this.dims.group.visible = !!beatLook.dims && !!path.rig;
    if (path.rig && (this.dimsFor !== 'path:' + path.rig.version + ':' + this.labelsVersion)) {
      this.dimsFor = 'path:' + path.rig.version + ':' + this.labelsVersion;
      this.dims.update(path.rig.layout, path.rig.frameMetrics, roughOpening(path.rig.spec), this.labels);
    }

    // ---------------- light: one spot follows the door in focus; cones brighten under it
    const fb = bay(focus === 'hero' ? 'hero' : focus), fd = bayDoorPos(fb);
    let tx = fd.x, tz = fb.z, ty = fd.y + 1.1, sx = fd.x - fb.side * 0.7, sy = MOUTH[fb.kind].h - 0.15, sz = fb.z + 0.2;
    let coneIdx = this.slots.findIndex((s) => s.def.id === focus);
    if (focus === 'hero') {
      const hp = this.heroMount.position;
      tx = hp.x; tz = hp.z; ty = hp.y + 1.1;
      if (p > 1.6) { sx = hp.x; sy = CEIL - 0.3; sz = hp.z + 0.6; }
      if (p >= IDX_FINAL - 2) { sx = 0.2; sy = CEIL - 0.4; sz = Z_END + 2.2; tx = 0; tz = Z_END; ty = 1.1; coneIdx = -1; }
      else if (p > 1.6) coneIdx = this.cones.glow.count - 1;
    }
    const ks = this.reduced() ? 1 : 1 - Math.exp(-6 * dt);
    this.spotPos.lerp(this.tmp.set(sx, sy, sz), ks);
    this.spotAim.lerp(this.tmp.set(tx, ty, tz), ks);
    this.spot.position.copy(this.spotPos); this.spotTarget.position.copy(this.spotAim);
    this.spot.intensity = 150 * w.key;
    this.spot.color.copy(this.warmColor).lerp(this.coolColor, w.cool);
    this.hemi.intensity = 1.7 * (0.45 + 0.55 * Math.min(w.key, 1.6));
    const glowArr = this.cones.glow.array as Float32Array;
    let glowMoving = false;
    for (let ci = 0; ci < glowArr.length; ci++) {
      const tgt = ci === coneIdx ? Math.min(1.4, w.key) : 0.4;
      const nv = glowArr[ci] + (tgt - glowArr[ci]) * (this.reduced() ? 1 : k);
      if (Math.abs(nv - glowArr[ci]) > 0.002) glowMoving = true;
      glowArr[ci] = nv; this.coneGlow[ci] = nv; this.dust.setGlow(ci, nv * 1.1);
    }
    this.cones.glow.needsUpdate = true;
    (this.dust.material.uniforms['uTime'] as { value: number }).value = this.reduced() ? 0 : this.time;
    this.dust.material.uniformsNeedUpdate = true;
    if (glowMoving) animating = true;

    // the end of the corridor: light behind the lattice, brighter as the door opens; a spill on the floor
    const lit = w.glow * clamp(heroOpen * 1.4, 0, 1);
    const near3 = band(p, IDX_FINAL - 2.5, IDX_FINAL - 1);
    this.lightMat.color.copy(this.linen).multiplyScalar(0.45 + 1.0 * Math.max(lit, near3 * 0.25));
    this.poolMat.opacity = lit * 0.85;
    this.pool.visible = lit > 0.01;
    this.glowLight.intensity = 9 * lit;

    // rain behind the glass bay
    const rr = this.reduced() ? 0 : w.rain;
    this.rainMat.opacity = 0.75 * rr;
    this.rain.visible = rr > 0.01;
    this.bayLight.intensity = 26 * w.rain;
    if (this.rain.visible) {
      const gb = this.glassBay, gm = MOUTH.glass;
      for (let q = 0; q < this.rain.count; q++) {
        const sxr = this.rainSeed[q * 3], syr = this.rainSeed[q * 3 + 1], szr = this.rainSeed[q * 3 + 2];
        const y = gm.h - ((syr + this.time * (2.6 + szr * 1.6)) % gm.h);
        this.dummy.position.set(gb.side * (HALF + 0.38 + szr * 0.18), y, gb.z + (sxr - 0.5) * (gm.w - 0.2));
        this.dummy.rotation.set(0, 0, 0); this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.rain.setMatrixAt(q, this.dummy.matrix);
      }
      this.rain.instanceMatrix.needsUpdate = true;
      animating = true;
    }
    this.emitBounds(p);
    this.emitAnchors(p, look.beat, w.explode);
    // keep animating for rain, highlight pulse, the dust drift (idle frames are throttled to ~30 fps in frame())
    return catching || animating || !this.reduced();
  }

  // ------------------------------------------------------------------ screen-space outputs
  private toScreen(v: THREE.Vector3): { x: number; y: number; ok: boolean } {
    this.tmp.copy(v).project(this.stage.camera);
    const x = (this.tmp.x * 0.5 + 0.5) * this.width, y = (1 - (this.tmp.y * 0.5 + 0.5)) * this.height;
    return { x, y, ok: this.tmp.z < 1 && this.tmp.z > -1 && x > -20 && x < this.width + 20 && y > -20 && y < this.height + 20 };
  }

  /** project the hero frame's outer box to CSS pixels while the hero beat owns the screen */
  private emitBounds(p: number): void {
    if (!this.cb.onBounds) return;
    const fade = clamp(1 - p / 0.35, 0, 1);
    if (fade <= 0) { this.cb.onBounds(null); return; }
    const M = this.heroRig.frameMetrics;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (const [x, y] of [[-M.outerW / 2, 0], [M.outerW / 2, 0], [-M.outerW / 2, M.outerTop], [M.outerW / 2, M.outerTop]]) {
      v.set(x, y, M.depth / 2); this.heroMount.localToWorld(v);
      const s = this.toScreen(v);
      x0 = Math.min(x0, s.x); x1 = Math.max(x1, s.x); y0 = Math.min(y0, s.y); y1 = Math.max(y1, s.y);
    }
    this.cb.onBounds({ x: x0, y: y0, w: x1 - x0, h: y1 - y0, fade });
  }

  /** named 3D anchors of the active beat → screen px (emitted only when something moved meaningfully) */
  private emitAnchors(p: number, beat: number, explode: number): void {
    if (!this.cb.onAnchors) return;
    const id = GALLERY_BEATS[beat].id;
    const list: AnchorPoint[] = [];
    const inWindow = Math.abs(p - beat) < 0.42;
    const add = (name: string, mount: THREE.Object3D, x: number, y: number, z: number, show = true): void => {
      mount.updateWorldMatrix(true, false);
      const v = new THREE.Vector3(x, y, z); mount.localToWorld(v);
      const s = this.toScreen(v);
      list.push({ id: name, x: Math.round(s.x * 10) / 10, y: Math.round(s.y * 10) / 10, visible: show && inWindow && s.ok });
    };
    const e = smooth01(explode) * 1.3, M = this.heroRig.frameMetrics;
    if (id === 'anatomy') {
      const hm = this.heroMount;
      add('frame', hm, -M.outerW / 2, 1.25, -0.55 * e);
      add('core', hm, 0, 1.05 + 0.05 * e, 0.35 * e);
      add('skin', hm, 0.18, 1.62 + 0.05 * e, 0.35 * e + 0.023);
      add('gasket', hm, M.outerW / 2 - 0.03, 0.8, -0.55 * e);
      add('hinge', hm, -0.45 - 0.22 * e, 1.5 + 0.05 * e, 0.35 * e + 0.03);
    } else if (id === 'statement') {
      add('handle', this.heroMount, 0.36, 1.02, 0.07);
    } else if (id === 'climate') {
      add('seal', this.slots.find((s) => s.def.id === 'climate')!.mount, 0, 0.04, 0.03);
    } else if (id === 'path') {
      add('leaf', this.slots.find((s) => s.def.id === 'path')!.mount, 0.05, 1.05, 0.04);
    }
    const prev = this.anchorsOut;
    const same = prev.length === list.length && list.every((q, j) => prev[j].id === q.id && prev[j].visible === q.visible && Math.abs(prev[j].x - q.x) < 1.5 && Math.abs(prev[j].y - q.y) < 1.5);
    if (same) return;
    this.anchorsOut = list;
    this.cb.onAnchors(list);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.prefetchTimer);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    for (const s of this.slots) { s.rig?.dispose(); s.wall?.dispose(); }
    this.heroWall?.dispose();
    for (const fn of this.cleanup) fn();
    this.dims.dispose(); this.css.domElement.remove(); this.guest?.dispose();
    this.heroRig.dispose(); this.assets.dispose(); this.stage.dispose();
  }
}
