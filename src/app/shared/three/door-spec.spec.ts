import { DOOR_FAMILIES } from '../../domain/catalog/product';
import {
  DEFAULT_SPEC, DOOR_LIMITS, DoorSpec, ProductLike, buildDoorLayout, hingeYs, normalizeSpec, outlineStrips, roughOpening, sameStructure, specFromOrderItem, specFromProduct, specFromQuoteLine,
} from './door-spec';

const spec = (o: Partial<DoorSpec> = {}): DoorSpec => ({ ...DEFAULT_SPEC, ...o });
const product: ProductLike = { family: 'modern', type: 'PVC', colors: ['oak', 'white'], width: 90, height: 210 };

describe('door spec', () => {
  it('clamps dimensions to 60-150 x 180-260 and repairs invalid numbers', () => {
    const lo = normalizeSpec(spec({ widthCm: 10, heightCm: 50, thicknessCm: 0 }));
    expect([lo.widthCm, lo.heightCm, lo.thicknessCm]).toEqual([DOOR_LIMITS.minW, DOOR_LIMITS.minH, DOOR_LIMITS.minT]);
    const hi = normalizeSpec(spec({ widthCm: 400, heightCm: 999, thicknessCm: 20 }));
    expect([hi.widthCm, hi.heightCm, hi.thicknessCm]).toEqual([DOOR_LIMITS.maxW, DOOR_LIMITS.maxH, DOOR_LIMITS.maxT]);
    const bad = normalizeSpec(spec({ widthCm: NaN, heightCm: Infinity }));
    expect(bad.widthCm).toBe(90);
    expect(bad.heightCm).toBe(210);
  });

  it('maps a product with default / explicit accessories', () => {
    const d = specFromProduct(product, { colorId: 'white' });
    expect(d).toMatchObject({ family: 'modern', type: 'PVC', colorId: 'white', widthCm: 90, heightCm: 210, handle: true, lock: true, frame: false, glassPanel: false, opening: 'left' });
    const a = specFromProduct(product, { accessories: ['frame', 'glass'], widthCm: 120, heightCm: 999 });
    expect(a).toMatchObject({ handle: false, lock: false, frame: true, glassPanel: true, widthCm: 120, heightCm: DOOR_LIMITS.maxH, colorId: 'oak' });
  });

  it('maps quote lines and order items', () => {
    const q = specFromQuoteLine({ family: 'glass', type: 'WPVC', color: 'black', width: 100, height: 220, accessories: [{ id: 'handle' }, { id: 'frame' }] });
    expect(q).toMatchObject({ family: 'glass', colorId: 'black', widthCm: 100, heightCm: 220, handle: true, lock: false, frame: true, thicknessCm: 4.5 });
    const o = specFromOrderItem({ color: 'walnut', width: 80 }, product);
    expect(o).toMatchObject({ colorId: 'walnut', widthCm: 80, heightCm: 210, family: 'modern' });
    expect(specFromOrderItem({}, product).colorId).toBe('oak');
  });

  it('places hinges ~25 cm from top and bottom, plus a middle one from 210 cm', () => {
    expect(hingeYs(200)).toEqual([175, 25]);
    expect(hingeYs(210)).toEqual([185, 105, 25]);
    expect(hingeYs(250)).toEqual([225, 125, 25]);
    const l = buildDoorLayout(spec({ heightCm: 230 }));
    expect(l.hingeY).toEqual([205, 115, 25]);
  });

  it('puts the handle at ~100 cm on the latch side, opposite the hinges', () => {
    const left = buildDoorLayout(spec({ opening: 'left' }));
    expect(left.hingeX).toBe(0); expect(left.latchX).toBe(90);
    expect(left.handle!.y).toBe(100);
    expect(left.handle!.x).toBeGreaterThan(45);
    const right = buildDoorLayout(spec({ opening: 'right' }));
    expect(right.hingeX).toBe(90);
    expect(right.handle!.x).toBeLessThan(45);
  });

  it('decides geometry per family', () => {
    const L = Object.fromEntries(DOOR_FAMILIES.map((f) => [f, buildDoorLayout(spec({ family: f }))]));
    expect(L['plain'].panels.length + L['plain'].grooves.length).toBe(0);
    expect(L['engraved'].grooves.every((g) => g.kind === 'ring')).toBe(true);
    expect(L['engraved'].grooves.length).toBe(2);
    expect(L['modern'].grooves.length).toBeGreaterThanOrEqual(3);
    expect(L['modern'].handle!.style).toBe('bar');
    expect(L['decorative'].panels.some((p) => p.arch > 0)).toBe(true);
    expect(L['decorative'].panels.every((p) => p.kind === 'ring')).toBe(true);
    expect(L['luxury'].panels.every((p) => p.kind === 'slab')).toBe(true);
    expect(L['luxury'].inlays.length).toBe(8);
    expect(L['luxury'].handle!.style).toBe('pull');
    expect(L['concealed'].handle).toBeNull();
    expect(L['concealed'].lock!.kind).toBe('latch');
    expect(L['concealed'].frame.hidden).toBe(true);
    expect(L['sliding'].sliding).not.toBeNull();
    expect(L['sliding'].hingeY).toEqual([]);
    expect(L['sliding'].handle!.style).toBe('recessed');
    expect(L['glass'].glass!.frosted).toBe(true);
    expect(L['glass'].glass!.rect.y).toBeGreaterThan(L['glass'].height * 0.3);
    expect(L['plain'].sliding).toBeNull();
  });

  it('honours handle/lock/frame/glass flags', () => {
    const none = buildDoorLayout(spec({ handle: false, lock: false }));
    expect(none.handle).toBeNull(); expect(none.lock).toBeNull();
    expect(buildDoorLayout(spec({ frame: true })).architrave).not.toBeNull();
    expect(buildDoorLayout(spec({ frame: false })).architrave).toBeNull();
    const clear = buildDoorLayout(spec({ family: 'glass', glassStyle: 'clear' }));
    expect(clear.glass!.frosted).toBe(false);
  });

  it('adds a vision panel and drops decoration that would overlap it', () => {
    const base = buildDoorLayout(spec({ family: 'engraved' }));
    const withGlass = buildDoorLayout(spec({ family: 'engraved', glassPanel: true }));
    expect(withGlass.glass).not.toBeNull();
    expect(withGlass.grooves.length).toBeLessThan(base.grooves.length);
    expect(buildDoorLayout(spec({ family: 'concealed', glassPanel: true })).glass).toBeNull();
  });

  it('keeps all decoration inside the leaf', () => {
    for (const f of DOOR_FAMILIES) for (const [w, h] of [[60, 180], [90, 210], [150, 260]]) {
      const l = buildDoorLayout(spec({ family: f, widthCm: w, heightCm: h }));
      const rects = [...l.grooves.map((g) => g.rect), ...l.panels.map((p) => ({ ...p.rect, h: p.rect.h + p.arch })), ...l.inlays, ...(l.glass ? [l.glass.rect] : [])];
      for (const r of rects) {
        expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(w + 1e-6); expect(r.y + r.h).toBeLessThanOrEqual(h + 1e-6);
        expect(r.w).toBeGreaterThan(0); expect(r.h).toBeGreaterThan(0);
      }
    }
  });

  it('structure comparison ignores size and colour only', () => {
    expect(sameStructure(spec(), spec({ widthCm: 120, colorId: 'oak' }))).toBe(true);
    expect(sameStructure(spec(), spec({ handle: false }))).toBe(false);
    expect(sameStructure(spec(), spec({ family: 'glass' }))).toBe(false);
  });

  it('outline strips and rough opening', () => {
    const s = outlineStrips({ x: 0, y: 0, w: 10, h: 20 }, 1);
    expect(s).toHaveLength(4);
    expect(roughOpening(spec()).w).toBeGreaterThan(90 + 10);
    expect(roughOpening(spec()).h).toBeGreaterThan(210);
  });
});
