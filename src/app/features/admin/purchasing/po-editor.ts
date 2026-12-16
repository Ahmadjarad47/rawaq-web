import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { TextFieldModule } from '@angular/cdk/text-field';
import { Alert, KwdPipe, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';
import { isoDate } from '../../../domain/shared/dates';
import { PoLine, PurchaseOrder, poNo, poTotal, suppliersOf } from '../../../domain/purchasing/purchase-order';
import { StockFacade } from '../stock/stock.facade';
import { permChecker } from '../../../core/auth/can';

@Component({
  selector: 'app-po-editor',
  imports: [...MATERIAL_UI, TextFieldModule, Alert, KwdPipe, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './po-editor.html',
  styleUrl: './po-editor.scss',
})
export class PoEditor {
  protected readonly stock = inject(StockFacade);
  protected readonly can = permChecker();
  protected readonly i18n = inject(I18n);
  readonly po = input.required<PurchaseOrder>();
  readonly saved = output<PurchaseOrder>();
  readonly closed = output<void>();

  protected readonly draft = linkedSignal(() => structuredClone(this.po()));
  protected readonly error = signal('');
  protected readonly isNew = computed(() => this.po().lines.length === 0 && !this.po().supplier);
  protected readonly locked = computed(() => this.po().status !== 'draft');
  protected readonly total = computed(() => poTotal(this.draft()));
  protected readonly suppliers = computed(() => suppliersOf(this.stock.items()));
  protected readonly supplierOptions = computed(() => {
    const q = this.draft().supplier.trim().toLowerCase();
    return this.suppliers().filter((s) => !q || s.toLowerCase().includes(q));
  });
  protected readonly cols = computed(() => (this.locked() ? ['item', 'qty', 'unitCost', 'total'] : ['item', 'qty', 'unitCost', 'total', 'del']));
  /** rows are tracked by position so inputs keep focus while the draft is rebuilt */
  protected readonly byIndex = (i: number): number => i;
  protected toDate(iso: string | undefined): Date | null { return iso ? new Date(iso + 'T00:00:00') : null; }
  protected fromDate(d: Date | null): string { return d ? isoDate(0, d) : ''; }
  protected readonly heading = computed(() => (this.isNew() ? this.i18n.t('purchasing.editor.new') : this.i18n.t('purchasing.editor.title', { id: poNo(this.po()) })));

  protected patch(p: Partial<PurchaseOrder>): void { this.error.set(''); this.draft.update((d) => ({ ...d, ...p })); }
  protected setLine(i: number, p: Partial<PoLine>): void {
    this.error.set('');
    this.draft.update((d) => ({ ...d, lines: d.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) }));
  }
  protected setItem(i: number, itemId: string): void { this.setLine(i, { itemId, unitCost: this.stock.byId(itemId)?.cost ?? 0 }); }
  protected addLine(): void {
    const d = this.draft();
    const used = new Set(d.lines.map((l) => l.itemId));
    const free = this.stock.items().filter((k) => !used.has(k.id));
    const next = free.find((k) => d.supplier && k.supplier === d.supplier) ?? free[0];
    if (!next) return;
    this.draft.update((x) => ({ ...x, lines: [...x.lines, { itemId: next.id, qty: 1, unitCost: next.cost }] }));
  }
  protected removeLine(i: number): void { this.draft.update((d) => ({ ...d, lines: d.lines.filter((_, j) => j !== i) })); }
  protected str(e: Event): string { return (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value; }
  protected num(e: Event): number { return +(e.target as HTMLInputElement).value || 0; }
  protected itemName(id: string): string { return this.stock.byId(id)?.name ?? id; }
  protected unit(id: string): string { return this.stock.byId(id)?.unit ?? ''; }

  protected save(): void {
    const d = this.draft();
    const err = !d.supplier.trim() ? 'supplier' : !d.lines.length ? 'lines' : d.lines.some((l) => !(l.qty > 0)) ? 'qty'
      : d.lines.some((l) => l.unitCost < 0) ? 'cost' : d.expectedDate < d.date ? 'dates'
      : new Set(d.lines.map((l) => l.itemId)).size !== d.lines.length ? 'dup' : '';
    if (err) { this.error.set(this.i18n.t('purchasing.err.' + err)); return; }
    this.saved.emit({ ...d, supplier: d.supplier.trim() });
  }
}
