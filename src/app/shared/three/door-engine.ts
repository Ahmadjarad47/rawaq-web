import * as THREE from 'three';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { colorHexOf } from '../../domain/catalog/product';
import { DimLabels, DimensionRig } from './dimensions';
import { GulfCharacter } from './character';
import { DoorRig, updateDoor } from './door-factory';
import { DoorSpec, normalizeSpec, roughOpening } from './door-spec';
import { applyTint, disposeModel, fitToDoor, loadGlb, materialsOf } from './glb-model';
import { InstallScene } from './install-scene';
import { InstallSim, poseToVectors, stepIndexAt } from './install-sim';
import { applyWoodPhoto } from './photo-textures';
import { DoorAssets } from './procedural-textures';
import { Quality, Stage, detectQuality } from './scene-kit';
import { EASE, Tween } from './timeline';

export type ViewerMode = 'orbit' | 'install';
export type ViewPreset = 'front' | 'angle' | 'side';

export interface InstallState { time: number; total: number; playing: boolean; step: number; speed: number }

export interface SnapLook {
  night?: boolean;
  wallHex?: number;
  /** camera azimuth offset, radians (0 = straight on) */
  az?: number;
  /** camera elevation, radians */
  el?: number;
  /** distance multiplier (<1 = closer) */
  dist?: number;
  /** move the door sideways in frame (metres; + moves it towards the start side) */
  shift?: number;
  /** light multiplier for dark finishes / doors without a wall */
  boost?: number;
  /** open the leaf this far (0..1) */
  open?: number;
}

export interface EngineCallbacks {
  onInstall?: (s: InstallState) => void;
  onInteract?: () => void;
  onContextLost?: () => void;
  onOpen?: (open: boolean) => void;
}
export interface EngineOptions {
  quality?: Quality;
  reducedMotion: () => boolean;
  wall: boolean;
  autoRotate: boolean;
  unit: string;
  labels?: DimLabels;
}

/** Everything three-related for one viewer: stage + door rig + install room + render-on-demand loop. */
export class DoorEngine {
  readonly sim = new InstallSim();
  private readonly stage: Stage;
  private readonly rig: DoorRig;
  private readonly assets: DoorAssets;
  private readonly install: InstallScene;
  private readonly dims = new DimensionRig();
  private readonly css: CSS2DRenderer;
  private dimsOn = false;
  private guest: GulfCharacter | null = null;
  private guestLoading = false;
  private personOn = false;
  private labels: DimLabels;
  private readonly cb: EngineCallbacks;
  private readonly quality: Quality;
  private readonly reduced: () => boolean;

  private spec: DoorSpec;
  private mode: ViewerMode = 'orbit';
  private wallOn: boolean;
  private autoRotate: boolean;
  private raf = 0;
  private last = 0;
  private active = true;
  private disposed = false;
  private interacted = false;
  private followCamera = true;
  private installDirty = false;
  private seenVersion = -1;
  private lastNotify = 0;
  private lastStep = -1;
  private lastPlaying = false;
  private swayStart = -1;
  private swayPrev = 0;
  private opened = false;
  private width = 1;
  private height = 1;

  /** the uploaded GLB shown instead of the generated door in the 3D view (the install simulation keeps the generated one) */
  private model: THREE.Group | null = null;
  private modelUrl: string | null = null;
  /** the model's own colours, so a new tint (or none) starts from them */
  private readonly modelColors = new Map<THREE.Material, THREE.Color>();
  private tintMaterial: string | null = null;
  /** bumped by every setModel call: an older load that settles late is dropped */
  private modelToken = 0;
  private modelLoad: { url: string; done: Promise<boolean> } | null = null;

  private readonly camK = new Tween(1);
  private readonly camFrom = { p: new THREE.Vector3(), t: new THREE.Vector3() };
  private readonly camTo = { p: new THREE.Vector3(), t: new THREE.Vector3() };
  private readonly onChange = (): void => this.request();
  private readonly onStart = (): void => {
    this.interacted = true;
    this.swayStart = -1;
    this.followCamera = false;
    this.camK.jump(1);
    this.cb.onInteract?.();
  };
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.cb.onContextLost?.(); };
  private readonly frame = (now: number): void => this.tick(now);

  constructor(canvas: HTMLCanvasElement, spec: DoorSpec, opts: EngineOptions, cb: EngineCallbacks = {}) {
    this.cb = cb;
    this.reduced = opts.reducedMotion;
    this.quality = opts.quality ?? detectQuality();
    this.wallOn = opts.wall;
    this.autoRotate = opts.autoRotate;
    this.spec = normalizeSpec(spec);
    this.stage = new Stage(canvas, this.quality);
    this.assets = new DoorAssets(Math.min(8, this.stage.renderer.capabilities.getMaxAnisotropy()));
    this.rig = new DoorRig(this.spec, { assets: this.assets, quality: this.quality, reducedMotion: this.reduced });
    this.stage.scene.add(this.rig.group);
    applyWoodPhoto(this.assets, () => this.request());
    this.install = new InstallScene(this.stage, this.rig, this.sim);
    this.install.setUnit(opts.unit);
    this.labels = opts.labels ?? { unit: opts.unit, opening: '', swing: '', person: '175' };
    // CSS2D layer for crisp dimension labels, stacked over the canvas (never catches pointer events)
    this.css = new CSS2DRenderer();
    // direction:ltr — CSS2D positions labels from the left edge; in an RTL page they would otherwise be offset from the right
    Object.assign(this.css.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', direction: 'ltr' });
    this.css.domElement.classList.add('dim-layer');
    canvas.parentElement?.appendChild(this.css.domElement);
    this.dims.group.visible = false;
    this.stage.scene.add(this.dims.group, this.dims.person);

    canvas.addEventListener('webglcontextlost', this.onLost);
    this.stage.controls.addEventListener('change', this.onChange);
    this.stage.controls.addEventListener('start', this.onStart);

    this.syncGeometry();
    this.goHome(false);
    this.swayStart = this.canSway() ? 0 : -1;
    this.request();
  }

  // ------------------------------------------------------------------ public API
  /**
   * One-off still at an exact pixel size (dev render studio). Use a dedicated engine: it stops the live loop,
   * switches the stage to the evening look and leaves the canvas at `w x h`.
   */
  async snapshot(w: number, h: number, look: SnapLook = {}): Promise<Blob> {
    const st = this.stage;
    this.setActive(false);
    st.renderer.setPixelRatio(1);
    st.setSize(w, h);
    this.width = w; this.height = h;
    this.rig.setOpen(look.open ?? 0, false);
    this.syncGeometry(true);
    if (look.night) st.applyNight(look.wallHex, look.boost);
    if (st.wall) { const M = this.rig.frameMetrics; st.setWall(null); st.setWall({ w: M.outerW + 0.002, h: M.outerTop + 0.001, t: M.depth }, { w: 14, h: 4.6 }); }
    const home = this.home();
    const off = home.position.clone().sub(home.target);
    const sph = new THREE.Spherical().setFromVector3(off);
    sph.theta = (look.az ?? 0.18) ; sph.phi = Math.PI / 2 - (look.el ?? 0.06); sph.radius *= look.dist ?? 1;
    const tgt = home.target.clone(); tgt.x += look.shift ?? 0;
    st.camera.position.copy(tgt).add(new THREE.Vector3().setFromSpherical(sph));
    st.camera.lookAt(tgt);
    st.render();
    const blob = await new Promise<Blob | null>((res) => st.canvas.toBlob(res, 'image/webp', 0.88));
    if (!blob) throw new Error('snapshot failed');
    return blob;
  }

  get currentMode(): ViewerMode { return this.mode; }
  get isOpen(): boolean { return this.opened; }
  /** true while an uploaded model stands in for the generated door */
  get hasModel(): boolean { return !!this.model; }

  setSpec(spec: DoorSpec, animate = true): void {
    const next = normalizeSpec(spec);
    const dimsChanged = next.widthCm !== this.spec.widthCm || next.heightCm !== this.spec.heightCm;
    this.spec = next;
    if (this.model) {
      if (dimsChanged) fitToDoor(this.model, next.widthCm, next.heightCm);
      this.applyModelTint();
    }
    if (this.mode === 'install') {
      updateDoor(this.rig, { ...next, frame: true }, false);
      this.install.rebuild();
    } else {
      updateDoor(this.rig, next, animate && !this.reduced());
      if (dimsChanged && !this.interacted) this.goHome(true);
      else this.updateLimits();
      if (!this.interacted && this.canSway()) this.swayStart = 0;
    }
    this.syncGeometry();
    this.request();
  }

  setMode(mode: ViewerMode): void {
    if (mode === this.mode || this.disposed) return;
    this.mode = mode;
    this.camK.jump(1);
    if (mode === 'install') {
      this.opened = false;
      this.stage.setWall(null);
      updateDoor(this.rig, { ...this.spec, frame: true }, false);
      this.install.enter();
      this.loadGuest();
      this.sim.pause(); this.sim.seek(0);
      this.followCamera = true;
      this.stage.controls.minPolarAngle = 0.2;
      this.stage.controls.minAzimuthAngle = -2.6; this.stage.controls.maxAzimuthAngle = 2.6;
      this.applyInstall(true);
      this.applyOverlays();
      this.syncModelVisibility();
    } else {
      this.syncModelVisibility();
      this.install.exit();
      this.sim.pause();
      updateDoor(this.rig, this.spec, false);
      this.rig.setOpen(0, false);
      this.stage.controls.minPolarAngle = 0.35;
      this.interacted = false;
      this.syncGeometry(true);
      this.goHome(!this.reduced());
      if (this.canSway()) this.swayStart = 0;
      this.notifyInstall(true);
      this.applyOverlays();
    }
    this.request();
  }

  setWall(on: boolean): void {
    if (on === this.wallOn) return;
    this.wallOn = on;
    this.syncGeometry(true);
    this.updateLimits();
    this.request();
  }
  setAutoRotate(on: boolean): void { this.autoRotate = on; if (!on) this.swayStart = -1; else if (this.canSway() && !this.interacted) this.swayStart = 0; this.request(); }
  setUnit(u: string): void { this.install.setUnit(u); this.labels = { ...this.labels, unit: u }; this.updateDims(); this.request(); }
  setLabels(l: DimLabels): void { this.labels = l; this.updateDims(); this.request(); }
  /** show the architectural annotations (sizes, rough opening, swing arc) */
  setDimensions(on: boolean): void {
    if (on === this.dimsOn) return;
    this.dimsOn = on; this.applyOverlays();
    if (!this.interacted && this.mode === 'orbit') this.goHome(!this.reduced());
    this.request();
  }
  /** show a 1.75 m person beside the door for scale */
  setPerson(on: boolean): void { this.personOn = on; this.applyOverlays(); this.request(); }
  /** glide to a preset viewpoint (keeps the user's distance) */
  setView(v: ViewPreset): void {
    if (this.mode !== 'orbit') return;
    const h = this.home();
    const az = v === 'front' ? 0 : v === 'side' ? 1.3 : 0.42, el = v === 'side' ? 0.06 : 0.1;
    const dist = h.position.distanceTo(h.target) * (v === 'side' ? 0.85 : 1);
    const p = new THREE.Vector3(h.target.x + dist * Math.sin(az) * Math.cos(el), h.target.y + dist * Math.sin(el), h.target.z + dist * Math.cos(az) * Math.cos(el));
    this.interacted = true; this.swayStart = -1;
    this.moveCamera(p, h.target, !this.reduced());
    this.request();
  }

  /**
   * Shows an uploaded GLB in place of the generated door (`url` null = back to the generated door); `tintMaterial` is the material
   * recoloured with the spec colour (null = the model keeps its own colours). Never rejects: resolves false when the model cannot be
   * shown (load or parse error, a model with nothing in it, or a newer call or dispose overtook it), and the generated door stays.
   */
  setModel(url: string | null, tintMaterial: string | null): Promise<boolean> {
    if (this.disposed) return Promise.resolve(false);
    this.tintMaterial = tintMaterial;
    // the same model already on its way picks up the new tint when it lands
    if (url && this.modelLoad?.url === url) return this.modelLoad.done;
    const token = ++this.modelToken;
    this.modelLoad = null;
    if (url && url === this.modelUrl && this.model) { this.applyModelTint(); this.request(); return Promise.resolve(true); }
    if (!url) { this.dropModel(); return Promise.resolve(true); }
    const done = this.loadModel(url, token);
    this.modelLoad = { url, done };
    return done;
  }

  private async loadModel(url: string, token: number): Promise<boolean> {
    const current = (): boolean => !this.disposed && token === this.modelToken;
    let root: THREE.Group | null = null;
    try {
      root = await loadGlb(url);
      if (!current()) { disposeModel(root); return false; }
      fitToDoor(root, this.spec.widthCm, this.spec.heightCm);
      root.name = 'uploaded-model';
      root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.dropModel();
      for (const m of materialsOf(root)) {
        const c = (m as THREE.MeshStandardMaterial).color;
        if (c?.isColor) this.modelColors.set(m, c.clone());
      }
      this.model = root; this.modelUrl = url;
      this.stage.scene.add(root);
      this.applyModelTint();
      this.syncModelVisibility();
      this.request();
      return true;
    } catch (err) {
      console.warn('[door-viewer] 3D model unavailable, showing the generated door', err);
      if (root && root !== this.model) disposeModel(root);
      if (current()) this.dropModel();
      return false;
    } finally {
      if (token === this.modelToken) this.modelLoad = null;
    }
  }

  /** back to the model's own colours, then the spec colour on the tint material (an unknown colour leaves the model as it is) */
  private applyModelTint(): void {
    if (!this.model) return;
    for (const [m, c] of this.modelColors) (m as THREE.MeshStandardMaterial).color.copy(c);
    const hex = colorHexOf(this.spec.colorId);
    if (this.tintMaterial && hex) applyTint(this.model, this.tintMaterial, hex);
  }

  /** the model stands in for the door in the 3D view only; the install simulation builds the generated door part by part */
  private syncModelVisibility(): void {
    const show = !!this.model && this.mode === 'orbit';
    if (this.model) this.model.visible = show;
    this.rig.group.visible = !show;
  }

  private dropModel(): void {
    if (this.model) disposeModel(this.model);
    this.model = null; this.modelUrl = null;
    this.modelColors.clear();
    this.syncModelVisibility();
    this.request();
  }

  /** the person for the last install step loads the first time the simulation is opened */
  private loadGuest(): void {
    if (this.guest || this.guestLoading) return;
    this.guestLoading = true;
    GulfCharacter.load().then((g) => {
      if (this.disposed) { g.dispose(); return; }
      this.guest = g;
      this.stage.scene.add(g.root);
      this.install.setGuest(g);
      this.request();
    }).catch((err) => console.warn('[door-viewer] guest model unavailable', err)).finally(() => { this.guestLoading = false; });
  }

  private applyOverlays(): void {
    const orbit = this.mode === 'orbit';
    this.dims.group.visible = orbit && this.dimsOn;
    this.dims.person.visible = orbit && this.personOn;
  }
  private updateDims(): void {
    if (!this.rig.layout) return;
    this.dims.update(this.rig.layout, this.rig.frameMetrics, roughOpening(this.spec), this.labels);
  }

  setOpen(open: boolean): void { this.opened = open; this.rig.setOpen(open ? 1 : 0, true); this.cb.onOpen?.(open); this.request(); }
  toggleOpen(): void { this.setOpen(!this.opened); }

  resetView(): void {
    this.interacted = false;
    if (this.mode === 'install') { this.followCamera = true; this.applyInstall(true); } else { this.goHome(!this.reduced()); if (this.canSway()) this.swayStart = 0; }
    this.request();
  }

  /** keyboard camera nudge (radians / zoom factor) */
  nudge(dAz: number, dEl: number, zoom = 1): void {
    const c = this.stage.camera, tgt = this.stage.controls.target;
    const off = c.position.clone().sub(tgt);
    const s = new THREE.Spherical().setFromVector3(off);
    s.theta += dAz; s.phi = THREE.MathUtils.clamp(s.phi + dEl, this.stage.controls.minPolarAngle, this.stage.controls.maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius * zoom, this.stage.controls.minDistance, this.stage.controls.maxDistance);
    c.position.copy(tgt).add(off.setFromSpherical(s));
    this.onStart();
    this.stage.controls.update();
    this.request();
  }

  resize(w: number, h: number): void {
    if (this.disposed || w < 2 || h < 2) return;
    this.width = w; this.height = h;
    this.stage.setSize(w, h);
    this.css.setSize(w, h);
    this.updateLimits();
    this.request();
  }

  setActive(on: boolean): void {
    if (on === this.active) return;
    this.active = on;
    if (on) { this.last = 0; this.request(); } else if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  applyTheme(): void { this.stage.applyTheme(); this.install.rebuild(); this.request(); }

  // ------------------------------------------------------------------ install controls
  installPlay(): void { this.sim.play(); this.followCamera = true; this.request(); this.notifyInstall(true); }
  installPause(): void { this.sim.pause(); this.notifyInstall(true); }
  installToggle(): void { if (this.sim.playing) this.installPause(); else this.installPlay(); }
  installRestart(): void { this.sim.seek(0); this.sim.play(); this.followCamera = true; this.markInstall(); }
  installSeekProgress(p: number): void { this.sim.pause(); this.sim.seekProgress(p); this.followCamera = true; this.markInstall(); }
  installGoStep(i: number): void {
    // reduced motion: manual stepping jumps to the finished state of the step
    this.sim.pause();
    if (this.reduced()) this.sim.completeStep(i); else this.sim.goStep(i);
    this.followCamera = true; this.markInstall();
  }
  installSetSpeed(s: number): void { this.sim.setSpeed(s); this.notifyInstall(true); }
  private markInstall(): void { this.installDirty = true; this.request(); this.notifyInstall(true); }

  // ------------------------------------------------------------------ internals
  private canSway(): boolean { return this.autoRotate && !this.reduced() && this.mode === 'orbit'; }

  private syncGeometry(force = false): void {
    if (!force && this.rig.version === this.seenVersion) return;
    this.seenVersion = this.rig.version;
    const M = this.rig.frameMetrics;
    this.stage.setContact(M.outerW + 0.1, this.mode === 'orbit');
    this.updateDims();
    if (this.mode === 'orbit') {
      const sliding = !!this.rig.layout.sliding;
      if (this.wallOn && !sliding) this.stage.setWall({ w: M.outerW + 0.002, h: M.outerTop + 0.001, t: M.depth });
      else this.stage.setWall(null);
    }
  }

  private home(): { position: THREE.Vector3; target: THREE.Vector3; minD: number; maxD: number } {
    const w = this.spec.widthCm * 0.01 * (this.rig.layout.sliding ? 2.15 : 1); // sliding leaf + wall pocket need twice the width in frame
    const h = this.stage.homePose(w, this.spec.heightCm * 0.01, this.width / this.height);
    if (this.dimsOn && this.mode === 'orbit') {
      // leave room for the floor gauge, the height gauge and the labels
      h.target.y -= 0.16;
      h.position.sub(h.target).multiplyScalar(1.5).add(h.target);
      h.maxD *= 1.25;
    }
    return h;
  }

  private updateLimits(): void {
    const c = this.stage.controls;
    if (this.mode === 'orbit') {
      const h = this.home();
      c.minDistance = h.minD; c.maxDistance = h.maxD;
      const lim = this.wallOn ? 1.45 : Infinity;
      c.minAzimuthAngle = -lim; c.maxAzimuthAngle = lim;
    } else { c.minDistance = 0.35; c.maxDistance = 9; }
  }

  private goHome(animate: boolean): void {
    const h = this.home();
    this.updateLimits();
    this.moveCamera(h.position, h.target, animate);
  }

  private moveCamera(p: THREE.Vector3, t: THREE.Vector3, animate: boolean): void {
    const c = this.stage.camera, tg = this.stage.controls.target;
    if (!animate) { c.position.copy(p); tg.copy(t); this.camK.jump(1); this.stage.controls.update(); return; }
    this.camFrom.p.copy(c.position); this.camFrom.t.copy(tg);
    this.camTo.p.copy(p); this.camTo.t.copy(t);
    this.camK.value = 0; this.camK.go(1, 700, EASE.inOutCubic);
  }

  private applyInstall(jumpCam: boolean): void {
    this.install.applyAt(this.sim.time);
    if (this.followCamera) {
      const w = this.spec.widthCm * 0.01, h = this.spec.heightCm * 0.01;
      const v = poseToVectors(this.sim.camera, h, w, this.rig.latchSign);
      const c = this.stage.camera, tg = this.stage.controls.target;
      c.position.set(...v.position); tg.set(...v.target);
      void jumpCam;
    }
    this.installDirty = false;
  }

  private notifyInstall(force = false): void {
    const now = performance.now();
    const step = stepIndexAt(this.sim.time, this.sim.steps);
    if (!force && now - this.lastNotify < 60 && step === this.lastStep && this.sim.playing === this.lastPlaying) return;
    this.lastNotify = now; this.lastStep = step; this.lastPlaying = this.sim.playing;
    this.cb.onInstall?.({ time: this.sim.time, total: this.sim.total, playing: this.sim.playing, step, speed: this.sim.timeline.speed });
  }

  private request(): void {
    if (this.raf || !this.active || this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
  }

  private tick(now: number): void {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.last ? Math.min(64, Math.max(0, now - this.last)) : 16;
    this.last = now;
    let keep = false;

    if (this.rig.tick(dt)) keep = true;
    if (this.rig.version !== this.seenVersion) this.syncGeometry();

    if (this.mode === 'install') {
      const moved = this.sim.update(dt);
      if (moved || this.installDirty || this.sim.playing) { this.applyInstall(false); }
      if (this.sim.playing) keep = true;
      this.notifyInstall(false);
      if (!this.sim.playing && this.lastPlaying) this.notifyInstall(true);
    } else {
      if (this.camK.active) {
        this.camK.update(dt);
        const k = this.camK.value;
        this.stage.camera.position.lerpVectors(this.camFrom.p, this.camTo.p, k);
        this.stage.controls.target.lerpVectors(this.camFrom.t, this.camTo.t, k);
        keep = true;
      }
      // gentle intro sway (a few seconds, then the loop goes idle again)
      if (this.swayStart >= 0 && this.canSway() && !this.interacted) {
        if (this.swayStart === 0) { this.swayStart = now; this.swayPrev = 0; }
        const s = (now - this.swayStart) / 1000;
        const env = Math.max(0, 1 - s / 7);
        const a = 0.2 * Math.sin(s * 0.9) * env * env;
        const d = a - this.swayPrev; this.swayPrev = a;
        const tg = this.stage.controls.target;
        this.stage.camera.position.sub(tg).applyAxisAngle(new THREE.Vector3(0, 1, 0), d).add(tg);
        if (env <= 0) this.swayStart = -1; else keep = true;
      }
    }
    if (this.stage.controls.update()) keep = true;
    this.stage.render();
    this.css.render(this.stage.scene, this.stage.camera);
    if (keep) this.request(); else this.last = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.stage.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.stage.controls.removeEventListener('change', this.onChange);
    this.stage.controls.removeEventListener('start', this.onStart);
    this.install.dispose();
    this.dims.dispose();
    this.css.domElement.remove();
    this.guest?.dispose();
    // a model still loading is dropped when it lands (loadModel checks `disposed`)
    if (this.model) disposeModel(this.model);
    this.model = null; this.modelLoad = null;
    this.modelColors.clear();
    this.rig.dispose();
    this.assets.dispose();
    this.stage.dispose();
  }
}
