import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { I18n } from '../../../core/i18n/i18n.service';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { STOCK_CATEGORIES, StockCategory, StockItem, StockLevel, StockMove, stockLevel } from '../../../domain/stock/stock';
import { suggestedReorderQty } from '../../../domain/stock/stock-rules';
import { documentErrorText } from '../../../data/http/document.service';
import { Alert, Empty, ExportFormat, ExportMenu, KwdPipe, MATERIAL_UI, PageHead, Pill, PillKind, TPipe, tableSource } from '../../../shared/ui';
import { ActivityFacade } from '../../../core/activity.facade';
import { StockHistoryModal } from './history-modal';
import { StockCostHistoryModal } from './cost-history-modal';
import { StockItemForm } from './item-form';
import { StockMoveModal } from './move-modal';
import { MESSAGES } from './stock.i18n';
import { MESSAGES as MARGIN_MESSAGES } from '../accounting/margin.i18n';
import { StockFacade } from './stock.facade';
import { permChecker } from '../../../core/auth/can';
import { STOCK_ITEMS } from '../../../data/ports/tokens';
import { entityById, onQueryParam } from '../shared/deep-link';

type Tab = 'all' | 'low' | 'out';

@Component({
  selector: 'app-stock-page',
  imports: [...MATERIAL_UI, Alert, PageHead, Empty, ExportMenu, Pill, TPipe, KwdPipe, StockItemForm, StockMoveModal, StockHistoryModal, StockCostHistoryModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stock.page.html',
  styleUrl: './stock.page.scss',
})
export default class Page {
  protected readonly can = permChecker();
  protected readonly facade = inject(StockFacade);
  private readonly toast = inject(Toast);
  private readonly activity = inject(ActivityFacade);
  protected readonly i18n = inject(I18n);
  protected readonly cats = STOCK_CATEGORIES;
  protected readonly tabs: Tab[] = ['all', 'low', 'out'];
  /** the server CSV export exists only over the API */
  protected readonly http = DATA_MODE === 'http';
  protected readonly exporting = signal(false);

  protected readonly tab = signal<Tab>('all');
  protected readonly cat = signal<'' | StockCategory>('');
  protected readonly q = signal('');
  protected readonly editing = signal<StockItem | null>(null);
  protected readonly formOpen = signal(false);
  protected readonly moving = signal<StockItem | null>(null);
  protected readonly history = signal<StockItem | null>(null);
  /** part 23: the price history of an item (accounting.view, over the API) */
  protected readonly priceHistory = signal<StockItem | null>(null);

  protected readonly all = this.facade.items;
  private readonly counts = computed(() => {
    const act = this.all().filter((k) => k.active);
    return { all: this.all().length, low: act.filter((k) => stockLevel(k) === 'low').length, out: act.filter((k) => stockLevel(k) === 'out').length };
  });
  protected readonly stats = this.counts;
  protected readonly list = computed(() => {
    const q = this.q().trim().toLowerCase();
    const t = this.tab();
    return this.all().filter((k) =>
      (t === 'all' || (k.active && stockLevel(k) === t)) && (!this.cat() || k.category === this.cat()) &&
      (!q || k.name.toLowerCase().includes(q) || (k.supplier ?? '').toLowerCase().includes(q)));
  });

  protected readonly cols = ['item', 'category', 'qty', 'min', 'level', 'suggest', 'value', 'actions'];
  private readonly sort = viewChild(MatSort);
  private readonly pager = viewChild(MatPaginator);
  protected readonly ds = tableSource(this.list, {
    sort: this.sort, paginator: this.pager,
    accessors: {
      item: (k) => k.name, category: (k) => this.i18n.t('stock.cat.' + k.category), level: (k) => stockLevel(k),
      suggest: (k) => this.suggest(k), value: (k) => k.qty * k.cost,
    },
  });

  constructor() {
    inject(I18n).add(MESSAGES); inject(I18n).add(MARGIN_MESSAGES); void this.facade.load();
    // part 14: `?open={id}` (the command palette) shows that item: the list filtered to its name, and its form for an editor
    const repo = inject(STOCK_ITEMS);
    onQueryParam('open', async (id) => {
      await this.facade.load();
      const k = await entityById(this.facade, repo, id);
      if (!k) return;
      this.tab.set('all'); this.cat.set(''); this.q.set(k.name);
      if (this.can('stock.edit')) this.openEdit(k);
    });
  }

  protected level(k: StockItem): StockLevel { return stockLevel(k); }
  protected kind(k: StockItem): PillKind { const l = stockLevel(k); return l === 'out' ? 'bad' : l === 'low' ? 'warn' : 'ok'; }
  protected suggest(k: StockItem): number { return k.active && stockLevel(k) !== 'ok' ? suggestedReorderQty(k) : 0; }
  protected pct(k: StockItem): number { return Math.min(100, Math.round((k.qty / Math.max(k.min * 2, 1)) * 100)); }

  protected openNew(): void { this.editing.set(null); this.formOpen.set(true); }
  protected openEdit(k: StockItem): void { this.editing.set(k); this.formOpen.set(true); }
  protected async onSaved(k: StockItem): Promise<void> {
    try { await this.facade.save(k); } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    this.formOpen.set(false);
    this.toast.show(this.i18n.t('common.saved'));
  }
  protected async onMoved(m: StockMove): Promise<void> {
    const item = this.moving();
    let r;
    try { r = await this.facade.move(m); } catch (e) { this.toast.show(this.facade.errorText(e)); return; }
    this.moving.set(null);
    this.toast.show(this.i18n.t(r?.clamped ? 'stock.clamped' : 'stock.moved'));
    if (item) void this.activity.log('stock', `حركة مخزون: ${item.name}`, `Stock movement: ${item.name}`);
  }
  /** the export menu: Excel or CSV, both the server's file for the visible tab/category/search (stock.export) */
  protected async exportAs(format: ExportFormat): Promise<void> {
    if (format === 'csv') { await this.exportCsv(); return; }
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      await this.facade.exportXlsx({ level: this.tab(), category: this.cat() || undefined, q: this.q() });
      this.toast.show(this.i18n.t('documents.downloaded'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  private async exportCsv(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    try {
      const csv = await this.facade.exportCsv({ level: this.tab(), category: this.cat() || undefined, q: this.q() });
      const url = URL.createObjectURL(new Blob([csv.startsWith('﻿') ? csv : '﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url; a.download = `stock-${new Date().toLocaleDateString('sv-SE')}.csv`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) { this.toast.show(this.facade.errorText(e)); } finally { this.exporting.set(false); }
  }
}
