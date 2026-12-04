import { ChangeDetectionStrategy, Component, OnInit, inject, input, output, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { StockItem, StockMove } from '../../../domain/stock/stock';
import { Empty, FDatePipe, Modal, Pill, PillKind, TPipe } from '../../../shared/ui';
import { StockFacade } from './stock.facade';

@Component({
  selector: 'app-stock-history-modal',
  imports: [Modal, Empty, Pill, TPipe, FDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal [wide]="true" [heading]="'stock.historyTitle' | t: { name: item().name }" (closed)="closed.emit()">
      @if (!moves().length) {
        <app-empty icon="stock" [title]="'stock.historyEmpty' | t" [text]="'stock.historyEmptyText' | t" />
      } @else {
        <div class="tbl"><table>
          <thead><tr><th>{{ 'common.date' | t }}</th><th>{{ 'common.type' | t }}</th><th class="num">{{ 'common.qty' | t }}</th><th>{{ 'stock.ref' | t }}</th><th>{{ 'common.notes' | t }}</th></tr></thead>
          <tbody>
            @for (m of moves(); track m.id) {
              <tr>
                <td>{{ m.date | fdate }}</td>
                <td><app-pill [kind]="kindOf(m)">{{ 'stock.kind.' + m.kind | t }}</app-pill></td>
                <td class="num mono">{{ m.kind === 'in' ? '+' : m.kind === 'out' ? '−' : '=' }}{{ m.qty }} {{ item().unit }}</td>
                <td class="mono">{{ m.ref || '—' }}</td>
                <td class="wrap">{{ m.note || '—' }}</td>
              </tr>
            }
          </tbody>
        </table></div>
      }
      <ng-container foot><button class="btn" type="button" (click)="closed.emit()">{{ 'common.close' | t }}</button></ng-container>
    </app-modal>`,
})
export class StockHistoryModal implements OnInit {
  private readonly facade = inject(StockFacade);
  protected readonly i18n = inject(I18n);
  readonly item = input.required<StockItem>();
  readonly closed = output<void>();
  protected readonly moves = signal<StockMove[]>([]);

  async ngOnInit(): Promise<void> {
    const all = await this.facade.listMoves();
    this.moves.set(all.filter((m) => m.itemId === this.item().id).sort((a, b) => b.date.localeCompare(a.date)));
  }
  protected kindOf(m: StockMove): PillKind { return m.kind === 'in' ? 'ok' : m.kind === 'out' ? 'warn' : 'info'; }
}
