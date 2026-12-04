import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DOOR_COLORS, DOOR_FAMILIES, DoorFamily, DoorType, Product } from '../../../domain/catalog/product';
import { Confirm, Empty, Icon, KwdPipe, PageHead, Pill, TPipe } from '../../../shared/ui';
import { OrdersFacade } from '../orders/orders.facade';
import { ProductsFacade } from './products.facade';
import { DoorThumb } from './door-thumb';
import { ProductForm } from './product-form';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, productSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { MESSAGES } from './catalog.i18n';

@Component({
  selector: 'app-catalog-page',
  imports: [PageHead, Empty, Icon, Pill, TPipe, KwdPipe, DoorThumb, ProductForm, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog.page.html',
  styleUrl: './catalog.page.scss',
})
export default class Page {
  private readonly facade = inject(ProductsFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly confirm = inject(Confirm);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly families = DOOR_FAMILIES;
  protected readonly colorsMeta = DOOR_COLORS;

  protected readonly q = signal('');
  protected readonly type = signal<'' | DoorType>('');
  protected readonly family = signal<'' | DoorFamily>('');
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

  constructor() {
    inject(I18n).add(MESSAGES);
    registerDoor3dI18n();
    void this.facade.load();
    void this.orders.load();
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
    await this.facade.save(p);
    this.formOpen.set(false);
    this.toast.show(this.i18n.t('common.saved'));
  }
  protected async remove(p: Product): Promise<void> {
    const used = this.orders.items().filter((o) => o.items.some((i) => i.productId === p.id)).length;
    if (used) { this.toast.show(this.i18n.t('catalog.inUse', { name: this.name(p), n: used }), 5000); return; }
    if (!(await this.confirm.ask(this.i18n.t('catalog.confirmDelete', { name: this.name(p) })))) return;
    await this.facade.remove(p.id);
    this.toast.show(this.i18n.t('common.deleted'));
  }
}
