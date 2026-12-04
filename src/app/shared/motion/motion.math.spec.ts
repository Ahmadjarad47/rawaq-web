import {
  clamp01, countAt, easeInOutCubic, easeOutCubic, insetFor, progress, scrollRatio, splitWords, staggerDelay, stepDirection, tiltAngles, tweenValue,
} from './motion.math';

describe('motion math', () => {
  it('staggerDelay steps by 60ms and caps at 8 items', () => {
    expect(staggerDelay(0)).toBe(0);
    expect(staggerDelay(3)).toBe(180);
    expect(staggerDelay(7)).toBe(420);
    expect(staggerDelay(8)).toBe(420);
    expect(staggerDelay(50)).toBe(420);
    expect(staggerDelay(-2)).toBe(0);
    expect(staggerDelay(2, 80, 4)).toBe(160);
    expect(staggerDelay(9, 80, 4)).toBe(240);
  });

  it('progress and easing stay within 0..1 and are monotonic', () => {
    expect(progress(0, 400)).toBe(0);
    expect(progress(200, 400)).toBe(0.5);
    expect(progress(900, 400)).toBe(1);
    expect(progress(10, 0)).toBe(1);
    expect(clamp01(NaN)).toBe(0);
    let prev = 0;
    for (let i = 1; i <= 10; i++) { const v = easeOutCubic(i / 10); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5); // ease-out is front-loaded
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
  });

  it('tweenValue / countAt interpolate and land exactly on the target', () => {
    expect(tweenValue(10, 20, 0.5)).toBe(15);
    expect(tweenValue(10, 20, 2)).toBe(20);
    expect(countAt(0, 100, 0, 1000)).toBe(0);
    expect(countAt(0, 100, 1000, 1000)).toBe(100);
    expect(countAt(100, 40, 5000, 400)).toBe(40);
    expect(countAt(0, 100, 100, 1000)).toBeGreaterThan(10);
  });

  it('splitWords splits on whitespace only (Arabic letters are never separated)', () => {
    expect(splitWords('أبواب تدوم طويلًا،  بتصميم')).toEqual(['أبواب', 'تدوم', 'طويلًا،', 'بتصميم']);
    expect(splitWords('  one two ')).toEqual(['one', 'two']);
    expect(splitWords('')).toEqual([]);
    expect(splitWords('طويلًا')[0].length).toBe('طويلًا'.length);
  });

  it('scrollRatio handles short pages and clamps', () => {
    expect(scrollRatio(0, 1000, 500)).toBe(0);
    expect(scrollRatio(250, 1000, 500)).toBe(0.5);
    expect(scrollRatio(900, 1000, 500)).toBe(1);
    expect(scrollRatio(10, 400, 500)).toBe(0);
  });

  it('insetFor produces a physical inset that exposes exactly the box', () => {
    expect(insetFor({ left: 10, top: 4, width: 80, height: 30 }, { width: 300, height: 40 }, 99)).toBe('inset(4px 210px 6px 10px round 99px)');
    expect(insetFor({ left: 0, top: 0, width: 300, height: 40 }, { width: 300, height: 40 }, 10)).toBe('inset(0px 0px 0px 0px round 10px)');
  });

  it('tiltAngles is zero at the centre and signs follow the pointer', () => {
    expect(tiltAngles(0.5, 0.5, 6)).toEqual({ rx: 0, ry: 0 });
    const tr = tiltAngles(1, 0, 6); // top-right
    expect(tr.ry).toBe(6);
    expect(tr.rx).toBe(6);
    const bl = tiltAngles(0, 1, 6);
    expect(bl.ry).toBe(-6);
    expect(bl.rx).toBe(-6);
    expect(tiltAngles(5, -3, 4)).toEqual({ rx: 4, ry: 4 });
  });

  it('stepDirection', () => {
    expect(stepDirection(2, 3)).toBe('fwd');
    expect(stepDirection(4, 2)).toBe('back');
    expect(stepDirection(2, 2)).toBe('fwd');
  });
});
