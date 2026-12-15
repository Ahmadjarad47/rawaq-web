import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DOOR_COLORS, DOOR_TYPES, DoorType, FAMILY_IDS, FamilyId, Product } from '../../../domain/catalog/product';
import { Confirm, Empty, KwdPipe, MATERIAL_UI, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { ProductsFacade } from './products.facade';
import { DoorThumb } from './door-thumb';
import { ProductForm } from './product-form';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, productSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { MESSAGES } from './catalog.i18n';
import { ApiError } from '../../../data/http/api-client';
import { ProductMediaApi } from '../../../data/http/product-media.api';
import { setupErrorText, usageOf } from '../setup/setup.errors';
import { permChecker } from '../../../core/auth/can';
import { PRODUCTS } from '../../../data/ports/tokens';
import { entityById, onQueryParam } from '../shared/deep-link';

@Component({
  selector: 'app-catalog-page',
  imports: [...MATERIAL_UI, PageHead, Empty, Pill, TPipe, KwdPipe, DoorThumb, ProductForm, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog.page.html',
  styleUrl: './catalog.page.scss',
})
export default class Page {
  protected readonly can = permChecker();
  private readonly facade = inject(ProductsFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly families = FAMILY_IDS;
  protected readonly types = DOOR_TYPES;
  protected readonly colorsMeta = DOOR_COLORS;

  protected readonly q = signal('');
  protected readonly type = signal<'' | DoorType>('');
  protected readonly family = signal<'' | FamilyId>('');
  protected readonly view = signal<'grid' | 'table'>('grid');
  protected readonly editing = signal<Product | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly view3d = signal<Door3dRequest | null>(null);
  protected readonly all = this.facade.items;

  /** doors sold per product (non-cancelled orders) */
  protected readonly sold = computed(() => {
    const m = new Map<string, number>();
    for (const o of this.orders.live()) for (const i of o.items) m.set(i.productId, (m.get(i.productId) ?? 0) + i.qty);
    return m;
  });
  protected readonly list = computed(() => {
    const q = this.q().trim().toLowerCase();
    return this.all().filter((p) =>
      (!this.type() || p.type === this.type()) && (!this.family() || p.family === this.family()) &&
      (!q || p.name.toLowerCase().includes(q) || p.nameEn.toLowerCase().includes(q)));
  });

  protected readonly cols = ['thumb', 'model', 'type', 'family', 'size', 'colors', 'price', 'sold', 'status', 'actions'];
  private readonly sort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  private readonly form = viewChild(ProductForm);
  /** part 28: the cover thumbnails (480 px) as `blob:` URLs by media id, read through the admin route (an inactive product's public URLs answer 404) */
  private readonly media = inject(ProductMediaApi);
  protected readonly covers = signal<Record<string, string>>({});
  protected readonly ds = tableSource(this.list, {
    sort: this.sort, paginator: this.pager,
    accessors: {
      model: (p) => this.name(p), type: (p) => this.i18n.t('type.' + p.type), family: (p) => this.i18n.t('family.' + p.family),
      size: (p) => p.width * 1000 + p.height, price: (p) => p.price, sold: (p) => this.soldOf(p), status: (p) => (p.active ? 1 : 0),
    },
  });

  constructor() {
    inject(I18n).add(MESSAGES);
    registerDoor3dI18n();
    void this.facade.load();
    void this.orders.load();
    effect(() => { const list = this.all(); untracked(() => this.fetchCovers(list)); });
    // part 14: `?open={id}` (the command palette) shows that product: its form for an editor, else the list filtered to its name
    const repo = inject(PRODUCTS);
    onQueryParam('open', async (id) => {
      await this.facade.load();
      const p = await entityById(this.facade, repo, id);
      if (!p) return;
      this.view.set('table'); this.q.set(this.name(p));
      if (this.can('catalog.edit')) this.openEdit(p);
    });
  }

  private fetchCovers(list: Product[]): void {
    for (const p of list) {
      const c = p.media?.cover;
      if (!c || this.covers()[c.id]) continue;
      this.media.objectUrl(p.id, c.id, '480.webp').then((u) => this.covers.update((m) => ({ ...m, [c.id]: u })), () => undefined);
    }
  }
  /** the cover photo of a product, or null (then the drawn `door-thumb` shows) */
  protected cover(p: Product): { src: string; alt: string } | null {
    const c = p.media?.cover;
    const src = c && this.covers()[c.id];
    return c && src ? { src, alt: this.i18n.pick(c.alt.ar, c.alt.en) } : null;
  }
  protected hex(id: string): string { return this.colorsMeta.find((c) => c.id === id)?.hex ?? ''; }
  protected name(p: Product): string { return this.i18n.pick(p.name, p.nameEn); }
  protected soldOf(p: Product): number { return this.sold().get(p.id) ?? 0; }
  protected show3d(p: Product): void {
    this.view3d.set({ spec: productSpec(p), heading: this.name(p), subtitle: `${this.i18n.t('family.' + p.family)} · ${this.i18n.t('type.' + p.type)}`, colors: p.colors });
  }
  protected openNew(): void { this.editing.set(null); this.formOpen.set(true); }
  protected openEdit(p: Product): void { this.editing.set(p); this.formOpen.set(true); }
  protected async onSaved(p: Product): Promise<void> {
    const isNew = !this.editing();
    let saved: Product;
    try { saved = await this.facade.save(p); } catch (e) {
      if (e instanceof ApiError && e.status === 412) await this.facade.refresh().catch(() => undefined);
      this.toast.show(setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('common.saved'));
    // part 28: the photos and model picked for a new product go up now; a failed file keeps the dialog open, as an edit of the saved product, for a retry
    if (isNew && !(await (this.form()?.uploadQueued(saved.id) ?? true))) { this.editing.set(saved); return; }
    this.formOpen.set(false);
  }
  protected async remove(p: Product): Promise<void> {
    const used = this.orders.items().filter((o) => o.items.some((i) => i.productId === p.id)).length;
    if (used) { this.toast.show(this.i18n.t('catalog.inUse', { name: this.name(p), n: used }), 5000); return; }
    if (!(await this.confirm.ask(this.i18n.t('catalog.confirmDelete', { name: this.name(p) })))) return;
    try { await this.facade.remove(p.id); } catch (e) {
      // 409 Product.InUse: orders (a later part) still point at it; deactivating is the way out
      const n = usageOf(e).reduce((s, u) => s + u.n, 0);
      this.toast.show(n ? this.i18n.t('catalog.inUse', { name: this.name(p), n }) : setupErrorText(e, this.i18n), 5000);
      return;
    }
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
