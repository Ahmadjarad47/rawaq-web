import * as THREE from 'three';
import { GulfCharacter, WalkPath } from './character';
import type { DoorRig } from './door-factory';
import { InstallSim, stepEnd, stepIndexAt, stepStart } from './install-sim';
import type { Stage } from './scene-kit';
import { Wall } from './scene-kit';
import { EASE, clamp01, lerp, seg } from './timeline';

const GOLD = 0xffc766;
const LASER = 0xff4a3d;

/**
 * Three-side driver of the installation simulation. The whole scene is a PURE FUNCTION of the master
 * time (`applyAt(t)`), so scrubbing, chips and playback all share one code path and are always consistent.
 */
export class InstallScene {
  readonly root = new THREE.Group();
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  private wall: Wall | null = null;
  private rawMat!: THREE.MeshStandardMaterial;
  private fadeGroups: { objs: THREE.Material[]; base: number[] }[] = [];

  // props
  private laserH!: THREE.Mesh; private laserV!: THREE.Mesh;
  private dims = new THREE.Group();
  private labels: { sprite: THREE.Sprite; value: () => number; axis: 'w' | 'h' }[] = [];
  private plumb = new THREE.Group();
  private level = new THREE.Group();
  private shims: THREE.Mesh[] = [];
  private screws: { g: THREE.Group; side: number }[] = [];
  private pins: THREE.Mesh[] = [];
  private foam: { m: THREE.Mesh; axis: 'y' | 'x'; len: number; base: THREE.Vector3 }[] = [];
  private nails: THREE.Mesh[] = [];
  private glint!: THREE.Mesh; private glintTex!: THREE.CanvasTexture;
  private floorTiles!: THREE.Mesh;
  private skirt: THREE.Mesh[] = [];

  private unit = 'cm';
  private built = false;
  private entered = false;
  private savedWallVisible = true;

  private guest: GulfCharacter | null = null;
  constructor(private readonly stage: Stage, private readonly rig: DoorRig, private readonly sim: InstallSim) { this.root.name = 'install-room'; }
  /** the person who tries the finished door in the last step */
  setGuest(g: GulfCharacter | null): void { this.guest = g; if (g) g.visible = false; if (this.built && this.entered) this.applyAt(this.sim.time); }

  private geo<T extends THREE.BufferGeometry>(g: T): T { this.geos.push(g); return g; }
  private mat<T extends THREE.Material>(m: T): T { this.mats.push(m); return m; }
  private basic(color: number, opacity = 1): THREE.MeshBasicMaterial {
    return this.mat(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false }));
  }

  setUnit(u: string): void { if (u === this.unit) return; this.unit = u; if (this.built) this.rebuild(); }

  enter(): void {
    if (this.entered) return;
    this.entered = true;
    this.savedWallVisible = this.stage.wall?.group.visible ?? true;
    if (this.stage.wall) this.stage.wall.group.visible = false;
    this.stage.contact.visible = false;
    this.stage.scene.add(this.root);
    this.rebuild();
    this.rig.setOpen(0, false);
  }

  exit(): void {
    if (this.guest) this.guest.visible = false;
    if (!this.entered) return;
    this.entered = false;
    this.teardown();
    this.stage.scene.remove(this.root);
    if (this.stage.wall) this.stage.wall.group.visible = this.savedWallVisible;
    this.stage.contact.visible = true;
    // restore the rig to its normal state
    const r = this.rig;
    r.frameGroup.position.set(0, 0, 0); r.frameGroup.rotation.set(0, 0, 0); r.frameGroup.visible = true;
    r.leafCarrier.position.set(0, 0, 0); r.leafCarrier.rotation.set(0, 0, 0); r.leafCarrier.visible = true;
    r.architraveGroup.position.set(0, 0, 0); r.architraveGroup.visible = true;
    r.hardware.visible = true; r.handleGroup.position.z = 0; r.lockGroup.position.z = 0; r.handleGroup.scale.setScalar(1); r.lockGroup.scale.setScalar(1);
    r.setHighlight(null, 0);
    r.setOpen(0, false);
  }

  /** (re)build everything that depends on the door size */
  rebuild(): void {
    // only while the simulation is open: applyAt() hides/moves the rig's parts, which must never leak into the orbit view
    if (!this.entered) return;
    this.teardown();
    this.build();
    this.applyAt(this.sim.time);
  }

  private teardown(): void {
    this.wall?.dispose(); this.wall = null;
    this.glint?.removeFromParent();
    for (const c of [...this.root.children]) this.root.remove(c);
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const t of this.texs) t.dispose();
    this.geos = []; this.mats = []; this.texs = [];
    this.shims = []; this.screws = []; this.pins = []; this.foam = []; this.nails = []; this.skirt = []; this.labels = [];
    this.fadeGroups = [];
    this.dims = new THREE.Group(); this.plumb = new THREE.Group(); this.level = new THREE.Group();
    this.built = false;
  }

  private label(text: string): THREE.Sprite {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96;
    const x = c.getContext('2d')!;
    x.fillStyle = 'rgba(24,20,19,0.82)';
    x.beginPath(); x.roundRect(6, 10, 244, 76, 22); x.fill();
    x.strokeStyle = '#F2EDE4'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#ffffff'; x.font = '600 44px "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif';
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'ltr';
    x.fillText(text, 128, 50);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.texs.push(t);
    const m = this.mat(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
    const s = new THREE.Sprite(m); s.scale.set(0.36, 0.135, 1); s.renderOrder = 20;
    return s;
  }

  private build(): void {
    const rig = this.rig, M = rig.frameMetrics, dark = this.stage.dark;
    const t = M.depth;
    const roughW = M.outerW + 0.05, roughH = M.outerTop + 0.025;
    const front = t / 2;
    this.fadeGroups = [];

    // ---- room: wall with raw reveals, tiled floor, skirting
    this.rawMat = this.mat(new THREE.MeshStandardMaterial({ roughness: 1, color: dark ? 0x38312f : 0xcdc6b8, bumpMap: this.stage.wallMats.raw.bumpMap, bumpScale: 1.1 }));
    this.wall = new Wall({ plaster: this.stage.wallMats.plaster, raw: this.rawMat });
    this.wall.setOpening(roughW, roughH, t);
    this.root.add(this.wall.group);

    const tile = document.createElement('canvas'); tile.width = tile.height = 256;
    const tc = tile.getContext('2d')!;
    tc.fillStyle = dark ? '#4a4245' : '#d9d3c8'; tc.fillRect(0, 0, 256, 256);
    tc.fillStyle = dark ? '#524a4d' : '#e3ded4'; tc.fillRect(4, 4, 120, 120); tc.fillRect(132, 132, 120, 120);
    tc.fillStyle = dark ? '#443d40' : '#d2ccc0'; tc.fillRect(132, 4, 120, 120); tc.fillRect(4, 132, 120, 120);
    const tt = new THREE.CanvasTexture(tile); tt.colorSpace = THREE.SRGBColorSpace; tt.wrapS = tt.wrapT = THREE.RepeatWrapping;
    tt.repeat.set(4.6 / 0.6, 3.2 / 0.6); tt.anisotropy = 4; this.texs.push(tt);
    this.floorTiles = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(4.6, 3.2)), this.mat(new THREE.MeshStandardMaterial({ map: tt, roughness: 0.38, metalness: 0, envMapIntensity: 0.7 })));
    this.floorTiles.rotation.x = -Math.PI / 2; this.floorTiles.position.set(0, 0.0015, 0.9);
    this.floorTiles.receiveShadow = true;
    this.root.add(this.floorTiles);

    const skirtMat = this.mat(new THREE.MeshStandardMaterial({ color: dark ? 0x6a6163 : 0xf4f1ea, roughness: 0.6 }));
    for (const [x0, x1] of [[-2.3, -roughW / 2], [roughW / 2, 2.3]] as const) {
      for (const sz of [1, -1]) {
        const s = new THREE.Mesh(this.geo(new THREE.BoxGeometry(x1 - x0, 0.1, 0.014)), skirtMat);
        s.position.set((x0 + x1) / 2, 0.05, sz * (front + 0.007)); s.castShadow = true; s.receiveShadow = true;
        this.root.add(s); this.skirt.push(s);
      }
    }

    // ---- step 1: lasers + dimension callouts
    const lm = this.basic(LASER, 0.95);
    this.laserH = new THREE.Mesh(this.geo(new THREE.BoxGeometry(roughW + 0.5, 0.006, 0.004)), lm);
    this.laserV = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.006, roughH + 0.3, 0.004)), lm);
    this.laserH.position.z = this.laserV.position.z = front + 0.012;
    const glowM = this.basic(LASER, 0.18);
    const glowH = new THREE.Mesh(this.geo(new THREE.BoxGeometry(roughW + 0.5, 0.05, 0.002)), glowM); this.laserH.add(glowH);
    const glowV = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.05, roughH + 0.3, 0.002)), glowM); this.laserV.add(glowV);
    this.root.add(this.laserH, this.laserV);
    this.fadeGroups.push({ objs: [lm, glowM], base: [0.95, 0.18] });

    const dm = this.basic(GOLD, 1);
    const line = (w: number, h: number, x: number, y: number): THREE.Mesh => {
      const m = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, 0.004)), dm); m.position.set(x, y, front + 0.02); return m;
    };
    const dz = front + 0.02, off = 0.14;
    this.dims.add(
      line(roughW, 0.005, 0, roughH + off), line(0.005, 0.07, -roughW / 2, roughH + off), line(0.005, 0.07, roughW / 2, roughH + off),
      line(0.005, roughH, roughW / 2 + off, roughH / 2), line(0.07, 0.005, roughW / 2 + off, 0), line(0.07, 0.005, roughW / 2 + off, roughH),
    );
    const lw = this.label(`${Math.round(roughW * 100)} ${this.unit}`), lh = this.label(`${Math.round(roughH * 100)} ${this.unit}`);
    lw.position.set(0, roughH + off + 0.1, dz); lh.position.set(roughW / 2 + off + 0.22, roughH / 2, dz);
    this.dims.add(lw, lh);
    this.root.add(this.dims);
    this.fadeGroups.push({ objs: [dm, lw.material, lh.material], base: [1, 1, 1] });
    this.labels = [{ sprite: lw, value: () => roughW, axis: 'w' }, { sprite: lh, value: () => roughH, axis: 'h' }];

    // ---- step 2: plumb line + spirit level
    const lineM = this.basic(0xffffff, 1);
    const plumbLen = roughH - 0.35;
    const cord = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.0016, 0.0016, plumbLen, 6)), lineM); cord.position.y = -plumbLen / 2;
    const bobM = this.mat(new THREE.MeshStandardMaterial({ color: 0xb48a3c, metalness: 0.9, roughness: 0.3 }));
    const bob = new THREE.Mesh(this.geo(new THREE.ConeGeometry(0.022, 0.07, 20)), bobM); bob.rotation.x = Math.PI; bob.position.y = -plumbLen - 0.035; bob.castShadow = true;
    this.plumb.add(cord, bob);
    this.plumb.position.set(-roughW * 0.22, roughH - 0.02, 0);
    this.root.add(this.plumb);
    this.fadeGroups.push({ objs: [lineM], base: [1] });

    const lvlBody = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.7, 0.04, 0.03)), this.mat(new THREE.MeshStandardMaterial({ color: 0xe8b52f, roughness: 0.45 })));
    const vial = new THREE.Mesh(this.geo(new THREE.BoxGeometry(0.1, 0.018, 0.032)), this.mat(new THREE.MeshStandardMaterial({ color: 0xcdf3d2, roughness: 0.1, transparent: true, opacity: 0.85 })));
    const bubble = new THREE.Mesh(this.geo(new THREE.SphereGeometry(0.006, 12, 8)), this.mat(new THREE.MeshStandardMaterial({ color: 0x2ea86b, emissive: 0x2ea86b, emissiveIntensity: 0.5 })));
    bubble.position.z = 0.017;
    lvlBody.castShadow = true;
    this.level.add(lvlBody, vial, bubble);
    this.level.position.set(0, 0.02 + 0.02, 0.28);
    this.root.add(this.level);

    // ---- step 3: shims + screws
    const shimMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xc29a62, roughness: 0.7 }));
    const sg = this.geo(new THREE.BoxGeometry(0.024, 0.08, 0.06));
    const sgT = this.geo(new THREE.BoxGeometry(0.08, 0.024, 0.06));
    const sx = M.outerW / 2 + 0.0125;
    for (const y of [0.25, 0.95, 1.65, Math.max(1.9, M.innerTop - 0.2)]) for (const side of [-1, 1]) {
      const m = new THREE.Mesh(sg, shimMat); m.position.set(side * sx, y, 0); m.castShadow = true; this.root.add(m); this.shims.push(m);
    }
    for (const x of [-0.3, 0.3]) { const m = new THREE.Mesh(sgT, shimMat); m.position.set(x, M.outerTop + 0.0125, 0); m.castShadow = true; this.root.add(m); this.shims.push(m); }

    const screwMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 1, roughness: 0.3 }));
    const headG = this.geo(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 20)); headG.rotateZ(Math.PI / 2);
    const shaftG = this.geo(new THREE.CylinderGeometry(0.0028, 0.0028, 0.075, 10)); shaftG.rotateZ(Math.PI / 2);
    for (const side of [-1, 1]) for (const y of [0.3, 1.0, 1.7]) {
      const g = new THREE.Group();
      const h = new THREE.Mesh(headG, screwMat); const sh = new THREE.Mesh(shaftG, screwMat);
      sh.position.x = side * 0.04; h.castShadow = true; sh.castShadow = true;
      g.add(h, sh);
      g.position.set(side * M.innerW / 2, y, (y * 0.07) % 0.05 - 0.025);
      this.root.add(g); this.screws.push({ g, side });
    }

    // ---- step 4: hinge pins
    const pinMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 1, roughness: 0.25 }));
    const pinG = this.geo(new THREE.CylinderGeometry(0.0034, 0.0034, 0.16, 12));
    const L = rig.layout;
    for (const hy of L.hingeY) {
      const p = new THREE.Mesh(pinG, pinMat);
      p.position.set((L.hingeSide === 'left' ? -1 : 1) * (L.width * 0.005), hy * 0.01 + M.y0 + 0.08 - 0.02, L.thickness * 0.005 + 0.0005);
      p.castShadow = true;
      this.root.add(p); this.pins.push(p);
    }

    // ---- step 6: foam + nails
    const foamMat = this.mat(new THREE.MeshStandardMaterial({ color: 0xf3e6b8, roughness: 0.95 }));
    const fl = M.outerTop, fw = M.outerW;
    const fy = this.geo(new THREE.BoxGeometry(0.026, 1, t * 0.96)); const fx = this.geo(new THREE.BoxGeometry(1, 0.026, t * 0.96));
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(fy, foamMat); m.position.set(side * (fw / 2 + 0.0125), 0, 0); this.root.add(m);
      this.foam.push({ m, axis: 'y', len: fl, base: m.position.clone() });
    }
    const top = new THREE.Mesh(fx, foamMat); top.position.set(0, fl + 0.0125, 0); this.root.add(top);
    this.foam.push({ m: top, axis: 'x', len: fw + 0.05, base: top.position.clone() });
    const nailM = this.mat(new THREE.MeshStandardMaterial({ color: 0x3a3532, metalness: 0.6, roughness: 0.5 }));
    const nailG = this.geo(new THREE.SphereGeometry(0.0034, 8, 6)); nailG.scale(1, 1, 0.5);
    const aw = (L.architrave?.width ?? 7) * 0.01, ad = (L.architrave?.depth ?? 1.8) * 0.01;
    const nz = t / 2 + ad;
    if (!L.sliding) {
      for (const side of [-1, 1]) for (const y of [0.2, 0.75, 1.3, 1.85]) {
        const n = new THREE.Mesh(nailG, nailM); n.position.set(side * (M.innerW / 2 + 0.004 + aw / 2), y, nz); this.root.add(n); this.nails.push(n);
      }
      for (const x of [-0.25, 0.25]) { const n = new THREE.Mesh(nailG, nailM); n.position.set(x, M.innerTop + 0.004 + aw / 2 + 0.02, nz); this.root.add(n); this.nails.push(n); }
    }

    // ---- step 7: glint over the closed leaf
    const gc = document.createElement('canvas'); gc.width = 256; gc.height = 8;
    const gx = gc.getContext('2d')!;
    const gr = gx.createLinearGradient(0, 0, 256, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.42, 'rgba(255,240,210,0)'); gr.addColorStop(0.5, 'rgba(255,248,230,0.95)'); gr.addColorStop(0.58, 'rgba(255,240,210,0)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    gx.fillStyle = gr; gx.fillRect(0, 0, 256, 8);
    this.glintTex = new THREE.CanvasTexture(gc); this.glintTex.colorSpace = THREE.SRGBColorSpace; this.glintTex.repeat.set(3, 1);
    this.glintTex.wrapS = THREE.ClampToEdgeWrapping; this.texs.push(this.glintTex);
    this.glint = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(L.width * 0.01, L.height * 0.01)),
      this.mat(new THREE.MeshBasicMaterial({ map: this.glintTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0.85 })));
    this.glint.position.set(0, M.y0 + L.height * 0.005, L.thickness * 0.005 + 0.006);
    this.glint.renderOrder = 5;
    this.glint.visible = false;
    this.rig.group.add(this.glint);

    this.built = true;
  }

  /** deterministic scene state for master time t (ms) */
  applyAt(t: number): void {
    if (!this.built) return;
    const steps = this.sim.steps, rig = this.rig, M = rig.frameMetrics;
    const S = (i: number): number => stepStart(i, steps);
    const P = (i: number, a = 0, b = 1, e = EASE.linear): number => seg(t, S(i) + a * steps[i].durationMs, S(i) + b * steps[i].durationMs, e);
    const cur = stepIndexAt(t, steps);
    const latch = rig.latchSign;
    const sliding = !!rig.layout.sliding;

    // ---- 1 measure
    const m1 = P(0, 0, 0.45), m1b = P(0, 0.45, 0.8);
    const fadeLaser = 1 - seg(t, S(1), S(1) + 600);
    this.laserH.position.y = 0.01 + (M.outerTop + 0.03) * EASE.inOutSine(m1);
    this.laserV.position.x = -M.outerW / 2 - 0.12 + (M.outerW + 0.24) * EASE.inOutSine(m1b);
    this.laserV.position.y = (M.outerTop + 0.3) / 2 - 0.02;
    this.laserH.visible = this.laserV.visible = fadeLaser > 0.01 && t < S(1) + 700;
    const dimIn = P(0, 0.5, 0.68, EASE.outCubic), dimOut = 1 - seg(t, S(2) - 500, S(2));
    this.setFade(1, Math.min(1, dimIn) * dimOut);
    this.setFade(0, fadeLaser);
    this.dims.visible = dimIn > 0.01 && dimOut > 0.01;
    this.dims.scale.setScalar(0.85 + 0.15 * dimIn);

    // ---- 2 prepare
    const pIn = seg(t, S(1) + 200, S(1) + 700), pOut = 1 - seg(t, S(2) - 400, S(2));
    const p2 = P(1, 0.1, 0.9);
    this.plumb.visible = pIn > 0.01 && pOut > 0.01;
    this.plumb.rotation.z = 0.2 * Math.exp(-3.4 * p2) * Math.cos(22 * p2);
    this.plumb.rotation.x = 0.06 * Math.exp(-3 * p2) * Math.sin(17 * p2);
    this.setFade(2, pIn * pOut);
    const lvIn = seg(t, S(1) + 900, S(1) + 1400), lvOut = 1 - seg(t, S(2) - 400, S(2));
    this.level.visible = lvIn > 0.01 && lvOut > 0.01;
    this.level.rotation.z = 0.09 * (1 - P(1, 0.4, 0.85, EASE.inOutCubic));
    this.level.scale.setScalar(Math.max(0.001, lvIn * lvOut));
    const clean = P(1, 0.25, 0.85, EASE.inOutSine);
    const dusty = new THREE.Color(0x8d7a62), good = new THREE.Color(this.stage.dark ? 0x38312f : 0xcdc6b8);
    this.rawMat.color.copy(dusty).lerp(good, clean);

    // ---- 3 frame
    const f = P(2, 0, 0.5, EASE.inOutCubic);
    rig.frameGroup.visible = t >= S(2);
    rig.frameGroup.position.set(0, 0.0, (1 - f) * 1.3);
    rig.frameGroup.rotation.x = -(1 - f) * 0.05;
    const shimK = (i: number, n: number): number => seg(t, S(2) + steps[2].durationMs * (0.52 + 0.1 * (i / n)), S(2) + steps[2].durationMs * (0.52 + 0.1 * (i / n) + 0.08), EASE.outBack);
    this.shims.forEach((m, i) => { const k = sliding ? 0 : shimK(i, this.shims.length); m.visible = k > 0.01; m.scale.setScalar(Math.max(0.001, k)); });
    this.screws.forEach((s, i) => {
      const k = seg(t, S(2) + steps[2].durationMs * (0.66 + 0.2 * (i / this.screws.length)), S(2) + steps[2].durationMs * (0.66 + 0.2 * (i / this.screws.length) + 0.14), EASE.outCubic);
      s.g.visible = !sliding && k > 0.001;
      s.g.position.x = s.side * (M.innerW / 2 - (1 - k) * 0.05);
      s.g.rotation.x = k * Math.PI * 6;
    });

    // ---- 4 leaf
    const lp = P(3, 0, 0.55, EASE.inOutCubic), drop = P(3, 0.55, 0.8, EASE.inQuad), seat = P(3, 0.8, 0.95);
    rig.leafCarrier.visible = t >= S(3);
    const lift = 0.06 * (1 - drop);
    rig.leafCarrier.position.set(-latch * 0.7 * (1 - lp), (0.22 * (1 - lp)) + lift - 0.004 * Math.sin(Math.PI * seat), 1.0 * (1 - lp));
    rig.leafCarrier.rotation.set(0, -latch * 0.55 * (1 - lp), latch * 0.08 * (1 - lp));
    const pinVis = t >= S(2) + steps[2].durationMs * 0.9 && t < S(4) + 300;
    this.pins.forEach((p) => { p.visible = pinVis && !sliding; });

    // ---- 5 hardware
    rig.hardware.visible = t >= S(4);
    const hk = P(4, 0, 0.5, EASE.outCubic), lk = P(4, 0.35, 0.85, EASE.outCubic);
    rig.handleGroup.position.z = (1 - hk) * 0.32;
    rig.lockGroup.position.z = (1 - lk) * 0.32;
    const pop = (k: number): number => 1 + 0.07 * Math.sin(Math.PI * clamp01(k));
    rig.handleGroup.scale.setScalar(pop(P(4, 0.45, 0.7)));
    rig.lockGroup.scale.setScalar(pop(P(4, 0.8, 0.98)));

    // ---- 6 trim: align, foam, casing
    this.foam.forEach((f2, i) => {
      const k = sliding ? 0 : seg(t, S(5) + steps[5].durationMs * (0.04 + i * 0.1), S(5) + steps[5].durationMs * (0.2 + i * 0.1), EASE.inOutQuad);
      f2.m.visible = k > 0.001;
      if (f2.axis === 'y') { f2.m.scale.y = Math.max(0.001, f2.len * k); f2.m.position.y = (f2.len * k) / 2; }
      else { f2.m.scale.x = Math.max(0.001, f2.len * k); f2.m.position.x = 0; }
    });
    const ak = P(5, 0.42, 0.85, EASE.inOutCubic);
    rig.architraveGroup.visible = t >= S(5) + steps[5].durationMs * 0.42 || t >= S(6);
    rig.architraveGroup.position.z = (1 - ak) * 0.45;
    this.nails.forEach((n, i) => { const k = seg(t, S(5) + steps[5].durationMs * (0.84 + 0.01 * i), S(5) + steps[5].durationMs * (0.9 + 0.01 * i), EASE.outBack); n.visible = k > 0.01; n.scale.setScalar(Math.max(0.001, k)); });

    // ---- 7 test
    // the guest walks up (0–0.3), pulls the door open (0.3–0.5), walks through (0.5–0.76) and it closes behind him
    const o = P(6, 0.32, 0.5, EASE.inOutCubic) - P(6, 0.8, 0.95, EASE.inOutCubic);
    rig.setOpen(t >= S(6) ? o : 0, false);
    if (this.guest) {
      const g = this.guest, show = t >= S(6) && t < stepEnd(6, steps) + 1;
      g.visible = show;
      if (show) {
        const W = rig.layout.width * 0.01;
        const pathIn = new WalkPath([[latch * 1.5, 2.3], [latch * (W / 2 + 0.17), 0.86]]);
        const pathThrough = new WalkPath([[latch * (W / 2 + 0.17), 0.86], [latch * 0.15, 0.36], [0, -0.55]]);
        const w1 = P(6, 0, 0.3), hold = P(6, 0.3, 0.5), w2 = P(6, 0.5, 0.76);
        if (w2 > 0) {
          const s = w2 * pathThrough.length, at = pathThrough.at(s);
          g.pose({ x: at.x, z: at.z, heading: pathThrough.headingAt(s), stride: pathIn.length + s, moving: Math.min(1, w2 * 6, (1 - w2) * 4 + 0.1), reach: Math.max(0, 0.4 - w2 * 2), hand: latch as 1 | -1 });
        } else if (w1 >= 1) {
          const at = pathIn.at(pathIn.length);
          g.pose({ x: at.x, z: at.z, heading: Math.PI, stride: pathIn.length, moving: 0, reach: 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, hold * 1.15)), hand: latch as 1 | -1 });
        } else {
          const s = w1 * pathIn.length, at = pathIn.at(s);
          g.pose({ x: at.x, z: at.z, heading: pathIn.headingAt(s), stride: s, moving: Math.min(1, w1 * 6, (1 - w1) * 6 + 0.25), reach: clamp01((w1 - 0.8) * 5) * 0.6, hand: latch as 1 | -1 });
        }
      }
    }
    const g = P(6, 0.84, 1);
    this.glint.visible = g > 0 && g < 1;
    this.glintTex.offset.x = lerp(0.5, -2.5, g);

    // ---- highlight pulse on the current step's part
    const part = steps[cur].highlight;
    const localP = clamp01((t - S(cur)) / steps[cur].durationMs);
    const env = Math.min(1, localP * 5) * Math.min(1, (1 - localP) * 5);
    const pulse = (0.55 + 0.45 * Math.sin(t * 0.009)) * env * (t >= stepEnd(steps.length - 1, steps) ? 0 : 1);
    const flash = cur === 3 ? Math.max(0, Math.sin(Math.PI * seat)) * 0.9 : 0;
    if (part === 'opening') { rig.setHighlight(null, 0); this.rawMat.emissive.setHex(GOLD); this.rawMat.emissiveIntensity = pulse * 0.22; }
    else { this.rawMat.emissiveIntensity = 0; rig.setHighlight(part, Math.min(1, pulse * 0.5 + flash)); }
    if (cur === 6 && localP > 0.9) rig.setHighlight('door', 0.3 * (1 - (localP - 0.9) * 10));
  }

  private setFade(group: number, k: number): void {
    const g = this.fadeGroups[group];
    if (!g) return;
    g.objs.forEach((m, i) => { m.opacity = g.base[i] * clamp01(k); });
  }

  dispose(): void {
    this.exit();
    this.teardown();
    this.glint?.removeFromParent();
  }
}
