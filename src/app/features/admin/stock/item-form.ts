import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { STOCK_CATEGORIES, StockCategory, StockItem } from '../../../domain/stock/stock';
import { newId } from '../../../domain/shared/dates';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';

@Component({
  selector: 'app-stock-item-form',
  imports: [...MATERIAL_UI, Alert, Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `mat-form-field { inline-size: 100%; }`,
  template: `
    <app-modal [heading]="(item() ? 'stock.edit' : 'stock.new') | t" (closed)="cancel.emit()">
      <form class="grid2" id="stock-item-form" (submit)="$event.preventDefault(); submit()">
        <mat-form-field class="span2">
          <mat-label>{{ 'common.name' | t }}</mat-label>
          <input matInput [value]="name()" (input)="name.set($any($event.target).value)" required />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.category' | t }}</mat-label>
          <mat-select [value]="category()" (selectionChange)="category.set($event.value)">
            @for (c of cats; track c) { <mat-option [value]="c">{{ 'stock.cat.' + c | t }}</mat-option> }
          </mat-select>
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.unit' | t }}</mat-label>
          <input matInput [value]="unit()" (input)="unit.set($any($event.target).value)" required />
        </mat-form-field>
        @if (!item()) {
          <mat-form-field>
            <mat-label>{{ 'common.qty' | t }}</mat-label>
            <input matInput type="number" min="0" [value]="qty()" (input)="qty.set(+$any($event.target).value)" />
          </mat-form-field>
        }
        <mat-form-field>
          <mat-label>{{ 'stock.min' | t }}</mat-label>
          <input matInput type="number" min="0" [value]="min()" (input)="min.set(+$any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.cost' | t }}</mat-label>
          <input matInput type="number" min="0" step="0.001" [value]="cost()" (input)="cost.set(+$any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.supplier' | t }}</mat-label>
          <input matInput [value]="supplier()" (input)="supplier.set($any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.leadDays' | t }}</mat-label>
          <input matInput type="number" min="0" max="365" step="1" [value]="leadDays()" (input)="leadDays.set($any($event.target).value)" />
          <mat-hint>{{ 'stock.leadDaysHint' | t }}</mat-hint>
        </mat-form-field>
        <div class="chk span2"><mat-checkbox [checked]="active()" (change)="active.set($event.checked)">{{ 'common.active' | t }}</mat-checkbox></div>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="stock-item-form">{{ 'common.save' | t }}</button>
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
  protected readonly leadDays = signal('');
  protected readonly active = signal(true);
  private readonly submitted = signal(false);
  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    if (!this.name().trim() || !this.unit().trim()) return this.i18n.t('stock.err.name');
    if ([this.qty(), this.min(), this.cost()].some((n) => !(n >= 0))) return this.i18n.t('stock.err.num');
    const ld = this.leadDays().trim();
    if (ld !== '' && !(Number.isInteger(+ld) && +ld >= 0 && +ld <= 365)) return this.i18n.t('stock.err.leadDays');
    return '';
  });

  ngOnInit(): void {
    const k = this.item();
    if (!k) return;
    this.name.set(k.name); this.category.set(k.category); this.unit.set(k.unit); this.qty.set(k.qty);
    this.min.set(k.min); this.cost.set(k.cost); this.supplier.set(k.supplier ?? ''); this.active.set(k.active);
    this.leadDays.set(k.leadDays === undefined ? '' : String(k.leadDays));
  }
  protected submit(): void {
    this.submitted.set(true);
    if (this.error()) return;
    // keep what the form does not edit (the server version, the ETA material key)
    const ld = this.leadDays().trim();
    this.saved.emit({
      ...this.item(), leadDays: ld === '' ? undefined : +ld, id: this.item()?.id ?? newId('k'), name: this.name().trim(), category: this.category(), unit: this.unit().trim(),
      qty: this.qty(), min: this.min(), cost: this.cost(), active: this.active(), supplier: this.supplier().trim() || undefined,
    });
  }
}
