import { describe, expect, it } from 'vitest';
import { damp, progressAt } from './scroll-conductor';

describe('scroll conductor', () => {
  const anchors = [100, 500, 900];
  it('maps scroll to a fractional chapter, clamped at both ends', () => {
    expect(progressAt(0, anchors)).toBe(0);
    expect(progressAt(300, anchors)).toBeCloseTo(0.5);
    expect(progressAt(500, anchors)).toBe(1);
    expect(progressAt(800, anchors)).toBeCloseTo(1.75);
    expect(progressAt(5000, anchors)).toBe(2);
  });
  it('is reversible: the same scroll gives the same state', () => {
    expect(progressAt(640, anchors)).toBe(progressAt(640, anchors));
  });
  it('damps towards the target without overshooting, independent of frame rate', () => {
    const a = damp(0, 1, 5, 1 / 60);
    const b = damp(damp(0, 1, 5, 1 / 120), 1, 5, 1 / 120);
    expect(a).toBeGreaterThan(0); expect(a).toBeLessThan(1);
    expect(a).toBeCloseTo(b, 6);
  });
});
