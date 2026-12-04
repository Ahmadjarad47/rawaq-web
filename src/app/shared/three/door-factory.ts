import * as THREE from 'three';
import { DOOR_COLORS } from '../../domain/catalog/product';
import { DoorLayout, DoorSpec, GlassDef, HandleDef, LockDef, PanelDef, Rect, buildDoorLayout, normalizeSpec, sameStructure } from './door-spec';
import type { InstallPart } from './install-sim';
import { DoorAssets, FinishKind, finishOf } from './procedural-textures';
import { EASE, Tween } from './timeline';

export const CM = 0.01;
const MAX_OPEN_RAD = (100 * Math.PI) / 180;
const DIM_TWEEN_MS = 420;
const COLOR_TWEEN_MS = 480;
const OPEN_TWEEN_MS = 700;

export const colorHex = (id: string): string => DOOR_COLORS.find((c) => c.id === id)?.hex ?? '#d9d4cc';

export interface DoorRigOptions {
  assets?: DoorAssets;
  /** 'low' skips glass transmission (cheaper on phones) */
  quality?: 'high' | 'low';
  /** reduced motion: every tween jumps to its end */
  reducedMotion?: () => boolean;
}

// -------------------------------------------------------------------------------- materials
class DoorMaterials {
  readonly leaf: THREE.MeshPhysicalMaterial;
  readonly edge: THREE.MeshStandardMaterial;
  readonly groove: THREE.MeshStandardMaterial;
  readonly frame: THREE.MeshPhysicalMaterial;
  readonly trim: THREE.MeshPhysicalMaterial;
  readonly metal: THREE.MeshPhysicalMaterial;
  readonly steel: THREE.MeshStandardMaterial;
  readonly dark: THREE.MeshStandardMaterial;
  readonly glass: THREE.MeshPhysicalMaterial;
  private readonly tint = new THREE.Color();
  private readonly from = new THREE.Color();
  private readonly to = new THREE.Color();
  private readonly mix = new Tween(1);
  private kind: FinishKind = 'pvc';
  private pendingKind: FinishKind | null = null;
  private readonly all: THREE.Material[];

  constructor(private readonly assets: DoorAssets, private readonly quality: 'high' | 'low') {
    const base = { envMapIntensity: 1 };
    this.leaf = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.55, metalness: 0 });
    this.frame = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.55, metalness: 0 });
    this.trim = new THREE.MeshPhysicalMaterial({ ...base, roughness: 0.55, metalness: 0 });
    this.edge = new THREE.MeshStandardMaterial({ ...base, roughness: 0.62 });
    this.groove = new THREE.MeshStandardMaterial({ ...base, roughness: 0.75 });
    this.metal = new THREE.MeshPhysicalMaterial({ color: 0xc4c7cb, metalness: 1, roughness: 0.28, clearcoat: 0.2, clearcoatRoughness: 0.3, envMapIntensity: 1.25 });
    this.steel = new THREE.MeshStandardMaterial({ color: 0xb3b7bb, metalness: 0.9, roughness: 0.38, envMapIntensity: 1.1 });
    this.dark = new THREE.MeshStandardMaterial({ color: 0x1a1816, metalness: 0.1, roughness: 0.7 });
    this.glass = new THREE.MeshPhysicalMaterial({
      color: 0xf4fbfb, metalness: 0, roughness: 0.05, ior: 1.5, thickness: 0.006, transmission: quality === 'high' ? 1 : 0,
      transparent: quality !== 'high', opacity: quality === 'high' ? 1 : 0.35, attenuationColor: new THREE.Color(0xcfe6e4), attenuationDistance: 0.6,
      specularIntensity: 1, envMapIntensity: 1.2,
    });
    this.all = [this.leaf, this.frame, this.trim, this.edge, this.groove, this.metal, this.steel, this.dark, this.glass];
  }

  setGlass(frosted: boolean): void {
    this.glass.roughness = frosted ? 0.42 : 0.04;
    if (this.quality === 'low') this.glass.opacity = frosted ? 0.72 : 0.3;
  }
  setMetal(brass: boolean): void { this.metal.color.set(brass ? 0xcaa24d : 0xc4c7cb); this.metal.roughness = brass ? 0.24 : 0.3; }

  private applyKind(kind: FinishKind): void {
    this.kind = kind;
    const t = this.assets.get(kind);
    const wood = kind === 'wood';
    for (const m of [this.leaf, this.frame, this.trim, this.edge, this.groove]) {
      m.map = t.map; m.bumpMap = t.bump; m.bumpScale = wood ? 1.6 : 0.6; m.roughnessMap = t.rough;
      m.roughness = wood ? 0.5 : 0.6;
    }
    for (const m of [this.leaf, this.frame, this.trim]) { m.clearcoat = wood ? 0.3 : 0.06; m.clearcoatRoughness = wood ? 0.35 : 0.5; }
    for (const m of [this.leaf, this.frame, this.trim, this.edge, this.groove]) m.needsUpdate = true;
  }
  private applyTint(): void {
    const c = this.tint;
    this.leaf.color.copy(c);
    this.frame.color.copy(c);
    this.trim.color.copy(c);
    this.edge.color.copy(c).multiplyScalar(0.9);
    this.groove.color.copy(c).multiplyScalar(0.6);
  }

  /** instant (initial) set */
  init(colorId: string): void {
    this.tint.set(colorHex(colorId));
    this.to.copy(this.tint);
    this.mix.jump(1);
    this.applyKind(finishOf(colorId));
    this.applyTint();
  }
  /** tinted crossfade; the grain texture swaps halfway */
  setColor(colorId: string, animate: boolean): void {
    this.to.set(colorHex(colorId));
    const kind = finishOf(colorId);
    if (!animate) { this.mix.jump(1); this.tint.copy(this.to); if (kind !== this.kind) this.applyKind(kind); this.pendingKind = null; this.applyTint(); return; }
    this.from.copy(this.tint);
    this.pendingKind = kind !== this.kind ? kind : null;
    this.mix.value = 0; this.mix.go(1, COLOR_TWEEN_MS, EASE.inOutQuad);
  }
  get animating(): boolean { return this.mix.active; }
  update(dt: number): boolean {
    if (!this.mix.active) return false;
    const act = this.mix.update(dt);
    this.tint.lerpColors(this.from, this.to, this.mix.value);
    if (this.pendingKind && this.mix.value >= 0.5) { this.applyKind(this.pendingKind); this.pendingKind = null; }
    this.applyTint();
    return act;
  }

  /** emissive pulse used by the install simulation */
  highlight(parts: readonly THREE.Material[], k: number): void {
    for (const m of this.all) {
      const mm = m as THREE.MeshStandardMaterial;
      const on = parts.includes(m) && k > 0.001;
      mm.emissive.setHex(on ? 0xffc766 : 0x000000);
      mm.emissiveIntensity = on ? k * 0.55 : 0;
    }
  }

  dispose(): void { for (const m of this.all) m.dispose(); }
}

// --------------------------------------------------------------------------------- geometry
const rectShape = (r: Rect): THREE.Shape => {
  const s = new THREE.Shape();
  s.moveTo(r.x * CM, r.y * CM); s.lineTo((r.x + r.w) * CM, r.y * CM); s.lineTo((r.x + r.w) * CM, (r.y + r.h) * CM); s.lineTo(r.x * CM, (r.y + r.h) * CM); s.closePath();
  return s;
};
const archPath = <P extends THREE.Path>(p: P, r: Rect, arch: number): P => {
  const x0 = r.x * CM, x1 = (r.x + r.w) * CM, y0 = r.y * CM, y1 = (r.y + r.h) * CM;
  p.moveTo(x0, y0); p.lineTo(x1, y0); p.lineTo(x1, y1);
  if (arch > 0) p.quadraticCurveTo((x0 + x1) / 2, y1 + 2 * arch * CM, x0, y1); else p.lineTo(x0, y1);
  p.closePath();
  return p;
};
const polyShape = (pts: [number, number][]): THREE.Shape => {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  return s;
};
/** extrusion with total thickness `depth` (metres) along +z, bevel inside the silhouette */
const extrude = (shapes: THREE.Shape | THREE.Shape[], depth: number, bevel = 0): THREE.ExtrudeGeometry => {
  const b = Math.min(bevel, depth / 2 - 1e-5);
  const g = new THREE.ExtrudeGeometry(shapes, {
    depth: Math.max(1e-4, depth - 2 * Math.max(0, b)), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 14,
  });
  if (b > 0) g.translate(0, 0, b);
  return g;
};
/** box whose UVs are in metres (so the grain scale is constant); `grain` x rotates the texture for horizontal pieces */
const worldBox = (w: number, h: number, d: number, grain: 'x' | 'y' = 'y'): THREE.BoxGeometry => {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // face order: +x -x +y -y +z -z, 4 vertices each; [u extent, v extent] per face
  const ext: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      let u = uv.getX(i) * ext[f][0], v = uv.getY(i) * ext[f][1];
      if (grain === 'x') [u, v] = [v, u];
      uv.setXY(i, u, v);
    }
  }
  return g;
};

const roundedRect = (cx: number, cy: number, w: number, h: number, r: number): THREE.Shape => {
  const s = new THREE.Shape();
  const x = cx - w / 2, y = cy - h / 2, rr = Math.min(r, w / 2, h / 2);
  s.moveTo(x + rr, y); s.lineTo(x + w - rr, y); s.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - rr); s.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(x + rr, y + h); s.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + rr); s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  return s;
};

// ------------------------------------------------------------------------------------ the rig
export class DoorRig {
  readonly group = new THREE.Group();
  readonly frameGroup = new THREE.Group();
  readonly architraveGroup = new THREE.Group();
  /** install-simulation offset wrapper around the leaf (identity otherwise) */
  readonly leafCarrier = new THREE.Group();
  readonly leafPivot = new THREE.Group();
  readonly leafBody = new THREE.Group();
  /** handle + lock, children of the leaf so they swing with it */
  readonly hardware = new THREE.Group();
  readonly handleGroup = new THREE.Group();
  readonly lockGroup = new THREE.Group();
  /** hinge knuckles + leaf flaps */
  readonly hingeGroup = new THREE.Group();

  spec: DoorSpec;
  layout!: DoorLayout;
  /** bumped on every geometry rebuild (lets the scene follow size tweens) */
  version = 0;

  private readonly assets: DoorAssets;
  private readonly ownsAssets: boolean;
  private readonly mats: DoorMaterials;
  private readonly quality: 'high' | 'low';
  private readonly reduced: () => boolean;
  private readonly geos = new Set<THREE.BufferGeometry>();
  private readonly wTween: Tween;
  private readonly hTween: Tween;
  private readonly openTween = new Tween(0);
  private disposed = false;

  constructor(spec: DoorSpec, opts: DoorRigOptions = {}) {
    this.spec = normalizeSpec(spec);
    this.quality = opts.quality ?? 'high';
    this.reduced = opts.reducedMotion ?? (() => false);
    this.ownsAssets = !opts.assets;
    this.assets = opts.assets ?? new DoorAssets();
    this.mats = new DoorMaterials(this.assets, this.quality);
    this.mats.init(this.spec.colorId);
    this.wTween = new Tween(this.spec.widthCm);
    this.hTween = new Tween(this.spec.heightCm);
    this.group.name = 'door';
    this.leafCarrier.add(this.leafPivot);
    this.leafPivot.add(this.leafBody);
    this.leafBody.add(this.hardware, this.hingeGroup);
    this.hardware.add(this.handleGroup, this.lockGroup);
    this.group.add(this.frameGroup, this.leafCarrier, this.architraveGroup);
    this.rebuild();
  }

  /** current (possibly mid-tween) spec used for geometry */
  get displaySpec(): DoorSpec { return { ...this.spec, widthCm: this.wTween.value, heightCm: this.hTween.value }; }
  get open(): number { return this.openTween.value; }
  get animating(): boolean { return this.wTween.active || this.hTween.active || this.openTween.active || this.mats.animating; }
  get latchSign(): -1 | 1 { return this.spec.opening === 'left' ? 1 : -1; }
  /** the frame / architrave / leaf materials per install part (for highlights) */
  private partMaterials(part: InstallPart): THREE.Material[] {
    const m = this.mats;
    switch (part) {
      case 'frame': return [m.frame, m.steel];
      case 'leaf': return [m.leaf, m.edge, m.groove];
      case 'hardware': return [m.metal];
      case 'architrave': return [m.trim];
      case 'door': return [m.leaf, m.edge, m.groove, m.frame, m.trim, m.metal];
      default: return [];
    }
  }
  setHighlight(part: InstallPart | null, k: number): void { this.mats.highlight(part ? this.partMaterials(part) : [], k); }

  // ------------------------------------------------------------------ public mutators
  setOpen(v: number, animate = true): void {
    const t = Math.min(1, Math.max(0, v));
    if (animate && !this.reduced()) this.openTween.go(t, OPEN_TWEEN_MS, EASE.inOutCubic); else this.openTween.jump(t);
    this.applyOpen();
  }
  setColor(colorId: string, animate = true): void {
    this.spec = { ...this.spec, colorId };
    this.mats.setColor(colorId, animate && !this.reduced());
  }
  update(next: DoorSpec, animate = true): void { updateDoor(this, next, animate); }

  /** internal: used by updateDoor */
  _apply(next: DoorSpec, animate: boolean): void {
    const n = normalizeSpec(next);
    const prev = this.spec;
    const structural = !sameStructure(prev, n);
    if (prev.colorId !== n.colorId) this.mats.setColor(n.colorId, animate && !this.reduced());
    const dimsChanged = prev.widthCm !== n.widthCm || prev.heightCm !== n.heightCm;
    this.spec = n;
    const anim = animate && !this.reduced();
    if (anim && dimsChanged) { this.wTween.go(n.widthCm, DIM_TWEEN_MS, EASE.inOutCubic); this.hTween.go(n.heightCm, DIM_TWEEN_MS, EASE.inOutCubic); }
    else { this.wTween.jump(n.widthCm); this.hTween.jump(n.heightCm); }
    if (structural || (dimsChanged && !anim)) this.rebuild();
  }

  /** advance tweens; returns true while anything is still animating (keep rendering) */
  tick(dtMs: number): boolean {
    if (this.disposed) return false;
    let moved = false;
    if (this.wTween.active || this.hTween.active) { this.wTween.update(dtMs); this.hTween.update(dtMs); this.rebuild(); moved = true; }
    if (this.openTween.active) { this.openTween.update(dtMs); this.applyOpen(); moved = true; }
    if (this.mats.update(dtMs)) moved = true;
    return moved || this.animating;
  }

  // ------------------------------------------------------------------------ building
  private track<T extends THREE.BufferGeometry>(g: T): T { this.geos.add(g); return g; }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], cast = true): THREE.Mesh {
    const me = new THREE.Mesh(this.track(g), m);
    me.castShadow = cast; me.receiveShadow = true;
    return me;
  }
  /** add `m` and (mirrored in z) a back-side twin sharing the geometry; returns both */
  private both(parent: THREE.Object3D, m: THREE.Mesh): void {
    parent.add(m);
    const back = new THREE.Mesh(m.geometry, m.material);
    back.castShadow = m.castShadow; back.receiveShadow = true;
    back.position.copy(m.position); back.position.z = -m.position.z;
    back.scale.copy(m.scale); back.scale.z = -m.scale.z;
    back.rotation.copy(m.rotation);
    parent.add(back);
  }

  private clear(g: THREE.Object3D): void { for (const c of [...g.children]) g.remove(c); }

  private rebuild(): void {
    if (this.disposed) return;
    this.version++;
    for (const g of [this.frameGroup, this.architraveGroup, this.leafBody, this.handleGroup, this.lockGroup, this.hingeGroup]) this.clear(g);
    this.leafBody.add(this.hardware, this.hingeGroup);
    for (const g of this.geos) g.dispose();
    this.geos.clear();

    const L = buildDoorLayout(this.displaySpec);
    this.layout = L;
    this.mats.setMetal(['luxury', 'decorative'].includes(L.family));
    if (L.glass) this.mats.setGlass(L.glass.frosted);
    const W = L.width * CM, H = L.height * CM, D = L.thickness * CM;
    const y0 = (L.frame.threshold + L.frame.bottomGap) * CM;
    const sliding = !!L.sliding;

    if (sliding) this.buildSlidingFrame(L, W, H, D, y0); else this.buildFrame(L, W, H, D, y0);
    this.buildLeaf(L, W, H, D);
    this.buildHardware(L, W, D);
    if (!sliding) this.buildHinges(L, W, D, y0);
    if (L.architrave) this.buildArchitrave(L, W, H, D, y0);

    // pose
    this.leafCarrier.position.set(0, 0, 0);
    if (sliding) {
      const zc = 0.02 + 0.01 + D / 2;
      this.leafPivot.position.set(0, y0, zc);
      this.leafBody.position.set(-W / 2, 0, 0);
    } else {
      this.leafPivot.position.set((L.hingeSide === 'left' ? -W / 2 : W / 2), y0, D / 2);
      this.leafBody.position.set(L.hingeSide === 'left' ? 0 : -W, 0, -D / 2);
    }
    this.applyOpen();
  }

  private applyOpen(): void {
    const L = this.layout;
    if (!L) return;
    const o = this.openTween.value;
    if (L.sliding) {
      const dir = L.hingeSide === 'left' ? -1 : 1;
      this.leafPivot.position.x = dir * L.sliding.travel * CM * o;
      this.leafPivot.rotation.y = 0;
    } else {
      this.leafPivot.rotation.y = (L.hingeSide === 'left' ? -1 : 1) * MAX_OPEN_RAD * o;
    }
  }

  private buildFrame(L: DoorLayout, W: number, H: number, D: number, y0: number): void {
    const f = L.frame, t = f.lining * CM, depth = f.depth * CM, gap = f.gap * CM;
    const wi = W / 2 + gap;
    const top = y0 + H + gap + t;
    const mat = this.mats.frame;
    const left = this.mesh(worldBox(t, top, depth), mat); left.position.set(-(wi + t / 2), top / 2, 0);
    const right = this.mesh(worldBox(t, top, depth), mat); right.position.set(wi + t / 2, top / 2, 0);
    const head = this.mesh(worldBox(2 * wi, t, depth, 'x'), mat); head.position.set(0, y0 + H + gap + t / 2, 0);
    this.frameGroup.add(left, right, head);
    if (!f.hidden) {
      // door stops on the closing (back) side
      const sw = (1.6 * CM) + gap, st = 1.0 * CM, sz = -D / 2 - st / 2;
      const sl = this.mesh(worldBox(sw, top - t, st), mat); sl.position.set(-(wi - sw / 2), (top - t) / 2, sz);
      const sr = this.mesh(worldBox(sw, top - t, st), mat); sr.position.set(wi - sw / 2, (top - t) / 2, sz);
      const sh = this.mesh(worldBox(2 * wi - 2 * sw, sw, st, 'x'), mat); sh.position.set(0, y0 + H + gap - sw / 2, sz);
      this.frameGroup.add(sl, sr, sh);
    }
    const th = this.mesh(worldBox(2 * wi, f.threshold * CM, 8 * CM, 'x'), this.mats.steel);
    th.position.set(0, (f.threshold * CM) / 2, 0);
    this.frameGroup.add(th);
    // strike plate on the latch jamb
    if (L.handle || L.lock) {
      const ly = (L.handle?.y ?? L.lock!.y) * CM + y0;
      const s = this.mesh(new THREE.BoxGeometry(0.003, 0.16, 0.024), this.mats.metal);
      s.position.set(this.latchSignWorld(L) * (wi - 0.0015), ly, 0);
      this.frameGroup.add(s);
    }
  }

  private latchSignWorld(L: DoorLayout): number { return L.hingeSide === 'left' ? 1 : -1; }

  private buildSlidingFrame(L: DoorLayout, W: number, H: number, D: number, y0: number): void {
    const f = L.frame, gap = f.gap * CM;
    const wi = W / 2 + gap;
    const hh = y0 + H + gap;
    const pw = 2 * W + 0.18, ph = hh + 0.09, pd = 0.04;
    // wall cladding panel with the doorway cut out (single U-shaped outline)
    const shape = polyShape([[-pw / 2, 0], [-pw / 2, ph], [pw / 2, ph], [pw / 2, 0], [wi, 0], [wi, hh], [-wi, hh], [-wi, 0]]);
    const g = extrude(shape, pd, 0.002);
    g.translate(0, 0, -pd / 2);
    const panel = this.mesh(g, this.mats.frame);
    this.frameGroup.add(panel);
    const railLen = L.sliding!.railLength * CM;
    const zc = 0.02 + 0.01 + D / 2;
    const rail = this.mesh(worldBox(railLen, 0.035, 0.05, 'x'), this.mats.steel);
    rail.position.set(0, ph - 0.0175 - 0.005, zc);
    // rail support brackets back to the panel
    const br = this.mesh(worldBox(railLen, 0.02, zc - 0.02 + 0.0001, 'x'), this.mats.steel);
    br.position.set(0, ph - 0.0175 - 0.005, (zc + 0.02) / 2 - 0.0);
    const th = this.mesh(worldBox(2 * wi, f.threshold * CM, 6 * CM, 'x'), this.mats.steel);
    th.position.set(0, (f.threshold * CM) / 2, 0);
    // floor guide
    const guide = this.mesh(worldBox(0.02, 0.012, 0.012), this.mats.dark);
    guide.position.set(0, 0.006, zc);
    this.frameGroup.add(rail, br, th, guide);
  }

  private buildArchitrave(L: DoorLayout, W: number, H: number, D: number, y0: number): void {
    const a = L.architrave!;
    const aw = a.width * CM, ad = a.depth * CM;
    if (L.sliding) {
      // fascia covering the rail
      const railLen = L.sliding.railLength * CM;
      const hh = y0 + H + L.frame.gap * CM;
      const zc = 0.02 + 0.01 + D / 2;
      const fa = this.mesh(worldBox(railLen + 0.02, 0.07, 0.012, 'x'), this.mats.trim);
      fa.position.set(0, hh + 0.09 - 0.035, zc + 0.025 + 0.006);
      this.architraveGroup.add(fa);
      return;
    }
    const f = L.frame;
    const wi = W / 2 + f.gap * CM + 0.004;
    const wo = wi + aw;
    const hInner = y0 + H + f.gap * CM + 0.004;
    const ho = hInner + aw;
    const pts: [number, number][] = [[-wo, 0], [-wo, ho], [wo, ho], [wo, 0], [wi, 0], [wi, hInner], [-wi, hInner], [-wi, 0]];
    const g = extrude(polyShape(pts), ad, 0.0035);
    const m = this.mesh(g, this.mats.trim);
    m.position.z = (f.depth * CM) / 2;
    this.both(this.architraveGroup, m);
  }

  private buildLeaf(L: DoorLayout, W: number, H: number, D: number): void {
    const body = this.leafBody;
    const faceMats = [this.mats.leaf, this.mats.edge];
    const outline = (): THREE.Shape => rectShape({ x: 0, y: 0, w: L.width, h: L.height });
    const glassHole = (): THREE.Path | null => (L.glass ? this.hole(L.glass.rect) : null);
    const cuts = L.grooves.length > 0 || !!L.glass;
    const place = (m: THREE.Mesh, z: number): THREE.Mesh => { m.position.z = z; return m; };

    if (!cuts) {
      const g = extrude(outline(), D, 0.0012);
      g.translate(0, 0, -D / 2);
      body.add(this.mesh(g, faceMats));
    } else {
      const gd = L.grooveDepth * CM;
      // core slab (holds the groove floors)
      const core = outline(); const ch = glassHole(); if (ch) core.holes.push(ch);
      const cg = extrude(core, D - 2 * gd + 0.0004, 0); cg.translate(0, 0, -D / 2 + gd - 0.0002);
      body.add(this.mesh(cg, [this.mats.groove, this.mats.edge]));
      // routed skin (front), mirrored for the back
      const skin = outline(); const sh = glassHole(); if (sh) skin.holes.push(sh);
      const islands: THREE.Shape[] = [];
      for (const gr of L.grooves) {
        if (gr.kind === 'ring') {
          skin.holes.push(this.hole(gr.rect));
          const r = gr.rect, s = gr.stroke;
          islands.push(rectShape({ x: r.x + s, y: r.y + s, w: r.w - 2 * s, h: r.h - 2 * s }));
        } else skin.holes.push(this.hole(gr.rect));
      }
      const skinGeo = extrude(skin, gd, Math.min(0.0008, gd / 3));
      const skinMesh = this.mesh(skinGeo, faceMats);
      place(skinMesh, D / 2 - gd);
      this.both2(body, skinMesh, -D / 2 + gd);
      if (islands.length) {
        const ig = extrude(islands, gd, Math.min(0.0008, gd / 3));
        const im = this.mesh(ig, faceMats);
        place(im, D / 2 - gd);
        this.both2(body, im, -D / 2 + gd);
      }
    }

    // raised panels / mouldings
    for (const p of L.panels) this.buildPanel(body, p, D);
    // brass inlays
    for (const r of L.inlays) {
      const b = this.mesh(new THREE.BoxGeometry(r.w * CM, r.h * CM, 0.0016), this.mats.metal, false);
      const rise = (L.panels[0]?.rise ?? 1) * CM;
      b.position.set((r.x + r.w / 2) * CM, (r.y + r.h / 2) * CM, D / 2 + rise + 0.0007);
      this.both(body, b);
    }
    if (L.glass) this.buildGlass(body, L.glass, D);
    if (L.sliding) {
      for (const rx of L.sliding.rollers) {
        const r = this.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.06, 16), this.mats.steel);
        r.position.set(rx * CM, H + 0.027, 0);
        body.add(r);
      }
    }
  }

  /** mirrored back-side twin whose z is explicit (geometry is z-positive extrusion) */
  private both2(parent: THREE.Object3D, m: THREE.Mesh, zBack: number): void {
    parent.add(m);
    const back = new THREE.Mesh(m.geometry, m.material);
    back.castShadow = true; back.receiveShadow = true;
    back.scale.z = -1;
    back.position.z = zBack;
    parent.add(back);
  }

  private hole(r: Rect): THREE.Path { return archPath(new THREE.Path(), r, 0); }

  private buildPanel(body: THREE.Object3D, p: PanelDef, D: number): void {
    const faceMats = [this.mats.leaf, this.mats.edge];
    const rise = p.rise * CM;
    const sink = 0.0004;
    if (p.kind === 'slab') {
      const sh = archPath(new THREE.Shape(), p.rect, p.arch);
      const m = this.mesh(extrude(sh, rise + sink, 0.0016), faceMats);
      m.position.z = D / 2 - sink;
      this.both(body, m);
      return;
    }
    const rw = p.ringWidth;
    const outer = archPath(new THREE.Shape(), p.rect, p.arch);
    const innerRect: Rect = { x: p.rect.x + rw, y: p.rect.y + rw, w: p.rect.w - 2 * rw, h: p.rect.h - 2 * rw };
    const innerArch = Math.max(0, p.arch - rw * 0.6);
    outer.holes.push(archPath(new THREE.Path(), innerRect, innerArch));
    const ring = this.mesh(extrude(outer, rise + sink, 0.0018), faceMats);
    ring.position.z = D / 2 - sink;
    this.both(body, ring);
    const field = archPath(new THREE.Shape(), { ...innerRect, x: innerRect.x + 0.6, y: innerRect.y + 0.6, w: innerRect.w - 1.2, h: innerRect.h - 1.2 }, innerArch);
    const fm = this.mesh(extrude(field, rise * 0.4 + sink, 0.0008), faceMats);
    fm.position.z = D / 2 - sink;
    this.both(body, fm);
  }

  private buildGlass(body: THREE.Object3D, g: GlassDef, D: number): void {
    const r = g.rect;
    const pane = this.mesh(new THREE.BoxGeometry(r.w * CM + 0.006, r.h * CM + 0.006, 0.006), this.mats.glass, false);
    pane.position.set((r.x + r.w / 2) * CM, (r.y + r.h / 2) * CM, 0);
    pane.castShadow = false;
    body.add(pane);
    // glazing beads
    const b = g.bead;
    const outer = rectShape({ x: r.x - b, y: r.y - b, w: r.w + 2 * b, h: r.h + 2 * b });
    outer.holes.push(this.hole({ x: r.x + 0.4, y: r.y + 0.4, w: r.w - 0.8, h: r.h - 0.8 }));
    const bead = this.mesh(extrude(outer, 0.006, 0.0012), [this.mats.leaf, this.mats.edge]);
    bead.position.z = D / 2 - 0.0008;
    this.both(body, bead);
  }

  // ---------------------------------------------------------------------- hardware
  private buildHardware(L: DoorLayout, W: number, D: number): void {
    const dir = L.hingeSide === 'left' ? -1 : 1; // lever points towards the hinge side
    if (L.handle) this.buildHandle(L.handle, dir, D);
    if (L.lock) this.buildLock(L.lock, L, dir, D);
    // sliding leaves have no leaf-edge latch; hinged ones get the latch faceplate on the edge
    if (!L.sliding && (L.handle || L.lock)) {
      const y = (L.handle?.y ?? L.lock!.y) * CM;
      const p = this.mesh(new THREE.BoxGeometry(0.0025, 0.16, 0.024), this.mats.metal);
      p.position.set(L.latchX * CM - (L.hingeSide === 'left' ? 0.00125 : -0.00125), y, 0);
      this.lockGroup.add(p);
    }
  }

  private buildHandle(h: HandleDef, dir: number, D: number): void {
    const x = h.x * CM, y = h.y * CM, front = D / 2;
    const grp = (): THREE.Group => { const g = new THREE.Group(); g.position.set(x, y, front); return g; };
    const metal = this.mats.metal;
    const mk = (g: THREE.BufferGeometry, m: THREE.Material, pos: [number, number, number], rot?: [number, number, number]): THREE.Mesh => {
      const me = this.mesh(g, m); me.position.set(...pos); if (rot) me.rotation.set(...rot); return me;
    };
    const faces: THREE.Group[] = [grp(), grp()];
    const build = (g: THREE.Group, back: boolean): void => {
      if (h.style === 'lever') {
        g.add(mk(new THREE.CylinderGeometry(0.026, 0.028, 0.009, 40), metal, [0, 0, 0.0045], [Math.PI / 2, 0, 0]));
        g.add(mk(new THREE.CylinderGeometry(0.0072, 0.0085, 0.03, 20), metal, [0, 0, 0.022], [Math.PI / 2, 0, 0]));
        const len = h.length * CM;
        const lever = new THREE.Shape();
        const hw = 0.0095, r0 = 0.014;
        lever.absarc(0, 0, r0, Math.PI / 2, (Math.PI * 3) / 2, false);
        lever.lineTo(len - hw, -hw); lever.absarc(len - hw, 0, hw, -Math.PI / 2, Math.PI / 2, false); lever.lineTo(0, r0);
        const lg = extrude(lever, 0.016, 0.003);
        const lm = mk(lg, metal, [0, 0, 0.032]); lm.scale.x = dir;
        g.add(lm);
      } else if (h.style === 'bar' || h.style === 'pull') {
        const len = h.length * CM, r = h.style === 'pull' ? 0.013 : 0.0095;
        const off = h.style === 'pull' ? 0.05 : 0.038;
        const sp = len / 2 - (h.style === 'pull' ? 0.09 : 0.05);
        for (const s of [-1, 1]) g.add(mk(new THREE.CylinderGeometry(0.0055, 0.0065, off, 16), metal, [0, s * sp, off / 2], [Math.PI / 2, 0, 0]));
        g.add(mk(new THREE.CapsuleGeometry(r, Math.max(0.01, len - 2 * r), 6, 20), metal, [0, 0, off + r - 0.002]));
      } else {
        // recessed flush pull: brass rim + dark cup
        const w = 0.034, hh = h.length * CM;
        const rimShape = roundedRect(0, 0, w + 0.012, hh + 0.012, 0.009);
        rimShape.holes.push(new THREE.Path(roundedRect(0, 0, w, hh, 0.007).getPoints(10)));
        g.add(mk(extrude(rimShape, 0.004, 0.0006), metal, [0, 0, -0.0004]));
        const cup = mk(extrude(roundedRect(0, 0, w, hh, 0.007), 0.002, 0), this.mats.dark, [0, 0, 0.0001]);
        cup.castShadow = false;
        g.add(cup);
      }
      if (back) g.scale.z = -1;
    };
    build(faces[0], false);
    build(faces[1], true);
    faces[1].position.z = -front;
    this.handleGroup.add(faces[0], faces[1]);
  }

  private buildLock(k: LockDef, L: DoorLayout, dir: number, D: number): void {
    const x = k.x * CM, y = k.y * CM, front = D / 2;
    for (const back of [false, true]) {
      const g = new THREE.Group();
      g.position.set(x, y, back ? -front : front);
      if (back) g.scale.z = -1;
      if (k.kind === 'latch') {
        const d = this.mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.003, 28), this.mats.dark);
        d.rotation.x = Math.PI / 2; d.position.z = 0.0008;
        g.add(d);
      } else {
        const plate = this.mesh(extrude(roundedRect(0, 0, 0.03, 0.095, 0.012), 0.005, 0.0008), this.mats.metal);
        g.add(plate);
        const cyl = this.mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 28), this.mats.steel);
        cyl.rotation.x = Math.PI / 2; cyl.position.set(0, 0.012, 0.0065); g.add(cyl);
        const slot = this.mesh(new THREE.BoxGeometry(0.0022, 0.009, 0.0012), this.mats.dark, false);
        slot.position.set(0, 0.012, 0.0086); g.add(slot);
        const bar = this.mesh(new THREE.BoxGeometry(0.012, 0.0012, 0.0012), this.mats.dark, false);
        bar.position.set(0, -0.02, 0.0056); g.add(bar);
      }
      this.lockGroup.add(g);
    }
    void L; void dir;
  }

  private buildHinges(L: DoorLayout, W: number, D: number, y0: number): void {
    const edgeX = L.hingeX * CM;
    const sgn = L.hingeSide === 'left' ? 1 : -1; // towards the inside of the leaf
    for (const yy of L.hingeY) {
      // knuckle sits on the pivot axis; the flap screws onto the leaf's front face
      const knuckle = this.mesh(new THREE.CylinderGeometry(0.0062, 0.0062, 0.095, 18), this.mats.steel);
      knuckle.position.set(edgeX, yy * CM, D / 2 + 0.0005);
      this.hingeGroup.add(knuckle);
      const flap = this.mesh(new THREE.BoxGeometry(0.03, 0.093, 0.0024), this.mats.steel);
      flap.position.set(edgeX + sgn * 0.0155, yy * CM, D / 2 + 0.0012);
      this.hingeGroup.add(flap);
      const cap = this.mesh(new THREE.CylinderGeometry(0.0072, 0.0072, 0.004, 18), this.mats.steel);
      cap.position.set(edgeX, yy * CM + 0.0495, D / 2 + 0.0005);
      this.hingeGroup.add(cap);
    }
    void W; void y0;
  }

  /** world-space top of the frame (m) and its footprint, for the install scene and camera */
  get frameMetrics(): { innerW: number; outerW: number; innerTop: number; outerTop: number; depth: number; y0: number } {
    const L = this.layout, f = L.frame;
    const y0 = (f.threshold + f.bottomGap) * CM;
    const innerW = L.width * CM + 2 * f.gap * CM;
    const innerTop = y0 + L.height * CM + f.gap * CM;
    return { innerW, outerW: innerW + 2 * f.lining * CM, innerTop, outerTop: innerTop + f.lining * CM, depth: f.depth * CM, y0 };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    this.geos.clear();
    this.mats.dispose();
    if (this.ownsAssets) this.assets.dispose();
  }
}

export function createDoor(spec: DoorSpec, opts: DoorRigOptions = {}): DoorRig { return new DoorRig(spec, opts); }

/** Applies a new spec: structural changes rebuild, size changes tween, colour crossfades. */
export function updateDoor(rig: DoorRig, spec: DoorSpec, animate = true): void { rig._apply(spec, animate); }
