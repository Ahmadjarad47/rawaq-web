import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { Alert, Confirm, Empty, KwdPipe, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { Bom, BomLine, PROCESS_STAGES, ProcessStage, bomMaterialCost, lineCost, lineQty, processTotal } from '../../../domain/bom/bom';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';
import { CostFacade } from '../accounting/cost.facade';
import { BomFacade } from './bom.facade';
import { ApiError } from '../../../data/http/api-client';
import { setupErrorText } from '../setup/setup.errors';
import { Door3dModal } from '../shared/door-3d-modal';
import { Door3dRequest, productSpec } from '../shared/door-3d.helpers';
import { registerDoor3dI18n } from '../shared/door-3d.i18n';
import { permChecker } from '../../../core/auth/can';

@Component({
  selector: 'app-bom-editor',
  imports: [...MATERIAL_UI, Alert, Empty, KwdPipe, Pill, TPipe, Door3dModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bom-editor.html',
  styleUrl: './bom-editor.scss',
})
export class BomEditor {
  protected readonly can = permChecker();
  protected readonly products = inject(ProductsFacade);
  protected readonly stock = inject(StockFacade);
  private readonly costs = inject(CostFacade);
  private readonly boms = inject(BomFacade);
  private readonly toast = inject(Toast);
  private readonly confirm = inject(Confirm);
  protected readonly i18n = inject(I18n);
  protected readonly stages = PROCESS_STAGES;
  protected readonly cols = ['item', 'color', 'scales', 'qty', 'waste', 'effective', 'unitCost', 'cost', 'del'];
  /** rows are tracked by position so inputs keep focus while the draft is rebuilt */
  protected readonly byIndex = (i: number): number => i;

  private readonly selected = signal('');
  private readonly draft = signal<Bom | null>(null);
  protected readonly error = signal('');
  protected readonly view3d = signal<Door3dRequest | null>(null);
  protected readonly product = computed(() => this.products.byId(this.pid()));
  protected readonly pid = computed(() => this.selected() || this.products.items()[0]?.id || '');
  protected readonly bom = computed(() => this.draft() ?? this.boms.orEmpty(this.pid()));
  protected readonly dirty = computed(() => this.draft() !== null);
  protected readonly material = computed(() => bomMaterialCost(this.bom(), this.stock.items(), this.product()?.colors.length || 1));
  protected readonly profileCost = computed(() => this.costs.items().find((c) => c.productId === this.pid())?.materialCost);
  protected readonly diff = computed(() => this.material() - (this.profileCost() ?? 0));
  protected readonly close = computed(() => { const p = this.profileCost(); return p !== undefined && Math.abs(this.diff()) <= Math.max(0.25 * p, 0.5); });
  protected readonly minutes = computed(() => processTotal(this.bom()));

  constructor() { registerDoor3dI18n(); }
  /** the product being built, in its default colour and size */
  protected show3d(): void {
    const p = this.product();
    if (!p) return;
    this.view3d.set({ spec: productSpec(p), heading: this.pname(p), subtitle: this.i18n.t('family.' + p.family) + ' · ' + this.i18n.t('type.' + p.type), colors: p.colors });
  }
  protected itemName(id: string): string { return this.stock.byId(id)?.name ?? id; }
  protected unit(id: string): string { return this.stock.byId(id)?.unit ?? ''; }
  protected effective(l: BomLine): number { return lineQty(l); }
  protected cost(l: BomLine): number { return lineCost(l, this.stock.items()); }
  protected unitCost(id: string): number { return this.stock.byId(id)?.cost ?? 0; }
  protected pname(p: { name: string; nameEn: string }): string { return this.i18n.pick(p.name, p.nameEn); }
  /** colours the selected product comes in (the colour select of a line) */
  protected readonly colors = computed(() => this.product()?.colors ?? []);
  protected colorName(c: string): string { return this.i18n.t('color.' + c); }
  protected num(e: Event): number { return Math.max(0, +(e.target as HTMLInputElement).value || 0); }

  protected async pick(id: string): Promise<void> {
    if (id === this.pid()) return;
    if (this.dirty() && !(await this.confirm.ask(this.i18n.t('bom.switchConfirm')))) return;
    this.draft.set(null); this.error.set(''); this.selected.set(id);
  }
  private mutate(fn: (b: Bom) => Bom): void { this.error.set(''); this.draft.set(fn(structuredClone(this.bom()))); }
  protected setLine(i: number, patch: Partial<BomLine>): void {
    this.mutate((b) => ({ ...b, lines: b.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  }
  protected addLine(): void {
    const used = new Set(this.bom().lines.map((l) => l.itemId));
    const fresh = this.stock.items().find((k) => k.active && !used.has(k.id));
    // every item is already used: add another colour of an item that is not on every colour yet
    const reuse = this.stock.items().find((k) => k.active);
    const next = fresh ?? reuse;
    if (!next) { this.error.set(this.i18n.t('bom.err.noStock')); return; }
    const taken = new Set(this.bom().lines.filter((l) => l.itemId === next.id).map((l) => l.color ?? ''));
    const color = fresh ? null : (this.colors().find((c) => !taken.has(c)) ?? null);
    this.mutate((b) => ({ ...b, lines: [...b.lines, { itemId: next.id, qtyPerDoor: 1, wastePct: 5, color, scalesWithArea: false }] }));
  }
  protected removeLine(i: number): void { this.mutate((b) => ({ ...b, lines: b.lines.filter((_, j) => j !== i) })); }
  protected setMinutes(st: ProcessStage, v: number): void { this.mutate((b) => ({ ...b, processMinutes: { ...b.processMinutes, [st]: v } })); }
  protected discard(): void { this.draft.set(null); this.error.set(''); }

  protected async save(): Promise<void> {
    const b = this.bom();
    const keys = b.lines.map((l) => l.itemId + '|' + (l.color ?? ''));
    if (b.lines.some((l) => !l.itemId)) return this.error.set(this.i18n.t('bom.err.item'));
    if (b.lines.some((l) => !(l.qtyPerDoor > 0))) return this.error.set(this.i18n.t('bom.err.qty'));
    if (new Set(keys).size !== keys.length) return this.error.set(this.i18n.t('bom.err.dup'));
    try { await this.boms.save(b); } catch (e) {
      // 412: someone saved first, reload the BOMs; 400/422: the server's reason (e.g. an unknown stock item)
      if (e instanceof ApiError && e.status === 412) await this.boms.refresh().catch(() => undefined);
      return this.error.set(setupErrorText(e, this.i18n));
    }
    this.draft.set(null);
    this.toast.show(this.i18n.t('bom.saved'));
  }
}
