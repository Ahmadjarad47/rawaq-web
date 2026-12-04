import { describe, expect, it } from 'vitest';
import { BEATS, STORY_FAMILIES, lookAt } from './door-story-engine';

describe('home world beat ledger', () => {
  it('every beat has a camera endpoint and sane world values', () => {
    for (const b of BEATS) {
      expect(b.cam.p).toHaveLength(3);
      expect(b.cam.t).toHaveLength(3);
      expect(b.cam.fov).toBeGreaterThan(20);
      expect(b.world.open).toBeGreaterThanOrEqual(0);
      expect(b.world.open).toBeLessThanOrEqual(1);
    }
    expect(new Set(BEATS.map((b) => b.id)).size).toBe(BEATS.length);
  });

  it('the door look is a pure function of scroll: forwards and backwards give the same sequence', () => {
    const steps = 400, max = BEATS.length - 1;
    const fwd: string[] = [], back: string[] = [];
    for (let i = 0; i <= steps; i++) { const l = lookAt((i / steps) * max); fwd.push(l.family + '|' + l.color); }
    for (let i = steps; i >= 0; i--) { const l = lookAt((i / steps) * max); back.unshift(l.family + '|' + l.color); }
    expect(back).toEqual(fwd);
  });

  it('the families beat morphs through every scene family', () => {
    const b = BEATS.findIndex((x) => x.id === 'families');
    const seen = new Set<string>();
    for (let k = 0; k < 200; k++) seen.add(lookAt(b - 0.5 + k / 200).family);
    for (const f of STORY_FAMILIES) expect(seen.has(f)).toBe(true);
  });

  it('a hover preview overrides the scroll look, and the final beat ends on the walnut luxury door', () => {
    expect(lookAt(0, { family: 'glass', color: 'white' })).toMatchObject({ family: 'glass', color: 'white' });
    expect(lookAt(BEATS.length - 1)).toMatchObject({ family: 'luxury', color: 'walnut' });
  });
});

import { guestAt } from './door-story-engine';
describe('final-beat guest', () => {
  it('walks up to the handle before the door opens, then steps into the doorway', () => {
    const start = guestAt(0), atDoor = guestAt(0.42), opened = guestAt(0.66), end = guestAt(1);
    expect(start.open).toBe(0);
    expect(atDoor.open).toBe(0);
    expect(start.z).toBeGreaterThan(atDoor.z);
    expect(opened.open).toBe(1);
    expect(end.open).toBe(1);
    expect(end.z).toBeLessThan(0.1);
    expect(Math.abs(end.x)).toBeLessThan(0.15);
  });
  it('is a pure function of progress (same pose forwards and backwards)', () => {
    for (const k of [0.1, 0.37, 0.5, 0.81]) expect(guestAt(k)).toEqual(guestAt(k));
  });
});
