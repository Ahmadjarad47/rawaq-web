/** Installation simulation: step plan + master clock + camera keyframes. PURE (no three). */
import { EASE, Timeline, clamp01, lerp, seg } from './timeline';

export type InstallPart = 'opening' | 'frame' | 'leaf' | 'hardware' | 'architrave' | 'door';

/**
 * Camera pose around the door.
 * az/el in radians (az 0 = straight in front, + = towards the viewer's right), dist in DOOR HEIGHTS,
 * ty = target height as a fraction of the door height, tx = target offset towards the latch side
 * as a fraction of half the door width (-1 hinge side … +1 latch side).
 */
export interface CameraPose { az: number; el: number; dist: number; ty: number; tx: number }

export interface InstallStep {
  id: string;
  titleKey: string;
  descKey: string;
  durationMs: number;
  camera: CameraPose;
  highlight: InstallPart;
}

export const INSTALL_STEPS: readonly InstallStep[] = [
  { id: 'measure', titleKey: 'three.step.measure', descKey: 'three.step.measure.d', durationMs: 4500, highlight: 'opening', camera: { az: 0.3, el: 0.07, dist: 2.25, ty: 0.5, tx: 0 } },
  { id: 'prepare', titleKey: 'three.step.prepare', descKey: 'three.step.prepare.d', durationMs: 4200, highlight: 'opening', camera: { az: -0.55, el: 0.2, dist: 1.25, ty: 0.42, tx: 0 } },
  { id: 'frame', titleKey: 'three.step.frame', descKey: 'three.step.frame.d', durationMs: 5200, highlight: 'frame', camera: { az: 0.62, el: 0.14, dist: 2.05, ty: 0.5, tx: 0 } },
  { id: 'leaf', titleKey: 'three.step.leaf', descKey: 'three.step.leaf.d', durationMs: 5000, highlight: 'leaf', camera: { az: -0.5, el: 0.1, dist: 2.0, ty: 0.52, tx: 0 } },
  { id: 'hardware', titleKey: 'three.step.hardware', descKey: 'three.step.hardware.d', durationMs: 3600, highlight: 'hardware', camera: { az: 0.28, el: 0.05, dist: 0.8, ty: 0.47, tx: 0.9 } },
  { id: 'trim', titleKey: 'three.step.trim', descKey: 'three.step.trim.d', durationMs: 4600, highlight: 'architrave', camera: { az: -0.22, el: 0.26, dist: 1.2, ty: 0.82, tx: 0 } },
  { id: 'test', titleKey: 'three.step.test', descKey: 'three.step.test.d', durationMs: 7000, highlight: 'door', camera: { az: 0.7, el: 0.12, dist: 3.1, ty: 0.48, tx: 0 } },
];

export const totalDuration = (steps: readonly InstallStep[] = INSTALL_STEPS): number => steps.reduce((s, x) => s + x.durationMs, 0);
export const stepStart = (i: number, steps: readonly InstallStep[] = INSTALL_STEPS): number => {
  let t = 0;
  for (let k = 0; k < Math.min(i, steps.length); k++) t += steps[k].durationMs;
  return t;
};
export const stepEnd = (i: number, steps: readonly InstallStep[] = INSTALL_STEPS): number => stepStart(i + 1, steps);

/** index of the step that owns time t (the last step owns the very end) */
export const stepIndexAt = (t: number, steps: readonly InstallStep[] = INSTALL_STEPS): number => {
  let acc = 0;
  for (let i = 0; i < steps.length; i++) {
    acc += steps[i].durationMs;
    if (t < acc) return Math.max(0, i);
  }
  return steps.length - 1;
};
/** 0..1 inside the owning step */
export const stepProgressAt = (t: number, steps: readonly InstallStep[] = INSTALL_STEPS): number => {
  const i = stepIndexAt(t, steps);
  return clamp01((t - stepStart(i, steps)) / steps[i].durationMs);
};

/** the fly time at the start of each step (camera moves, then holds) */
export const flyMs = (step: InstallStep): number => Math.min(1500, step.durationMs * 0.4);

export const cameraAt = (t: number, steps: readonly InstallStep[] = INSTALL_STEPS): CameraPose => {
  const i = stepIndexAt(t, steps);
  const cur = steps[i].camera;
  if (i === 0) return cur;
  const prev = steps[i - 1].camera;
  const k = seg(t, stepStart(i, steps), stepStart(i, steps) + flyMs(steps[i]), EASE.inOutCubic);
  return {
    az: lerp(prev.az, cur.az, k), el: lerp(prev.el, cur.el, k), dist: lerp(prev.dist, cur.dist, k),
    ty: lerp(prev.ty, cur.ty, k), tx: lerp(prev.tx, cur.tx, k),
  };
};

/** camera pose -> world vectors (metres). `latchSign` is -1/+1: world x side of the latch. */
export const poseToVectors = (
  pose: CameraPose, doorHeightM: number, doorWidthM: number, latchSign: number,
): { position: [number, number, number]; target: [number, number, number] } => {
  const target: [number, number, number] = [pose.tx * latchSign * doorWidthM * 0.5, pose.ty * doorHeightM, 0];
  const r = pose.dist * doorHeightM;
  const ce = Math.cos(pose.el);
  return {
    target,
    position: [target[0] + r * Math.sin(pose.az) * ce, target[1] + r * Math.sin(pose.el), target[2] + r * Math.cos(pose.az) * ce],
  };
};

export const SPEEDS = [0.5, 1, 2] as const;

/** Master clock over all steps with step-aware helpers. */
export class InstallSim {
  readonly timeline: Timeline;
  readonly total: number;

  constructor(readonly steps: readonly InstallStep[] = INSTALL_STEPS) {
    this.total = totalDuration(steps);
    this.timeline = new Timeline(this.total);
  }

  get time(): number { return this.timeline.time; }
  get playing(): boolean { return this.timeline.playing; }
  get step(): number { return stepIndexAt(this.time, this.steps); }
  get stepProgress(): number { return stepProgressAt(this.time, this.steps); }
  get camera(): CameraPose { return cameraAt(this.time, this.steps); }

  play(): void { this.timeline.play(); }
  pause(): void { this.timeline.pause(); }
  toggle(): void { this.timeline.toggle(); }
  seek(ms: number): void { this.timeline.seek(ms); }
  seekProgress(p: number): void { this.timeline.seekProgress(p); }
  setSpeed(s: number): void { this.timeline.setSpeed(s); }
  /** jump to the start of step i (plays from there) */
  goStep(i: number): void { this.timeline.seek(stepStart(Math.min(this.steps.length - 1, Math.max(0, i)), this.steps)); }
  /** jump to the END state of step i (manual stepping / reduced motion) */
  completeStep(i: number): void { this.timeline.seek(stepEnd(Math.min(this.steps.length - 1, Math.max(0, i)), this.steps)); }
  update(dtMs: number): boolean { return this.timeline.update(dtMs); }
}
