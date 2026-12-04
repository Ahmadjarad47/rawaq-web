import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { STOCK_CATEGORIES, StockCategory, StockItem } from '../../../domain/stock/stock';
import { newId } from '../../../domain/shared/dates';
import { Modal, TPipe } from '../../../shared/ui';

@Component({
  selector: 'app-stock-item-form',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `.chk { display: flex; align-items: center; gap: .6rem; font-weight: 500; }`,
  template: `
    <app-modal [heading]="(item() ? 'stock.edit' : 'stock.new') | t" (closed)="cancel.emit()">
      <form class="grid2" id="stock-item-form" (submit)="$event.preventDefault(); submit()">
        <label class="field span2">{{ 'common.name' | t }}
          <input [value]="name()" (input)="name.set($any($event.target).value)" required /></label>
        <label class="field">{{ 'stock.category' | t }}
          <select [value]="category()" (change)="category.set($any($event.target).value)">
            @for (c of cats; track c) { <option [value]="c" [selected]="c === category()">{{ 'stock.cat.' + c | t }}</option> }
          </select></label>
        <label class="field">{{ 'stock.unit' | t }}
          <input [value]="unit()" (input)="unit.set($any($event.target).value)" required /></label>
        @if (!item()) {
          <label class="field">{{ 'common.qty' | t }}
            <input type="number" min="0" [value]="qty()" (input)="qty.set(+$any($event.target).value)" /></label>
        }
        <label class="field">{{ 'stock.min' | t }}
          <input type="number" min="0" [value]="min()" (input)="min.set(+$any($event.target).value)" /></label>
        <label class="field">{{ 'stock.cost' | t }}
          <input type="number" min="0" step="0.001" [value]="cost()" (input)="cost.set(+$any($event.target).value)" /></label>
        <label class="field">{{ 'stock.supplier' | t }}
          <input [value]="supplier()" (input)="supplier.set($any($event.target).value)" /></label>
        <label class="chk span2"><input type="checkbox" [checked]="active()" (change)="active.set($any($event.target).checked)" /> {{ 'common.active' | t }}</label>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="stock-item-form">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class StockItemForm implements OnInit {
  private readonly i18n = inject(I18n);
  readonly item = input<StockItem | null>(null);
  readonly saved = output<StockItem>();
  readonly cancel = output<void>();
  protected readonly cats = STOCK_CATEGORIES;
  protected readonly name = signal('');
  protected readonly category = signal<StockCategory>('profile');
  protected readonly unit = signal('');
  protected readonly qty = signal(0);
  protected readonly min = signal(0);
  protected readonly cost = signal(0);
  protected readonly supplier = signal('');
  protected readonly active = signal(true);
  private readonly submitted = signal(false);
  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    if (!this.name().trim() || !this.unit().trim()) return this.i18n.t('stock.err.name');
    if ([this.qty(), this.min(), this.cost()].some((n) => !(n >= 0))) return this.i18n.t('stock.err.num');
    return '';
  });

  ngOnInit(): void {
    const k = this.item();
    if (!k) return;
    this.name.set(k.name); this.category.set(k.category); this.unit.set(k.unit); this.qty.set(k.qty);
    this.min.set(k.min); this.cost.set(k.cost); this.supplier.set(k.supplier ?? ''); this.active.set(k.active);
  }
  protected submit(): void {
    this.submitted.set(true);
    if (this.error()) return;
    this.saved.emit({
      id: this.item()?.id ?? newId('k'), name: this.name().trim(), category: this.category(), unit: this.unit().trim(),
      qty: this.qty(), min: this.min(), cost: this.cost(), active: this.active(), supplier: this.supplier().trim() || undefined,
    });
  }
}
