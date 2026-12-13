import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { I18n } from '../../../core/i18n/i18n.service';
import { permChecker } from '../../../core/auth/can';
import { Toast } from '../../../core/toast.service';
import { DATA_MODE } from '../../../data/data.config';
import { documentErrorText } from '../../../data/http/document.service';
import { MarginApi } from '../../../data/http/margin.api';
import { MARGIN_SORTS, MarginSort, MarginWatchRow, marginDrop, marginTone } from '../../../domain/accounting/margin-watch';
import { Alert, Empty, ExportFormat, ExportMenu, KwdPipe, MATERIAL_UI, Pill, TPipe } from '../../../shared/ui';
import { SettingsFacade } from '../setup/setup.facade';
import { MarginDetailModal } from './margin-detail.modal';
import { MarginSettingsModal } from './margin-settings.modal';
import { MarginWatchFacade } from './margin-watch.facade';
import { MESSAGES } from './margin.i18n';

type Kind = '' | 'quote' | 'order';
const PAGE_SIZE = 25;

/** "تنبيه الهامش": the open quote lines and measure-stage order items under the margin limit (part 23), with the summary, filters, a side panel with the material that caused each drop, the server export and the settings. */
@Component({
  selector: 'app-margin-tab',
  imports: [...MATERIAL_UI, Alert, Empty, ExportMenu, KwdPipe, Pill, TPipe, MarginDetailModal, MarginSettingsModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './margin.tab.html',
  styleUrl: './margin.tab.scss',
})
export class MarginTab {
  private readonly api = DATA_MODE === 'http' ? inject(MarginApi) : null;
  private readonly watch = inject(MarginWatchFacade);
  private readonly settings = inject(SettingsFacade);
  private readonly toast = inject(Toast);
  protected readonly i18n = inject(I18n);
  protected readonly can = permChecker();
  protected readonly http = DATA_MODE === 'http';
  protected readonly sorts = MARGIN_SORTS;
  protected readonly kinds: Kind[] = ['', 'quote', 'order'];
  protected readonly cols = ['doc', 'customer', 'product', 'price', 'cost', 'margin', 'change', 'loss', 'reason'];
  protected readonly pageSize = PAGE_SIZE;

  protected readonly kind = signal<Kind>('');
  protected readonly sort = signal<MarginSort>('margin');
  protected readonly page = signal(0);
  protected readonly rows = signal<MarginWatchRow[]>([]);
  protected readonly total = signal(0);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  protected readonly exporting = signal(false);
  protected readonly open = signal<MarginWatchRow | null>(null);
  protected readonly settingsOpen = signal(false);
  protected readonly summary = this.watch.summary;
  protected readonly lookback = computed(() => this.settings.byId('main')?.margin?.lookbackDays ?? 30);
  protected readonly minMargin = computed(() => this.summary()?.minMargin ?? this.settings.byId('main')?.margin?.minMarginPercent ?? 25);
  private seq = 0;

  constructor() {
    this.i18n.add(MESSAGES);
    void this.watch.ensure();
    void this.settings.loadAdmin().catch(() => undefined);
    // the filters, the page and a live refresh (the facade ticks) all end here
    effect(() => {
      this.kind(); this.sort(); this.page(); this.watch.tick();
      untracked(() => void this.load());
    });
  }

  private async load(): Promise<void> {
    const api = this.api;
    if (!api) { this.loading.set(false); return; }
    const n = ++this.seq;
    try {
      const r = await api.watch({ kind: this.kind() || undefined, sort: this.sort(), page: this.page() + 1, pageSize: PAGE_SIZE });
      if (n !== this.seq) return;
      this.rows.set(r.items); this.total.set(r.total); this.failed.set(false);
    } catch { if (n === this.seq) this.failed.set(true); } finally { if (n === this.seq) this.loading.set(false); }
  }

  protected setKind(k: Kind): void { this.kind.set(k); this.page.set(0); }
  protected setSort(s: MarginSort): void { this.sort.set(s); this.page.set(0); }
  protected paged(e: PageEvent): void { this.page.set(e.pageIndex); }
  protected pct(n: number): string { return this.i18n.number(n, 2) + '%'; }
  protected tone(r: MarginWatchRow): 'bad' | 'warn' { return marginTone(r); }
  protected drop(r: MarginWatchRow): number { return marginDrop(r); }
  protected size(r: MarginWatchRow): string { return r.width && r.height ? `${r.width}×${r.height}` : ''; }
  protected firstDriver(r: MarginWatchRow): string { return r.drivers[0]?.name ?? ''; }

  protected async exportAs(format: ExportFormat): Promise<void> {
    const api = this.api;
    if (!api || this.exporting()) return;
    this.exporting.set(true);
    try {
      await api.export({ kind: this.kind() || undefined, sort: this.sort() }, format);
      this.toast.show(this.i18n.t('documents.downloaded'));
    } catch (e) { this.toast.show(documentErrorText(e, this.i18n), 4000); } finally { this.exporting.set(false); }
  }
  protected onSettingsSaved(): void { void this.watch.refresh(); }
}
