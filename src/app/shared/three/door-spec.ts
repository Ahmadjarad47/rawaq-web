/**
 * Pure door description + layout (no three, no Angular). Everything is in centimetres.
 * Leaf coordinates: x runs left -> right as seen from the FRONT (the side the door opens towards),
 * y runs from the bottom edge of the leaf (0) to its top edge (heightCm).
 */
import { materialOf, shapeOf } from '../../domain/catalog/product';
import type { DoorColorId, DoorFamily, DoorMaterial as DoorType, Product } from '../../domain/catalog/product';

export const DOOR_LIMITS = { minW: 60, maxW: 150, minH: 180, maxH: 260, minT: 3, maxT: 6 } as const;

export type DoorOpening = 'left' | 'right';
export type GlassStyle = 'frosted' | 'clear';

export interface DoorSpec {
  family: DoorFamily;
  type: DoorType;
  colorId: string;
  widthCm: number;
  heightCm: number;
  thicknessCm: number;
  handle: boolean;
  lock: boolean;
  /** architrave / casing around the frame */
  frame: boolean;
  glassPanel: boolean;
  /** side of the HINGES seen from the front ('left' = hinges on the left, handle on the right) */
  opening: DoorOpening;
  glassStyle?: GlassStyle;
}

const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
export const clampNum = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const round1 = (v: number): number => Math.round(v * 10) / 10;

export const defaultThickness = (type: string): number => (materialOf(type) === 'WPVC' ? 4.5 : 4);

/** Clamps every dimension to the supported range and fills invalid numbers with sane defaults. */
export const normalizeSpec = (s: DoorSpec): DoorSpec => ({
  ...s,
  widthCm: round1(clampNum(num(s.widthCm, 90), DOOR_LIMITS.minW, DOOR_LIMITS.maxW)),
  heightCm: round1(clampNum(num(s.heightCm, 210), DOOR_LIMITS.minH, DOOR_LIMITS.maxH)),
  thicknessCm: round1(clampNum(num(s.thicknessCm, defaultThickness(s.type)), DOOR_LIMITS.minT, DOOR_LIMITS.maxT)),
  opening: s.opening === 'right' ? 'right' : 'left',
});

export const DEFAULT_SPEC: DoorSpec = {
  family: 'plain', type: 'WPVC', colorId: 'white', widthCm: 90, heightCm: 210, thicknessCm: 4.5,
  handle: true, lock: true, frame: false, glassPanel: false, opening: 'left',
};

/** the subset of Product the mappers need */
export type ProductLike = Pick<Product, 'family' | 'type' | 'width' | 'height'> & { colors: readonly string[] };

export interface ProductSpecOpts {
  colorId?: string;
  widthCm?: number;
  heightCm?: number;
  thicknessCm?: number;
  opening?: DoorOpening;
  /** accessory ids (handle, lock, hinges, frame, glass) — when omitted: handle+lock on, frame+glass off */
  accessories?: readonly string[];
  glassStyle?: GlassStyle;
}

export const specFromProduct = (
  product: ProductLike,
  opts: ProductSpecOpts = {},
): DoorSpec => {
  const acc = opts.accessories;
  const has = (id: string, dflt: boolean): boolean => (acc ? acc.includes(id) : dflt);
  return normalizeSpec({
    family: shapeOf(product.family),
    type: materialOf(product.type),
    colorId: opts.colorId ?? product.colors[0] ?? 'white',
    widthCm: opts.widthCm ?? product.width,
    heightCm: opts.heightCm ?? product.height,
    thicknessCm: opts.thicknessCm ?? defaultThickness(product.type),
    handle: has('handle', true),
    lock: has('lock', true),
    frame: has('frame', false),
    glassPanel: has('glass', false),
    opening: opts.opening ?? 'left',
    glassStyle: opts.glassStyle,
  });
};

export interface QuoteLineLike {
  family: string;
  type: string;
  color: string;
  width: number;
  height: number;
  accessories: readonly { id: string }[];
}
export const specFromQuoteLine = (line: QuoteLineLike, opts: { opening?: DoorOpening } = {}): DoorSpec =>
  normalizeSpec({
    family: shapeOf(line.family),
    type: materialOf(line.type),
    colorId: line.color,
    widthCm: line.width,
    heightCm: line.height,
    thicknessCm: defaultThickness(line.type),
    handle: line.accessories.some((a) => a.id === 'handle'),
    lock: line.accessories.some((a) => a.id === 'lock'),
    frame: line.accessories.some((a) => a.id === 'frame'),
    glassPanel: line.accessories.some((a) => a.id === 'glass'),
    opening: opts.opening ?? 'left',
  });

export interface OrderItemLike { color?: string; width?: number; height?: number }
export const specFromOrderItem = (
  item: OrderItemLike,
  product: ProductLike,
  opts: { opening?: DoorOpening; accessories?: readonly string[] } = {},
): DoorSpec =>
  specFromProduct(product, { colorId: item.color, widthCm: item.width, heightCm: item.height, opening: opts.opening, accessories: opts.accessories });

/** true when the two specs need different GEOMETRY (not just different dimensions/colour). */
export const sameStructure = (a: DoorSpec, b: DoorSpec): boolean =>
  a.family === b.family && a.type === b.type && a.handle === b.handle && a.lock === b.lock && a.frame === b.frame &&
  a.glassPanel === b.glassPanel && a.opening === b.opening && (a.glassStyle ?? 'frosted') === (b.glassStyle ?? 'frosted') &&
  a.thicknessCm === b.thicknessCm;

// ---------------------------------------------------------------------------------------------- layout
export interface Rect { x: number; y: number; w: number; h: number }
export type HandleStyle = 'lever' | 'bar' | 'pull' | 'recessed';

export interface PanelDef {
  /** outer rectangle of the panel (arch rises ABOVE rect.y + rect.h) */
  rect: Rect;
  /** 'slab' = one raised plate, 'ring' = raised moulding frame with a slightly raised field */
  kind: 'slab' | 'ring';
  ringWidth: number;
  /** how far the panel stands proud of the leaf face (cm) */
  rise: number;
  /** arch height above the top edge (0 = straight) */
  arch: number;
}
export type GrooveDef =
  /** a routed outline: the skin loses the ring, an island of skin remains inside */
  | { kind: 'ring'; rect: Rect; stroke: number }
  /** a single slim routed slot */
  | { kind: 'line'; rect: Rect };
export interface GlassDef { rect: Rect; frosted: boolean; bead: number }
export interface HandleDef { style: HandleStyle; x: number; y: number; length: number }
export interface LockDef { kind: 'cylinder' | 'latch'; x: number; y: number }
export interface FrameDims {
  /** width of the lining seen from the front */
  lining: number;
  /** depth (through the wall) */
  depth: number;
  /** clearance between leaf and lining at the sides / top */
  gap: number;
  /** clearance below the leaf (above the threshold) */
  bottomGap: number;
  threshold: number;
  /** hidden/flush lining (concealed family) */
  hidden: boolean;
}

export interface DoorLayout {
  family: DoorFamily;
  width: number;
  height: number;
  thickness: number;
  /** side of the hinges seen from the front */
  hingeSide: DoorOpening;
  /** x of the hinge edge and of the latch edge */
  hingeX: number;
  latchX: number;
  hingeY: number[];
  handle: HandleDef | null;
  lock: LockDef | null;
  panels: PanelDef[];
  grooves: GrooveDef[];
  glass: GlassDef | null;
  /** brass inlay strips */
  inlays: Rect[];
  /** depth of the routed grooves */
  grooveDepth: number;
  sliding: { travel: number; rollers: number[]; railLength: number } | null;
  frame: FrameDims;
  architrave: { width: number; depth: number } | null;
}

const intersects = (a: Rect, b: Rect, pad = 0): boolean =>
  a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
const decorRect = (d: GrooveDef | PanelDef): Rect => d.rect;

/** the four strips of a rectangular outline (used for brass inlays) */
export const outlineStrips = (r: Rect, t: number): Rect[] => [
  { x: r.x, y: r.y, w: r.w, h: t },
  { x: r.x, y: r.y + r.h - t, w: r.w, h: t },
  { x: r.x, y: r.y + t, w: t, h: r.h - 2 * t },
  { x: r.x + r.w - t, y: r.y + t, w: t, h: r.h - 2 * t },
];

export const hingeYs = (height: number): number[] => {
  const ys = [height - 25, 25];
  if (height >= 210) ys.splice(1, 0, height / 2);
  return ys;
};

export const buildDoorLayout = (input: DoorSpec): DoorLayout => {
  const s = normalizeSpec(input);
  const w = s.widthCm, h = s.heightCm, d = s.thicknessCm;
  const fam = s.family;
  const hingeSide = s.opening;
  const hingeX = hingeSide === 'left' ? 0 : w;
  const latchX = hingeSide === 'left' ? w : 0;
  /** x at `inset` cm from the latch edge, towards the middle */
  const fromLatch = (inset: number): number => (hingeSide === 'left' ? w - inset : inset);

  let panels: PanelDef[] = [];
  let grooves: GrooveDef[] = [];
  let inlays: Rect[] = [];
  let glass: GlassDef | null = null;
  const pad = clampNum(w * 0.14, 10, 18);

  switch (fam) {
    case 'engraved': {
      const lowerH = h * 0.3, gap = 9;
      const upperY = pad + lowerH + gap;
      grooves = [
        { kind: 'ring', rect: { x: pad, y: pad, w: w - 2 * pad, h: lowerH }, stroke: 1.2 },
        { kind: 'ring', rect: { x: pad, y: upperY, w: w - 2 * pad, h: h - pad - upperY }, stroke: 1.2 },
      ];
      break;
    }
    case 'modern': {
      if (w >= 90) {
        const n = 5, step = 7, y0 = h * 0.62 - ((n - 1) * step) / 2;
        for (let i = 0; i < n; i++) grooves.push({ kind: 'line', rect: { x: 4, y: y0 + i * step, w: w - 8, h: 0.7 } });
      } else {
        for (const f of [0.3, 0.5, 0.7]) grooves.push({ kind: 'line', rect: { x: w * f - 0.35, y: h * 0.1, w: 0.7, h: h * 0.8 } });
      }
      break;
    }
    case 'decorative': {
      const lowerH = h * 0.27, gap = 8;
      const upperY = pad + lowerH + gap;
      const arch = Math.min(10, (w - 2 * pad) * 0.16);
      panels = [
        { rect: { x: pad, y: pad, w: w - 2 * pad, h: lowerH }, kind: 'ring', ringWidth: 3.2, rise: 0.9, arch: 0 },
        { rect: { x: pad, y: upperY, w: w - 2 * pad, h: h - pad - upperY - arch }, kind: 'ring', ringWidth: 3.2, rise: 0.9, arch },
      ];
      break;
    }
    case 'luxury': {
      const p = Math.max(9, pad - 3), lowerH = h * 0.33, gap = 7;
      const upperY = p + lowerH + gap;
      panels = [
        { rect: { x: p, y: p, w: w - 2 * p, h: lowerH }, kind: 'slab', ringWidth: 0, rise: 1.7, arch: 0 },
        { rect: { x: p, y: upperY, w: w - 2 * p, h: h - p - upperY }, kind: 'slab', ringWidth: 0, rise: 1.7, arch: 0 },
      ];
      inlays = panels.flatMap((pn) => outlineStrips({ x: pn.rect.x + 3, y: pn.rect.y + 3, w: pn.rect.w - 6, h: pn.rect.h - 6 }, 0.8));
      break;
    }
    default: break;
  }

  // glazing: always for the glass family, optional vision panel for the others
  if (fam === 'glass') {
    const gx = Math.max(12, pad), gy = h * 0.4;
    glass = { rect: { x: gx, y: gy, w: w - 2 * gx, h: h * 0.5 }, frosted: s.glassStyle !== 'clear', bead: 2 };
    const lowerH = gy - pad - 8;
    if (lowerH > 20) grooves = [{ kind: 'ring', rect: { x: pad, y: pad, w: w - 2 * pad, h: lowerH }, stroke: 1.2 }];
  } else if (s.glassPanel && fam !== 'concealed') {
    const gw = Math.min(26, w - 34);
    glass = { rect: { x: (w - gw) / 2, y: h * 0.58, w: gw, h: h * 0.28 }, frosted: s.glassStyle !== 'clear', bead: 1.6 };
  }
  if (glass && fam !== 'glass') {
    const keep = (r: Rect): boolean => !intersects(r, glass!.rect, 5);
    panels = panels.filter((p) => keep({ ...p.rect, h: p.rect.h + p.arch }));
    grooves = grooves.filter((g) => keep(decorRect(g)));
    inlays = inlays.filter(keep);
  }

  // hardware
  const sliding = fam === 'sliding';
  const concealed = fam === 'concealed';
  let handle: HandleDef | null = null;
  let lock: LockDef | null = null;
  if (s.handle && !concealed) {
    switch (fam) {
      case 'sliding': handle = { style: 'recessed', x: fromLatch(8), y: 100, length: 14 }; break;
      case 'modern': handle = { style: 'bar', x: fromLatch(9), y: 100, length: 34 }; break;
      case 'luxury': handle = { style: 'pull', x: fromLatch(9), y: 105, length: 80 }; break;
      default: handle = { style: 'lever', x: fromLatch(6), y: 100, length: 14 };
    }
  }
  if (concealed) {
    // push-latch only: a tiny round latch where a handle would be
    lock = s.lock ? { kind: 'latch', x: fromLatch(6), y: 100 } : null;
  } else if (s.lock) {
    const hx = handle ? handle.x : fromLatch(6);
    const hy = handle ? handle.y : 100;
    const dy = !handle ? 0 : handle.style === 'lever' ? 9 : handle.style === 'recessed' ? 11 : handle.length / 2 + 7;
    lock = { kind: 'cylinder', x: hx, y: hy - dy };
  }

  const hidden = concealed;
  return {
    family: fam, width: w, height: h, thickness: d, hingeSide, hingeX, latchX,
    hingeY: sliding ? [] : hingeYs(h),
    handle, lock, panels, grooves, glass, inlays, grooveDepth: 0.7,
    sliding: sliding ? { travel: w + 3, rollers: [w * 0.22, w * 0.78], railLength: w * 2 + 10 } : null,
    frame: { lining: hidden ? 1.8 : 4.5, depth: 14, gap: hidden ? 0.3 : 0.5, bottomGap: 1.2, threshold: 0.6, hidden },
    architrave: s.frame ? { width: 7, depth: 1.8 } : null,
  };
};

/** hinge side sign: -1 = hinges on the left (x < 0 in world space), +1 = right */
export const hingeSign = (o: DoorOpening): -1 | 1 => (o === 'left' ? -1 : 1);

/** rough opening (masonry) for the installation room — frame outer + 2.5 cm shim/foam gap per side */
export const roughOpening = (s: DoorSpec): { w: number; h: number } => {
  const l = buildDoorLayout(s);
  const f = l.frame;
  const w = l.width + 2 * f.gap + 2 * f.lining + 5;
  const h = f.threshold + f.bottomGap + l.height + f.gap + f.lining + 2.5;
  return { w, h };
};
