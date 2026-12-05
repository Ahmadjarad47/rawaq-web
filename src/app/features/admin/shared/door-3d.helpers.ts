/** Pure helpers for the admin 3D screens (no Angular). */
import { DOOR_COLORS, DoorColorId, FamilyId as DoorFamily, DoorType, Product, shapeOf, materialOf } from '../../../domain/catalog/product';
import { Order, OrderItem, isActive } from '../../../domain/orders/order';
import { DOOR_LIMITS, DoorSpec, ProductLike, specFromOrderItem, specFromProduct } from '../../../shared/three/door-spec';

/** what an admin screen asks the 3D modal to show */
export interface Door3dRequest {
  spec: DoorSpec;
  heading: string;
  subtitle?: string;
  /** colour ids offered as swatches (omit for none) */
  colors?: readonly string[];
  /** open straight in the installation simulation */
  install?: boolean;
}

export interface ColorChoice { id: string; hex: string }

/** swatches for the given colour ids (unknown ids are dropped, duplicates removed, order kept) */
export const colorChoices = (ids: readonly string[]): ColorChoice[] => {
  const seen = new Set<string>();
  const out: ColorChoice[] = [];
  for (const id of ids) {
    const c = DOOR_COLORS.find((x) => x.id === id);
    if (c && !seen.has(id)) { seen.add(id); out.push({ id: c.id, hex: c.hex }); }
  }
  return out;
};

/** the spec for an order line: its own colour/size, falling back to the product's */
export const orderItemSpec = (item: OrderItem, product: ProductLike): DoorSpec => specFromOrderItem(item, product);

/** the product's default look (first colour, default size) */
export const productSpec = (product: ProductLike): DoorSpec => specFromProduct(product);

export interface MainItem { item: OrderItem; index: number; product: Product }

/** area of the line's door in cm² (own size, else the product default) */
const itemArea = (i: OrderItem, p: Product): number => (i.width ?? p.width) * (i.height ?? p.height);

/**
 * The order's "main" item: the biggest door (by area), the first one on ties; items whose product is unknown are skipped.
 * Returns null when no item can be rendered.
 */
export const mainItem = (order: Order, productOf: (id: string) => Product | undefined): MainItem | null => {
  let best: MainItem | null = null;
  let bestArea = -1;
  order.items.forEach((item, index) => {
    const product = productOf(item.productId);
    if (!product) return;
    const a = itemArea(item, product);
    if (a > bestArea) { best = { item, index, product }; bestArea = a; }
  });
  return best;
};

/**
 * Active orders (not yet delivered) ordered by "next delivery": upcoming due dates first (nearest first),
 * then overdue ones (most recently due first). Ties break on the order id.
 */
export const nextDeliveryOrders = (orders: readonly Order[], now: string): Order[] => {
  const live = orders.filter((o) => isActive(o) && o.stage < 4);
  const byId = (a: Order, b: Order): number => a.id.localeCompare(b.id);
  const upcoming = live.filter((o) => o.dueDate >= now).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || byId(a, b));
  const overdue = live.filter((o) => o.dueDate < now).sort((a, b) => b.dueDate.localeCompare(a.dueDate) || byId(a, b));
  return [...upcoming, ...overdue];
};

/** the first order of `nextDeliveryOrders` that has a renderable door */
export const nextDelivery = (
  orders: readonly Order[], now: string, productOf: (id: string) => Product | undefined,
): { order: Order; main: MainItem } | null => {
  for (const order of nextDeliveryOrders(orders, now)) {
    const main = mainItem(order, productOf);
    if (main) return { order, main };
  }
  return null;
};

export interface ProductDraft {
  type: DoorType;
  family: DoorFamily;
  width: number;
  height: number;
  colors: readonly DoorColorId[];
  /** the swatch the user is looking at (must be one of `colors`, else the first is used) */
  colorId?: string;
}

/** spec for the live product-form preview: dimensions clamped to the 3D limits, colour among the selected ones */
export const draftSpec = (d: ProductDraft): DoorSpec => {
  const colorId = d.colorId && d.colors.includes(d.colorId as DoorColorId) ? d.colorId : d.colors[0];
  return specFromProduct({ type: d.type, family: d.family, width: d.width, height: d.height, colors: colorId ? [colorId] : ['white'] });
};

/** true when the draft size is outside what the 3D engine supports (the preview shows the clamped size) */
export const draftClamped = (d: Pick<ProductDraft, 'width' | 'height'>): boolean =>
  !(d.width >= DOOR_LIMITS.minW && d.width <= DOOR_LIMITS.maxW && d.height >= DOOR_LIMITS.minH && d.height <= DOOR_LIMITS.maxH);
