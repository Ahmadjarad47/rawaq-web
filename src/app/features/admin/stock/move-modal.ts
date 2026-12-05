import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { IsoDate, isoDate, newId, today } from '../../../domain/shared/dates';
import { StockItem, StockMove } from '../../../domain/stock/stock';
import { Alert, MATERIAL_UI, Modal, TPipe } from '../../../shared/ui';

@Component({
  selector: 'app-stock-move-modal',
  imports: [...MATERIAL_UI, Alert, Modal, TPipe],
  styles: `mat-form-field { inline-size: 100%; } .kind-toggle { margin-block-end: 1rem; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="'stock.moveTitle' | t" (closed)="cancel.emit()">
      <small sub class="muted">{{ item().name }} · {{ 'stock.current' | t }}: <b class="mono">{{ item().qty }}</b> {{ item().unit }}</small>
      <mat-button-toggle-group class="kind-toggle" [value]="kind()" (change)="kind.set($event.value)" hideSingleSelectionIndicator [aria-label]="'common.type' | t">
        @for (k of kinds; track k) { <mat-button-toggle [value]="k">{{ 'stock.kind.' + k | t }}</mat-button-toggle> }
      </mat-button-toggle-group>
      <form class="grid2" id="stock-move-form" (submit)="$event.preventDefault(); submit()">
        <mat-form-field>
          <mat-label>{{ (kind() === 'adjust' ? 'stock.adjustQty' : 'stock.moveQty') | t }}</mat-label>
          <input matInput type="number" min="0" step="any" [value]="qty()" (input)="qty.set(+$any($event.target).value)" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'common.date' | t }}</mat-label>
          <input matInput [matDatepicker]="dp" [value]="dateObj()" (dateChange)="onDate($event.value)" />
          <mat-datepicker-toggle matIconSuffix [for]="dp" />
          <mat-datepicker #dp />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'stock.ref' | t }}</mat-label>
          <input matInput dir="ltr" [value]="ref()" (input)="ref.set($any($event.target).value)" placeholder="PO-0014" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>{{ 'common.notes' | t }}</mat-label>
          <input matInput [value]="note()" (input)="note.set($any($event.target).value)" />
        </mat-form-field>
        <p class="muted span2">{{ 'stock.after' | t }}: <b class="mono">{{ after() }}</b> {{ item().unit }}</p>
        @if (error()) { <app-alert kind="bad" class="span2">{{ error() }}</app-alert> }
      </form>
      <ng-container foot>
        <button matButton="text" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button matButton="filled" type="submit" form="stock-move-form">{{ 'common.save' | t }}</button>
      </ng-container>
    </app-modal>`,
})
export class StockMoveModal {
  private readonly i18n = inject(I18n);
  readonly item = input.required<StockItem>();
  readonly saved = output<StockMove>();
  readonly cancel = output<void>();
  protected readonly kinds = ['in', 'out', 'adjust'] as const;
  protected readonly kind = signal<'in' | 'out' | 'adjust'>('in');
  protected readonly qty = signal(0);
  protected readonly date = signal<IsoDate>(today());
  protected readonly dateObj = computed(() => (this.date() ? new Date(this.date() + 'T00:00:00') : null));
  protected onDate(d: Date | null): void { this.date.set(d ? isoDate(0, d) : ''); }
  protected readonly ref = signal('');
  protected readonly note = signal('');
  private readonly submitted = signal(false);
  protected readonly after = computed(() => {
    const q = this.item().qty, n = this.qty() || 0;
    return this.kind() === 'in' ? q + n : this.kind() === 'out' ? Math.max(0, q - n) : n;
  });
  protected readonly error = computed(() => {
    if (!this.submitted()) return '';
    const n = this.qty();
    if (!(n >= 0) || (this.kind() !== 'adjust' && n <= 0) || !this.date()) return this.i18n.t('stock.err.qty');
    if (this.kind() === 'out' && n > this.item().qty) return this.i18n.t('stock.err.over');
    return '';
  });

  protected submit(): void {
    this.submitted.set(true);
    if (this.error()) return;
    this.saved.emit({
      id: newId('m'), itemId: this.item().id, kind: this.kind(), qty: this.qty(), date: this.date(),
      ref: this.ref().trim() || undefined, note: this.note().trim() || undefined,
    });
  }
}
