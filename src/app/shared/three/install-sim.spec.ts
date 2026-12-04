import {
  INSTALL_STEPS, InstallSim, cameraAt, flyMs, poseToVectors, stepEnd, stepIndexAt, stepProgressAt, stepStart, totalDuration,
} from './install-sim';

describe('install simulation plan', () => {
  it('has the seven steps and a 25-35 s total', () => {
    expect(INSTALL_STEPS.map((s) => s.id)).toEqual(['measure', 'prepare', 'frame', 'leaf', 'hardware', 'trim', 'test']);
    const total = totalDuration();
    expect(total).toBeGreaterThanOrEqual(25_000);
    expect(total).toBeLessThanOrEqual(35_000);
    for (const s of INSTALL_STEPS) { expect(s.titleKey.startsWith('three.')).toBe(true); expect(s.descKey.startsWith('three.')).toBe(true); expect(s.durationMs).toBeGreaterThan(0); }
  });

  it('step boundaries are contiguous', () => {
    expect(stepStart(0)).toBe(0);
    for (let i = 0; i < INSTALL_STEPS.length; i++) expect(stepEnd(i)).toBe(stepStart(i + 1));
    expect(stepEnd(INSTALL_STEPS.length - 1)).toBe(totalDuration());
  });

  it('maps time to the owning step and its progress', () => {
    expect(stepIndexAt(0)).toBe(0);
    expect(stepIndexAt(stepEnd(0) - 1)).toBe(0);
    expect(stepIndexAt(stepEnd(0))).toBe(1);
    expect(stepIndexAt(totalDuration())).toBe(INSTALL_STEPS.length - 1);
    expect(stepIndexAt(-5)).toBe(0);
    expect(stepProgressAt(stepStart(2) + INSTALL_STEPS[2].durationMs / 2)).toBeCloseTo(0.5);
    expect(stepProgressAt(totalDuration())).toBe(1);
  });

  it('flies the camera between keyframes then holds', () => {
    const s1 = INSTALL_STEPS[1];
    const at0 = cameraAt(stepStart(1) + 0.001);
    expect(at0.az).toBeCloseTo(INSTALL_STEPS[0].camera.az, 2);
    const held = cameraAt(stepStart(1) + flyMs(s1) + 10);
    expect(held).toEqual(s1.camera);
    const mid = cameraAt(stepStart(1) + flyMs(s1) / 2);
    const a = INSTALL_STEPS[0].camera.dist, b = s1.camera.dist;
    expect(mid.dist).toBeGreaterThan(Math.min(a, b)); expect(mid.dist).toBeLessThan(Math.max(a, b));
    expect(cameraAt(0)).toEqual(INSTALL_STEPS[0].camera);
  });

  it('turns a pose into world vectors', () => {
    const v = poseToVectors({ az: 0, el: 0, dist: 2, ty: 0.5, tx: 0 }, 2, 0.9, 1);
    expect(v.target).toEqual([0, 1, 0]);
    expect(v.position[2]).toBeCloseTo(4); expect(v.position[1]).toBeCloseTo(1); expect(v.position[0]).toBeCloseTo(0);
    const side = poseToVectors({ az: 0, el: 0, dist: 1, ty: 0.5, tx: 1 }, 2, 1, -1);
    expect(side.target[0]).toBeCloseTo(-0.5);
  });
});

describe('InstallSim', () => {
  it('scrubs, steps, plays at speed and stops at the end', () => {
    const sim = new InstallSim();
    expect(sim.step).toBe(0);
    sim.goStep(3); expect(sim.time).toBe(stepStart(3)); expect(sim.step).toBe(3);
    sim.completeStep(3); expect(sim.time).toBe(stepEnd(3)); expect(sim.step).toBe(4);
    sim.seekProgress(0); expect(sim.time).toBe(0);
    sim.setSpeed(2); sim.play();
    sim.update(1000); expect(sim.time).toBe(2000);
    sim.pause(); sim.update(1000); expect(sim.time).toBe(2000);
    sim.seekProgress(1); expect(sim.step).toBe(INSTALL_STEPS.length - 1); expect(sim.stepProgress).toBe(1);
    sim.goStep(99); expect(sim.step).toBe(INSTALL_STEPS.length - 1);
    sim.completeStep(99); expect(sim.time).toBe(sim.total);
    sim.play(); sim.update(1e9); expect(sim.playing).toBe(false);
  });
});
