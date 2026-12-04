import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { IsoDate, newId, today } from '../../../domain/shared/dates';
import { StockItem, StockMove } from '../../../domain/stock/stock';
import { Modal, TPipe } from '../../../shared/ui';

@Component({
  selector: 'app-stock-move-modal',
  imports: [Modal, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [heading]="'stock.moveTitle' | t" (closed)="cancel.emit()">
      <small sub class="muted">{{ item().name }} · {{ 'stock.current' | t }}: <b class="mono">{{ item().qty }}</b> {{ item().unit }}</small>
      <div class="seg" role="group">
        @for (k of kinds; track k) {
          <button type="button" [class.on]="kind() === k" (click)="kind.set(k)">{{ 'stock.kind.' + k | t }}</button>
        }
      </div>
      <form class="grid2" id="stock-move-form" (submit)="$event.preventDefault(); submit()">
        <label class="field">{{ (kind() === 'adjust' ? 'stock.adjustQty' : 'stock.moveQty') | t }}
          <input type="number" min="0" step="any" [value]="qty()" (input)="qty.set(+$any($event.target).value)" /></label>
        <label class="field">{{ 'common.date' | t }}
          <input type="date" [value]="date()" (input)="date.set($any($event.target).value)" /></label>
        <label class="field">{{ 'stock.ref' | t }}
          <input dir="ltr" [value]="ref()" (input)="ref.set($any($event.target).value)" placeholder="PO-0014" /></label>
        <label class="field">{{ 'common.notes' | t }}
          <input [value]="note()" (input)="note.set($any($event.target).value)" /></label>
        <p class="muted span2">{{ 'stock.after' | t }}: <b class="mono">{{ after() }}</b> {{ item().unit }}</p>
        @if (error()) { <p class="alert bad span2" role="alert">{{ error() }}</p> }
      </form>
      <ng-container foot>
        <button class="btn ghost" type="button" (click)="cancel.emit()">{{ 'common.cancel' | t }}</button>
        <button class="btn primary" type="submit" form="stock-move-form">{{ 'common.save' | t }}</button>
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
