import { describe, expect, it } from 'vitest';
import { BEATS, CAMERA_KEYS, GALLERY_BEATS, STORY_FAMILIES, cameraAt, focusAt, followStep, guestAt, nicheAt } from './gallery-engine';
import { BAYS } from './gallery-geometry';

const IDS = ['hero', 'statement', 'anatomy', 'families', 'concealed-1', 'concealed-2', 'concealed-3', 'sectors', 'climate', 'mood-quiet', 'mood-light', 'mood-presence', 'path', 'projects', 'final'];

describe('gallery beat ledger', () => {
  it('has the 15 page beats, in order, with sane camera and world values', () => {
    expect(GALLERY_BEATS.map((b) => b.id)).toEqual(IDS);
    expect(BEATS).toBe(GALLERY_BEATS);
    for (const b of GALLERY_BEATS) {
      expect(b.cam.p).toHaveLength(3);
      expect(b.cam.t).toHaveLength(3);
      expect(b.cam.fov).toBeGreaterThan(20);
      expect(b.world.open).toBeGreaterThanOrEqual(0);
      expect(b.world.open).toBeLessThanOrEqual(1);
    }
    expect(new Set(GALLERY_BEATS.map((b) => b.id)).size).toBe(GALLERY_BEATS.length);
  });

  it('every beat focuses a bay that exists', () => {
    const ids = new Set(BAYS.map((b) => b.id));
    for (const b of GALLERY_BEATS) for (const f of typeof b.focus === 'string' ? [b.focus] : b.focus) expect(ids.has(f)).toBe(true);
    for (let k = 0; k <= 140; k++) expect(ids.has(focusAt((k / 140) * (GALLERY_BEATS.length - 1)))).toBe(true);
  });

  it('the camera only walks forward: z never increases across the beat poses nor along the path', () => {
    for (let i = 1; i < GALLERY_BEATS.length; i++) expect(GALLERY_BEATS[i].cam.p[2]).toBeLessThanOrEqual(GALLERY_BEATS[i - 1].cam.p[2] + 1e-9);
    for (let i = 1; i < CAMERA_KEYS.length; i++) expect(CAMERA_KEYS[i].v[2]).toBeLessThanOrEqual(CAMERA_KEYS[i - 1].v[2] + 1e-9);
    let last = Infinity;
    for (let k = 0; k <= 1400; k++) {
      const z = cameraAt((k / 1400) * (GALLERY_BEATS.length - 1)).p[2];
      expect(z).toBeLessThanOrEqual(last + 1e-9);
      last = z;
    }
  });

  it('the camera path passes through every beat pose', () => {
    for (const [i, b] of GALLERY_BEATS.entries()) {
      if (b.cam.sweep) continue;
      const c = cameraAt(i);
      expect(c.p[2]).toBeCloseTo(b.cam.p[2], 6);
      expect(c.fov).toBeCloseTo(b.cam.fov, 6);
    }
  });
});

describe('nicheAt (the door look in front of the camera)', () => {
  it('is a pure function of scroll: forwards and backwards give the same sequence', () => {
    const steps = 400, max = GALLERY_BEATS.length - 1;
    const fwd: string[] = [], back: string[] = [];
    for (let i = 0; i <= steps; i++) { const l = nicheAt((i / steps) * max); fwd.push(l.family + '|' + l.color); }
    for (let i = steps; i >= 0; i--) { const l = nicheAt((i / steps) * max); back.unshift(l.family + '|' + l.color); }
    expect(back).toEqual(fwd);
  });

  it('the families beat walks past every scene family, and the focused niche follows', () => {
    const b = GALLERY_BEATS.findIndex((x) => x.id === 'families');
    const seen = new Set<string>(), niches = new Set<string>();
    for (let k = 0; k < 200; k++) { seen.add(nicheAt(b - 0.5 + k / 200).family); niches.add(focusAt(b - 0.5 + k / 200)); }
    for (const f of STORY_FAMILIES) expect(seen.has(f)).toBe(true);
    expect(niches.size).toBe(STORY_FAMILIES.length);
  });

  it('returns the beat, the hero look at the start and the walnut luxury door at the end', () => {
    expect(nicheAt(0)).toMatchObject({ family: 'modern', color: 'walnut', beat: 0 });
    expect(nicheAt(7)).toMatchObject({ beat: 7 });
    expect(nicheAt(GALLERY_BEATS.length - 1)).toMatchObject({ family: 'luxury', color: 'walnut' });
  });

  it('a hover preview overrides the scroll look', () => {
    expect(nicheAt(3, { family: 'glass', color: 'white' })).toMatchObject({ family: 'glass', color: 'white' });
    expect(nicheAt(5, { family: 'plain' }).color).toBe('white');
  });
});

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

describe('followStep (camera speed cap)', () => {
  const run = (from: number, to: number): { secs: number; doors: string[] } => {
    let p = from, secs = 0; const doors: string[] = [];
    while (p !== to && secs < 120) { p = followStep(p, to, 1 / 60); secs += 1 / 60; const f = focusAt(p); if (doors[doors.length - 1] !== f) doors.push(f); }
    return { secs, doors };
  };
  it('walks past every family door at a readable pace after a big flick', () => {
    const fam = BEATS.findIndex((b) => b.id === 'families');
    const { secs, doors } = run(fam - 0.5, fam + 0.5);
    const fams = doors.filter((d) => /^f\d$/.test(d));
    expect(fams.length).toBe(STORY_FAMILIES.length); // every door is shown, none skipped
    expect(secs / fams.length).toBeGreaterThan(0.7); // a fast flick still gives each door ~1 s
  });
  it('reaches the target and never overshoots', () => {
    let p = 1;
    for (let i = 0; i < 6000 && p !== 5; i++) { p = followStep(p, 5, 1 / 60); expect(p).toBeLessThanOrEqual(5); }
    expect(p).toBe(5);
  });
  it('very long jumps still finish in reasonable time', () => {
    expect(run(0, BEATS.length - 1).secs).toBeLessThan(25);
  });
});
