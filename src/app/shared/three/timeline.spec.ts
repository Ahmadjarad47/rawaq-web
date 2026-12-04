import { EASE, Timeline, Tween, clamp01, lerp, seg } from './timeline';

describe('timeline', () => {
  it('easings hit their end points and stay monotonic', () => {
    for (const [name, fn] of Object.entries(EASE)) {
      if (name === 'outBack') continue; // overshoots on purpose
      expect(fn(0)).toBeCloseTo(0); expect(fn(1)).toBeCloseTo(1);
      let prev = -1;
      for (let i = 0; i <= 20; i++) { const v = fn(i / 20); expect(v).toBeGreaterThanOrEqual(prev - 1e-9); prev = v; }
    }
    expect(EASE.outBack(0.8)).toBeGreaterThan(1);
    expect(clamp01(NaN)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
  });

  it('seg is 0 before, 1 after and eased inside', () => {
    expect(seg(0, 100, 200)).toBe(0);
    expect(seg(150, 100, 200)).toBe(0.5);
    expect(seg(999, 100, 200)).toBe(1);
    expect(seg(150, 100, 200, EASE.inQuad)).toBe(0.25);
    expect(seg(5, 10, 10)).toBe(0);
    expect(seg(10, 10, 10)).toBe(1);
  });

  it('plays, pauses, scrubs, changes speed and stops at the end', () => {
    const t = new Timeline(1000);
    expect(t.update(100)).toBe(false); // not playing
    t.play();
    expect(t.update(250)).toBe(true);
    expect(t.time).toBe(250);
    t.setSpeed(2);
    t.update(100);
    expect(t.time).toBe(450);
    t.pause();
    t.update(100);
    expect(t.time).toBe(450);
    t.seek(-50); expect(t.time).toBe(0);
    t.seek(5000); expect(t.time).toBe(1000);
    t.seekProgress(0.5); expect(t.time).toBe(500); expect(t.progress).toBe(0.5);
    t.play(); t.update(10_000);
    expect(t.time).toBe(1000); expect(t.playing).toBe(false); expect(t.atEnd).toBe(true);
    t.play(); // restarts from the beginning when finished
    expect(t.time).toBe(0); expect(t.playing).toBe(true);
    t.setSpeed(-3); expect(t.speed).toBe(1);
  });

  it('tween animates, jumps and reports activity', () => {
    const v = new Tween(0);
    v.go(10, 100, EASE.linear);
    expect(v.active).toBe(true);
    expect(v.update(50)).toBe(true);
    expect(v.value).toBe(5);
    expect(v.update(80)).toBe(false);
    expect(v.value).toBe(10);
    v.go(0, 0); expect(v.value).toBe(0);
    v.go(7, 500); v.jump(); expect(v.value).toBe(7); expect(v.active).toBe(false);
  });
});
