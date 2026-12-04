import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import type { DoorLayout } from './door-spec';

const CM = 0.01;
export interface FrameMetrics { innerW: number; outerW: number; innerTop: number; outerTop: number; depth: number; y0: number }
export interface DimLabels { unit: string; opening: string; swing: string; person: string }

const label = (cls: string): CSS2DObject => {
  const el = document.createElement('span');
  el.className = 'dim3d ' + cls;
  el.dir = 'auto';
  el.style.left = '0'; el.style.top = '0';
  const o = new CSS2DObject(el);
  o.center.set(0.5, 0.5);
  return o;
};

/**
 * Architectural annotations around the door: leaf width / height / thickness, the rough wall opening,
 * the swing arc on the floor and an optional 1.75 m person for scale. Lines are three.js geometry (they live
 * in the scene and orbit with it); the numbers are CSS2D labels so they stay crisp and readable in any language.
 */
export class DimensionRig {
  readonly group = new THREE.Group();
  readonly person = new THREE.Group();
  private readonly lineMat = new THREE.LineBasicMaterial({ color: 0xc8a25e, transparent: true, opacity: 0.95, depthTest: false });
  private readonly dashMat = new THREE.LineDashedMaterial({ color: 0xc8a25e, dashSize: 0.035, gapSize: 0.025, transparent: true, opacity: 0.7, depthTest: false });
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly lW = label('w');
  private readonly lH = label('h');
  private readonly lT = label('t');
  private readonly lO = label('o');
  private readonly lS = label('s');
  private readonly lP = label('p');
  private personTex: THREE.CanvasTexture | null = null;
  private personMat: THREE.MeshBasicMaterial | null = null;

  constructor() {
    this.group.name = 'dimensions';
    this.group.renderOrder = 10;
    this.person.name = 'person-scale';
    this.person.visible = false;
  }

  private seg(pts: number[], dashed = false): void {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.geos.push(g);
    const l = new THREE.LineSegments(g, dashed ? this.dashMat : this.lineMat);
    if (dashed) l.computeLineDistances();
    l.renderOrder = 10;
    this.group.add(l);
  }

  /** rebuild for the current layout (cm values in labels, metres in the scene) */
  update(L: DoorLayout, M: FrameMetrics, rough: { w: number; h: number }, t: DimLabels): void {
    for (const c of [...this.group.children]) if (!(c instanceof CSS2DObject)) this.group.remove(c);
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;

    const W = L.width * CM, H = L.height * CM, D = L.thickness * CM;
    const x0 = -W / 2, x1 = W / 2, yb = M.y0, yt = M.y0 + H;
    const zf = M.depth / 2 + 0.16;            // just in front of the frame
    const tick = 0.05;
    const hinge = L.hingeSide === 'left' ? -1 : 1;
    const latchX = -hinge * (M.outerW / 2 + 0.16);

    // width: along the floor in front of the leaf, with end ticks and witness lines up to the leaf
    const yw = 0.015;
    this.seg([x0, yw, zf, x1, yw, zf, x0, yw, zf - tick, x0, yw, zf + tick, x1, yw, zf - tick, x1, yw, zf + tick]);
    this.seg([x0, yw, zf, x0, yb, M.depth / 2, x1, yw, zf, x1, yb, M.depth / 2], true);
    this.lW.position.set(-hinge * W * 0.22, yw + 0.02, zf + 0.06);

    // height: vertical on the latch side, outside the frame
    this.seg([latchX, yb, zf * 0.5, latchX, yt, zf * 0.5, latchX - tick, yb, zf * 0.5, latchX + tick, yb, zf * 0.5, latchX - tick, yt, zf * 0.5, latchX + tick, yt, zf * 0.5]);
    this.seg([latchX, yt, zf * 0.5, -hinge * (W / 2), yt, D / 2], true);
    this.lH.position.set(latchX + (latchX > 0 ? 0.04 : -0.04), yb + H / 2, zf * 0.5);

    // thickness: a short gauge across the top corner of the leaf
    const tx = -hinge * (W / 2 - 0.08), ty = yt + 0.05;
    this.seg([tx, ty, -D / 2, tx, ty, D / 2, tx, ty - 0.03, -D / 2, tx, ty + 0.03, -D / 2, tx, ty - 0.03, D / 2, tx, ty + 0.03, D / 2]);
    this.lT.position.set(tx - hinge * 0.02, ty + 0.06, 0.05);

    // rough wall opening: dashed rectangle slightly behind the frame face
    const rw = rough.w * CM / 2, rh = rough.h * CM, zr = -M.depth / 2 - 0.004;
    this.seg([-rw, 0, zr, -rw, rh, zr, -rw, rh, zr, rw, rh, zr, rw, rh, zr, rw, 0, zr], true);
    this.lO.position.set(hinge * (rw - 0.05), rh + 0.1, zr);

    // swing arc on the floor: the clearance the leaf needs (radius = leaf width), from the hinge
    const hx = hinge * (W / 2), seg = 28, arc: number[] = [];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI / 2, a1 = ((i + 1) / seg) * Math.PI / 2;
      arc.push(hx - hinge * Math.cos(a0) * W, 0.012, Math.sin(a0) * W + D / 2, hx - hinge * Math.cos(a1) * W, 0.012, Math.sin(a1) * W + D / 2);
    }
    this.seg(arc, true);
    this.seg([hx, 0.012, D / 2, hx, 0.012, W + D / 2], true);
    const mid = Math.PI * 0.42;
    this.lS.position.set(hx - hinge * Math.cos(mid) * W * 1.12, 0.03, Math.sin(mid) * W * 1.12 + D / 2);

    const r = (cm: number): string => (Math.round(cm * 10) / 10).toString();
    this.lW.element.textContent = `${Math.round(L.width)} ${t.unit}`;
    this.lH.element.textContent = `${Math.round(L.height)} ${t.unit}`;
    this.lT.element.textContent = `${r(L.thickness)} ${t.unit}`;
    this.lO.element.textContent = `${t.opening} ${Math.round(rough.w)}×${Math.round(rough.h)}`;
    this.lS.element.textContent = `${t.swing} ${Math.round(L.width)} ${t.unit}`;
    for (const l of [this.lW, this.lH, this.lT, this.lO, this.lS]) if (!l.parent) this.group.add(l);

    this.buildPerson(hinge, M, t);
  }

  /** 1.75 m silhouette next to the hinge side, flat card facing the camera axis */
  private buildPerson(hinge: number, M: FrameMetrics, t: DimLabels): void {
    if (!this.personTex) {
      const c = document.createElement('canvas'); c.width = 128; c.height = 512;
      const g = c.getContext('2d')!;
      g.fillStyle = 'rgba(200,162,94,0.55)'; g.strokeStyle = 'rgba(200,162,94,0.95)'; g.lineWidth = 3;
      g.beginPath(); g.arc(64, 44, 30, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath();
      g.moveTo(30, 96); g.quadraticCurveTo(64, 82, 98, 96); g.lineTo(108, 270); g.lineTo(92, 274); g.lineTo(88, 170); g.lineTo(84, 500); g.lineTo(68, 500);
      g.lineTo(64, 300); g.lineTo(60, 500); g.lineTo(44, 500); g.lineTo(40, 170); g.lineTo(36, 274); g.lineTo(20, 270); g.closePath(); g.fill(); g.stroke();
      this.personTex = new THREE.CanvasTexture(c);
      this.personTex.colorSpace = THREE.SRGBColorSpace;
      this.personMat = new THREE.MeshBasicMaterial({ map: this.personTex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.4375, 1.75), this.personMat);
      card.position.y = 0.875;
      this.person.add(card, this.lP);
    }
    this.person.position.set(hinge * (M.outerW / 2 + 0.36), 0, 0.5);
    this.lP.position.set(0, 1.86, 0);
    this.lP.element.textContent = t.person;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    this.lineMat.dispose(); this.dashMat.dispose();
    this.personTex?.dispose(); this.personMat?.dispose();
    this.person.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const l of [this.lW, this.lH, this.lT, this.lO, this.lS, this.lP]) l.element.remove();
    this.group.removeFromParent(); this.person.removeFromParent();
  }
}
