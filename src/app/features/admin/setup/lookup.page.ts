import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { ApiError } from '../../../data/http/api-client';
import { Toast } from '../../../core/toast.service';
import { Alert, Confirm, Empty, MATERIAL_UI, Modal, PageHead, Pill, TPipe, tableSource } from '../../../shared/ui';
import { MatPaginator } from '@angular/material/paginator';
import { DOOR_FAMILIES, DOOR_MATERIALS } from '../../../domain/catalog/product';
import { LookupError, LookupItem, lookupId, makeCode, ofKind, seedLookups, validateLookup } from '../../../domain/lookups/lookup';
import { ProductsFacade } from '../catalog/products.facade';
import { CustomersFacade } from '../customers/customers.facade';
import { StockFacade } from '../stock/stock.facade';
import { QualityFacade } from '../quality/quality.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { SiteProjectsFacade, LookupsFacade } from './setup.facade';
import { LOOKUP_PAGES, LookupField } from './setup.config';
import { MESSAGES } from './setup.i18n';
import { setupErrorText, usageLabel, usageOf } from './setup.errors';

const ACC_KINDS = ['handle', 'lock', 'hinges', 'frame', 'glass', 'other'] as const;
const SECTOR_ICONS = ['villa', 'hotel', 'clinic', 'office', 'door', 'factory', 'shield', 'truck'];

/** One generic CRUD page for every master-data list (route `setup/:slug`, config in setup.config.ts). */
@Component({
  selector: 'app-lookup-page',
  imports: [PageHead, TPipe, Pill, Empty, Modal, Alert, ...MATERIAL_UI],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lookup.page.html',
  styleUrl: './setup.scss',
})
export default class LookupPage {
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  protected readonly facade = inject(LookupsFacade);
  private readonly products = inject(ProductsFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly stock = inject(StockFacade);
  private readonly quality = inject(QualityFacade);
  private readonly orders = inject(OrdersFacade);
  private readonly projects = inject(SiteProjectsFacade);

  protected readonly slug = toSignal(inject(ActivatedRoute).data.pipe(map((d) => d['slug'] as string)), { initialValue: 'door-types' });
  protected readonly cfg = computed(() => LOOKUP_PAGES[this.slug()] ?? LOOKUP_PAGES['door-types']);
  protected readonly rows = computed(() => ofKind(this.facade.items(), this.cfg().kind));
  protected readonly q = signal('');
  protected readonly shown = computed(() => {
    const s = this.q().trim().toLowerCase();
    return s ? this.rows().filter((r) => [r.code, r.ar, r.en].some((x) => x.toLowerCase().includes(s))) : this.rows();
  });
  protected readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.shown, { paginator: this.pager });
  protected readonly has = (f: LookupField): boolean => this.cfg().fields.includes(f);

  /** http: lists, usage counters and writes go to the API (the lists the page does not own are not loaded) */
  protected readonly http = DATA_MODE === 'http';
  protected readonly shapes = DOOR_FAMILIES;
  protected readonly materials = DOOR_MATERIALS;
  protected readonly accKinds = ACC_KINDS;
  protected readonly icons = SECTOR_ICONS;
  protected readonly defectCats = computed(() => ofKind(this.facade.items(), 'defectCategory'));
  protected readonly doorTypes = computed(() => ofKind(this.facade.items(), 'doorType'));

  /** the form draft; null = closed */
  protected readonly draft = signal<LookupItem | null>(null);
  protected readonly isNew = signal(false);
  protected readonly errors = signal<LookupError[]>([]);
  protected readonly blocked = signal<string | null>(null);

  constructor() {
    inject(I18n).add(MESSAGES);
    if (this.http) void this.facade.loadAdmin().catch((e) => this.toast.show(setupErrorText(e, this.i18n)));
    else { this.facade.load(); this.products.load(); this.customers.load(); this.stock.load(); this.quality.load(); this.orders.load(); this.projects.load(); }
    effect(() => { this.slug(); this.q.set(''); this.draft.set(null); this.blocked.set(null); });
    effect(() => { const kind = this.cfg().kind; if (this.http) void this.facade.loadUsage(kind).catch(() => this.facade.usage.set({})); });
  }

  protected val(e: Event): string { return (e.target as HTMLInputElement).value; }
  protected checked(e: Event): boolean { return (e.target as HTMLInputElement).checked; }
  protected patch(p: Partial<LookupItem>): void { this.draft.update((d) => (d ? { ...d, ...p } : d)); }

  protected open(item?: LookupItem): void {
    this.errors.set([]); this.blocked.set(null);
    if (item) { this.isNew.set(false); this.draft.set(structuredClone(item)); return; }
    const kind = this.cfg().kind;
    const next = Math.max(0, ...this.rows().map((r) => r.order)) + 1;
    this.isNew.set(true);
    this.draft.set({
      id: '', kind, code: '', ar: '', en: '', active: true, order: next,
      ...(kind === 'doorType' ? { material: 'PVC' as const } : {}),
      ...(kind === 'doorFamily' ? { shape: 'plain' as const } : {}),
      ...(kind === 'doorColor' ? { hex: '#cccccc' } : {}),
      ...(kind === 'accessory' ? { price: 0, accKind: 'other' as const, glassOnly: false, defaultOn: false } : {}),
      ...(kind === 'checkItem' ? { category: this.defectCats()[0]?.code ?? '', types: [] } : {}),
      ...(kind === 'sector' ? { icon: 'door', descAr: '', descEn: '' } : {}),
    });
  }

  protected toggleType(code: string): void {
    this.draft.update((d) => {
      if (!d) return d;
      const t = d.types ?? [];
      return { ...d, types: t.includes(code) ? t.filter((x) => x !== code) : [...t, code] };
    });
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    const item: LookupItem = { ...d, code: d.code.trim(), ar: d.ar.trim(), en: d.en.trim() };
    // a new item's code defaults to a slug of its English name
    if (this.isNew() && !item.code && !this.http) item.code = makeCode(item.en || item.ar, this.rows().map((r) => r.code));
    // mock: `kind:code`; http: the server's uuid (new items have none yet and the server derives a missing code)
    item.id = this.http ? d.id : lookupId(item.kind, item.code);
    if (item.kind === 'accessory') item.price = Number(item.price);
    // http: a new item may leave the code empty, the server derives it from the names (R8)
    const err = validateLookup(item, this.facade.items()).filter((x) => !(this.http && this.isNew() && !item.code && x === 'code'));
    this.errors.set(err);
    if (err.length) return;
    try {
      await this.facade.saveItem(item, this.isNew());
    } catch (e) { this.toast.show(setupErrorText(e, this.i18n), 5000); return; }
    if (this.http) void this.facade.loadUsage(item.kind).catch(() => undefined);
    this.toast.show(this.i18n.t(this.isNew() ? 'setup.created' : 'setup.updated'));
    this.draft.set(null);
  }

  /** how many business records use this item (for the "used in" column and delete protection) */
  protected usage(r: LookupItem): { key: string; n: number }[] {
    const c = r.code;
    if (this.http) return (this.facade.usage()[c] ?? []).filter((u) => u.n > 0).map((u) => ({ key: u.source, n: u.n }));
    const count = (key: string, n: number) => (n ? [{ key, n }] : []);
    switch (r.kind) {
      case 'doorType': return count('products', this.products.items().filter((p) => p.type === c).length);
      case 'doorFamily': return count('products', this.products.items().filter((p) => p.family === c).length);
      case 'doorColor': return [
        ...count('products', this.products.items().filter((p) => p.colors.includes(c)).length),
        ...count('orders', this.orders.items().filter((o) => o.items.some((i) => i.color === c)).length),
      ];
      case 'customerType': return count('customers', this.customers.items().filter((x) => x.type === c).length);
      case 'stockCategory': return count('stock', this.stock.items().filter((x) => x.category === c).length);
      case 'defectCategory': return count('checks', ofKind(this.facade.items(), 'checkItem').filter((x) => x.category === c).length);
      case 'checkItem': return count('inspections', this.quality.items().filter((i) => i.results.some((x) => x.itemId === c)).length);
      case 'sector': return count('projects', this.projects.items().filter((p) => p.sector === c).length);
      default: return [];
    }
  }
  protected usageText(r: LookupItem): string {
    return this.usage(r).map((u) => usageLabel(this.i18n, u.key, u.n)).join(' · ');
  }

  protected async remove(r: LookupItem): Promise<void> {
    this.blocked.set(null);
    const n = this.usage(r).reduce((s, u) => s + u.n, 0);
    if (n) { this.blocked.set(this.i18n.t('setup.inUse', { name: this.label(r), n })); return; }
    if (!(await this.confirm.ask(this.i18n.t('setup.deleteConfirm', { name: this.label(r) })))) return;
    try {
      await this.facade.removeItem(r);
    } catch (e) {
      // 409 Lookup.InUse (a record started using it since the counters were read): same message as the local check
      const used = usageOf(e).reduce((s, u) => s + u.n, 0);
      if (used) this.blocked.set(this.i18n.t('setup.inUse', { name: this.label(r), n: used }));
      else this.toast.show(setupErrorText(e, this.i18n), 5000);
      if (ApiError.from(e).status === 409 && this.http) void this.facade.loadUsage(r.kind).catch(() => undefined);
      return;
    }
    this.toast.show(this.i18n.t('setup.deleted'));
  }

  protected async toggleActive(r: LookupItem): Promise<void> {
    try { await this.facade.saveItem({ ...r, active: !r.active }, false); } catch (e) { this.toast.show(setupErrorText(e, this.i18n), 5000); }
  }

  protected async move(r: LookupItem, dir: -1 | 1): Promise<void> {
    const list = this.rows();
    const i = list.findIndex((x) => x.id === r.id);
    const o = list[i + dir];
    if (!o) return;
    // renumber so equal orders can never tie
    const reordered = [...list]; reordered[i] = o; reordered[i + dir] = r;
    try { await this.facade.reorderKind(r.kind, reordered); } catch (e) { this.toast.show(setupErrorText(e, this.i18n), 5000); }
  }

  protected async resetDefaults(): Promise<void> {
    if (!(await this.confirm.ask(this.i18n.t('setup.resetConfirm')))) return;
    const kind = this.cfg().kind;
    const defaults = seedLookups().filter((s) => s.kind === kind);
    // custom items stay (they may be in use); the built-in ones are restored
    for (const d of defaults) await this.facade.save(d);
    this.toast.show(this.i18n.t('setup.updated'));
  }

  /** the warranty months typed in the family form: empty means the default of the settings, otherwise a whole number 0 to 120 */
  protected warrantyOf(e: Event): number | undefined {
    const v = (e.target as HTMLInputElement).value.trim();
    return v === '' || Number.isNaN(+v) ? undefined : Math.min(120, Math.max(0, Math.round(+v)));
  }

  protected label(r: LookupItem): string { return this.i18n.pick(r.ar, r.en); }
  protected readonly isColor = computed(() => this.cfg().kind === 'doorColor');
  protected readonly isAccessory = computed(() => this.cfg().kind === 'accessory');
  protected readonly cols = computed(() => [
    'order', 'ar', 'en', 'code',
    ...(this.isColor() ? ['hex'] : []), ...(this.has('material') ? ['material'] : []), ...(this.has('shape') ? ['shape'] : []), ...(this.has('warranty') ? ['warranty'] : []),
    ...(this.isAccessory() ? ['price'] : []), ...(this.has('category') ? ['category', 'types'] : []),
    'usage', 'status', 'act',
  ]);
}
