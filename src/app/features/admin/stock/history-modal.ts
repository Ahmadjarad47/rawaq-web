import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { StockItem, StockMove } from '../../../domain/stock/stock';
import { Empty, FDatePipe, MATERIAL_UI, Modal, Pill, PillKind, TPipe } from '../../../shared/ui';
import { StockFacade } from './stock.facade';

@Component({
  selector: 'app-stock-history-modal',
  imports: [...MATERIAL_UI, Modal, Empty, Pill, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [wide]="true" [heading]="'stock.historyTitle' | t: { name: item().name }" (closed)="closed.emit()">
      @if (!moves().length && loading()) {
        <p class="muted" role="status">{{ 'stock.historyLoading' | t }}</p>
      } @else if (!moves().length) {
        <app-empty icon="stock" [title]="'stock.historyEmpty' | t" [text]="'stock.historyEmptyText' | t" />
      } @else {
        <div class="tbl"><table mat-table [dataSource]="moves()">
          <ng-container matColumnDef="date">
            <th mat-header-cell *matHeaderCellDef>{{ 'common.date' | t }}</th>
            <td mat-cell *matCellDef="let m">{{ m.date | fdate }}</td>
          </ng-container>
          <ng-container matColumnDef="kind">
            <th mat-header-cell *matHeaderCellDef>{{ 'common.type' | t }}</th>
            <td mat-cell *matCellDef="let m"><app-pill [kind]="kindOf(m)">{{ 'stock.kind.' + m.kind | t }}</app-pill></td>
          </ng-container>
          <ng-container matColumnDef="qty">
            <th mat-header-cell *matHeaderCellDef class="num">{{ 'common.qty' | t }}</th>
            <td mat-cell *matCellDef="let m" class="num mono">{{ m.kind === 'in' ? '+' : m.kind === 'out' ? '−' : '=' }}{{ m.qty }} {{ item().unit }}</td>
          </ng-container>
          <ng-container matColumnDef="balance">
            <th mat-header-cell *matHeaderCellDef class="num">{{ 'stock.balance' | t }}</th>
            <td mat-cell *matCellDef="let m" class="num mono">{{ m.balanceAfter ?? '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="ref">
            <th mat-header-cell *matHeaderCellDef>{{ 'stock.ref' | t }}</th>
            <td mat-cell *matCellDef="let m" class="mono">{{ m.ref || '—' }}</td>
          </ng-container>
          <ng-container matColumnDef="note">
            <th mat-header-cell *matHeaderCellDef>{{ 'common.notes' | t }}</th>
            <td mat-cell *matCellDef="let m" class="wrap">{{ m.note || '—' }}</td>
          </ng-container>
          <tr mat-header-row *matHeaderRowDef="cols"></tr>
          <tr mat-row *matRowDef="let row; columns: cols"></tr>
        </table></div>
        @if (hasMore()) {
          <div class="center"><button matButton="outlined" type="button" [disabled]="loading()" (click)="more()">{{ 'stock.loadMore' | t }}</button></div>
        }
      }
      <ng-container foot><button matButton="outlined" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button></ng-container>
    </app-modal>`,
})
export class StockHistoryModal implements OnInit {
  private readonly facade = inject(StockFacade);
  protected readonly i18n = inject(I18n);
  readonly item = input.required<StockItem>();
  readonly closed = output<void>();
  protected readonly moves = signal<StockMove[]>([]);
  protected readonly cols = DATA_MODE === 'http' ? ['date', 'kind', 'qty', 'balance', 'ref', 'note'] : ['date', 'kind', 'qty', 'ref', 'note'];
  protected readonly loading = signal(false);
  protected readonly hasMore = signal(false);
  private cursor: string | null = null;

  ngOnInit(): Promise<void> { return this.more(); }
  /** the next page of this item's ledger (the server's keyset cursor), appended below the rows already shown */
  protected async more(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    try {
      const r = await this.facade.movesPage(this.item().id, this.cursor);
      this.moves.update((l) => [...l, ...r.items]);
      this.cursor = r.nextCursor;
      this.hasMore.set(r.hasMore && !!r.nextCursor);
    } catch { this.hasMore.set(false); } finally { this.loading.set(false); }
  }
  protected kindOf(m: StockMove): PillKind { return m.kind === 'in' ? 'ok' : m.kind === 'out' ? 'warn' : 'info'; }
}
