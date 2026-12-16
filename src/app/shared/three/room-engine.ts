import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DoorRig, updateDoor } from './door-factory';
import { DoorSpec, normalizeSpec } from './door-spec';
import { FloorPhoto, applyWoodPhoto, loadFloorPhoto } from './photo-textures';
import { DoorAssets } from './procedural-textures';
import { acquireRoomTextures, makeAoStrip, releaseRoomTextures } from './room-textures';
import { Quality, Wall, detectLowEnd, detectQuality } from './scene-kit';

/** the leaf on screen, in CSS px from the canvas' top-left (for the HTML size lines over the picture) */
export interface ScreenRect { x: number; y: number; w: number; h: number }

export interface RoomCallbacks {
  /** after each frame that moved the door on screen */
  onRect?: (r: ScreenRect) => void;
  onContextLost?: () => void;
}

const WALL_W = 7, WALL_H = 3, SKIRT_H = 0.085, SKIRT_D = 0.014;

/**
 * The door installed in a room, seen like an interior photograph: a painted plaster wall, skirting, an oak parquet floor in real
 * perspective, window light from the side with soft shadows and a ceiling wash down the wall. The camera is fixed (no orbit) and
 * looks level, so verticals stay straight; it is framed for a reference door, so a bigger door really looks bigger. Renders on demand.
 */
export class RoomEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  private readonly assets: DoorAssets;
  private readonly rig: DoorRig;
  private readonly wall: Wall;
  private readonly plaster: THREE.MeshStandardMaterial;
  private readonly skirtMat = new THREE.MeshStandardMaterial({ color: 0xf2efe9, roughness: 0.42, metalness: 0 });
  private readonly skirts: THREE.Mesh[] = [];
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly floor: THREE.Mesh;
  private readonly aoTex = makeAoStrip();
  private readonly aoWall: THREE.Mesh;
  private readonly aoFloor: THREE.Mesh;
  private readonly key: THREE.DirectionalLight;
  private readonly wash: THREE.SpotLight;
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly env: THREE.WebGLRenderTarget;
  private readonly cb: RoomCallbacks;
  private spec: DoorSpec;
  private raf = 0;
  private last = 0;
  private w = 1;
  private h = 1;
  private disposed = false;
  private lastRect = '';
  private roomKey = '';
  private readonly box = new THREE.Box3();
  private floorPhoto: FloorPhoto | null = null;
  private readonly onLost = (e: Event): void => { e.preventDefault(); this.cb.onContextLost?.(); };

  constructor(readonly canvas: HTMLCanvasElement, spec: DoorSpec, wallHex: string, private readonly reduced: () => boolean, cb: RoomCallbacks = {}, quality: Quality = detectQuality()) {
    this.cb = cb;
    this.spec = normalizeSpec(spec);
    const low = quality === 'low' || detectLowEnd();
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1.6 : 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;

    const aniso = Math.min(8, r.capabilities.getMaxAnisotropy());
    const tx = acquireRoomTextures(aniso);

    // soft image-based fill from the built-in room (reflections on the handle, gentle bounce)
    this.pmrem = new THREE.PMREMGenerator(r);
    const room = new RoomEnvironment();
    this.env = this.pmrem.fromScene(room, 0.04);
    room.dispose();
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.32;

    // lights: sky/bounce, window light from the start side, warm ceiling wash grazing the wall
    this.scene.add(new THREE.HemisphereLight(0xfff8ee, 0xa88b6a, 0.55));
    this.key = new THREE.DirectionalLight(0xfff0dc, 2.1);
    this.key.position.set(-3.2, 3.4, 3.0);
    this.key.target.position.set(0, 0.9, 0);
    this.key.castShadow = true;
    const sm = low ? 1024 : 2048;
    this.key.shadow.mapSize.set(sm, sm);
    Object.assign(this.key.shadow.camera, { left: -2.4, right: 2.4, top: 3.2, bottom: -0.6, near: 0.5, far: 12 });
    this.key.shadow.bias = -0.0003; this.key.shadow.normalBias = 0.01; this.key.shadow.radius = 5;
    this.wash = new THREE.SpotLight(0xffe4c2, 6, 7, 0.95, 1, 1.6);
    this.wash.position.set(0.35, 2.95, 0.75);
    this.wash.target.position.set(0, 0.6, -0.05);
    this.scene.add(this.key, this.key.target, this.wash, this.wash.target);

    // wall: painted plaster (tone map x paint colour), the same plaster in the opening reveal
    const rep = 1 / tx.plaster.tileM;
    for (const t of [tx.plaster.tone, tx.plaster.bump]) t.repeat.set(rep, rep);
    this.plaster = new THREE.MeshStandardMaterial({ map: tx.plaster.tone, bumpMap: tx.plaster.bump, bumpScale: 0.35, roughness: 0.93, metalness: 0, envMapIntensity: 0.5 });
    this.plaster.color.set(wallHex);
    this.wall = new Wall({ plaster: this.plaster, raw: this.plaster }, { w: WALL_W, h: WALL_H });
    this.scene.add(this.wall.group);
    this.scene.background = new THREE.Color(wallHex);

    // floor: oak parquet in metres
    const frep = 1 / tx.floor.tileM;
    for (const t of [tx.floor.map, tx.floor.rough, tx.floor.bump]) t.repeat.set(frep, frep);
    this.floorMat = new THREE.MeshStandardMaterial({ map: tx.floor.map, roughnessMap: tx.floor.rough, bumpMap: tx.floor.bump, bumpScale: 0.6, roughness: 0.5, metalness: 0, envMapIntensity: 0.75 });
    const fg = new THREE.PlaneGeometry(10, 7);
    const uv = fg.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 10, uv.getY(i) * 7);
    this.floor = new THREE.Mesh(fg, this.floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    // contact darkening where wall meets floor (on the wall above the skirting and on the floor in front of it)
    const aoMat = new THREE.MeshBasicMaterial({ map: this.aoTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.aoWall = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, 0.28), aoMat);
    this.aoFloor = new THREE.Mesh(new THREE.PlaneGeometry(WALL_W, 0.3), aoMat);
    this.aoFloor.rotation.x = -Math.PI / 2;
    this.aoWall.renderOrder = this.aoFloor.renderOrder = 1;
    this.scene.add(this.aoWall, this.aoFloor);

    this.assets = new DoorAssets(aniso);
    this.rig = new DoorRig(this.spec, { assets: this.assets, quality: low ? 'low' : 'high', reducedMotion: this.reduced });
    this.scene.add(this.rig.group);

    // photographed veneer and parquet replace the generated ones as soon as they arrive
    applyWoodPhoto(this.assets, () => this.request());
    loadFloorPhoto(2.0, aniso).then((p) => {
      if (this.disposed) { p.map.dispose(); p.normal.dispose(); p.rough.dispose(); return; }
      this.floorPhoto = p;
      Object.assign(this.floorMat, { map: p.map, normalMap: p.normal, roughnessMap: p.rough, bumpMap: null, roughness: 0.55 });
      this.floorMat.normalScale.set(0.7, 0.7);
      this.floorMat.needsUpdate = true;
      this.request();
    }).catch((err) => console.warn('[room] parquet photo unavailable, keeping the generated floor', err));

    canvas.addEventListener('webglcontextlost', this.onLost);
    this.layoutRoom();
    this.frameCamera();
    this.request();
  }

  setSpec(spec: DoorSpec): void {
    if (this.disposed) return;
    this.spec = normalizeSpec(spec);
    updateDoor(this.rig, this.spec, !this.reduced());
    this.layoutRoom();
    this.frameCamera();
    this.request();
  }

  setWallColor(hex: string): void {
    if (this.disposed) return;
    this.plaster.color.set(hex);
    (this.scene.background as THREE.Color).set(hex);
    this.request();
  }

  resize(w: number, h: number): void {
    if (this.disposed || w < 2 || h < 2) return;
    this.w = w; this.h = h;
    this.renderer.setSize(Math.floor(w), Math.floor(h), false);
    this.frameCamera();
    this.request();
  }

  /** wall opening, skirting and contact strips follow the frame's size */
  private layoutRoom(): void {
    const M = this.rig.frameMetrics;
    const key = [M.outerW, M.outerTop, M.depth].map((n) => n.toFixed(4)).join(',');
    if (key === this.roomKey) return;
    this.roomKey = key;
    const t = Math.max(0.1, M.depth);
    const openW = M.outerW + 0.002;
    this.wall.setOpening(openW, M.outerTop + 0.001, t);
    const front = t / 2;
    for (const s of this.skirts) { s.geometry.dispose(); s.removeFromParent(); }
    this.skirts.length = 0;
    for (const [x0, x1] of [[-WALL_W / 2, -openW / 2], [openW / 2, WALL_W / 2]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, SKIRT_H, SKIRT_D), this.skirtMat);
      m.position.set((x0 + x1) / 2, SKIRT_H / 2, front + SKIRT_D / 2);
      m.castShadow = true; m.receiveShadow = true;
      this.scene.add(m); this.skirts.push(m);
    }
    this.aoWall.position.set(0, SKIRT_H + 0.14, front + 0.0015);
    this.aoFloor.position.set(0, 0.0015, front + SKIRT_D + 0.15);
    this.aoFloor.rotation.z = Math.PI; // dark edge against the skirting
    this.floor.position.set(0, 0, front + 3.5);
  }

  /**
   * Level camera framed for a reference door (at least 2.3 m high and 1.1 m wide), so a bigger door fills more of the picture.
   * A little room above the door for the badges, a strip of floor below the wall line.
   */
  private frameCamera(): void {
    const aspect = this.w / this.h;
    this.camera.aspect = aspect;
    const refH = Math.max(2.3, this.spec.heightCm / 100), refW = Math.max(1.1, this.rig.frameMetrics.outerW);
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    const visH = Math.max(refH * 1.46, (refW * 2.05) / Math.max(0.35, aspect));
    const d = visH / 2 / tanV;
    const cy = refH * 0.58;
    const az = 0.05;
    this.camera.position.set(Math.sin(az) * d, cy, Math.cos(az) * d);
    this.camera.lookAt(0, cy, 0);
    this.camera.updateProjectionMatrix();
  }

  /** the leaf's front face projected to CSS px (from the leaf's own bounds, so a sliding leaf hung beside the opening is measured where it is) */
  private leafRect(): ScreenRect {
    this.rig.group.updateWorldMatrix(true, true);
    const b = this.box.setFromObject(this.rig.leafBody);
    const z = b.max.z;
    const pts = [new THREE.Vector3(b.min.x, b.min.y, z), new THREE.Vector3(b.max.x, b.min.y, z), new THREE.Vector3(b.min.x, b.max.y, z), new THREE.Vector3(b.max.x, b.max.y, z)];
    let x0 = Infinity, x1 = -Infinity, ya = Infinity, yb = -Infinity;
    for (const p of pts) {
      p.project(this.camera);
      const sx = (p.x + 1) / 2 * this.w, sy = (1 - p.y) / 2 * this.h;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); ya = Math.min(ya, sy); yb = Math.max(yb, sy);
    }
    return { x: x0, y: ya, w: x1 - x0, h: yb - ya };
  }

  private request(): void {
    if (this.raf || this.disposed) return;
    this.raf = requestAnimationFrame((now) => this.tick(now));
  }

  private tick(now: number): void {
    this.raf = 0;
    if (this.disposed) return;
    const dt = this.last ? Math.min(64, now - this.last) : 16;
    this.last = now;
    const moving = this.rig.tick(dt);
    this.layoutRoom();
    this.renderer.render(this.scene, this.camera);
    const rect = this.leafRect();
    const key = [rect.x, rect.y, rect.w, rect.h].map((n) => Math.round(n)).join(',');
    if (key !== this.lastRect) { this.lastRect = key; this.cb.onRect?.(rect); }
    if (moving) this.request(); else this.last = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.rig.dispose();
    this.assets.dispose();
    this.wall.dispose();
    for (const s of this.skirts) s.geometry.dispose();
    this.skirtMat.dispose(); this.plaster.dispose();
    this.floor.geometry.dispose(); this.floorMat.dispose();
    if (this.floorPhoto) { this.floorPhoto.map.dispose(); this.floorPhoto.normal.dispose(); this.floorPhoto.rough.dispose(); }
    this.aoWall.geometry.dispose(); this.aoFloor.geometry.dispose(); (this.aoWall.material as THREE.Material).dispose(); this.aoTex.dispose();
    this.key.shadow.map?.dispose();
    this.env.dispose(); this.pmrem.dispose();
    this.scene.environment = null;
    releaseRoomTextures();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
