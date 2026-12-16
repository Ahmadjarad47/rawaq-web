import { Injectable, effect, inject } from '@angular/core';
import { MatPaginatorIntl } from '@angular/material/paginator';
import { I18n } from '../i18n/i18n.service';

/**
 * Material paginator labels in the app's language, following the ar/en switch at runtime. The "1 – 10" range is
 * wrapped in a left-to-right isolate so it never reads backwards ("10 – 1") inside Arabic text. Labels: `pg.*` in i18n/common.ts.
 */
@Injectable()
export class I18nPaginatorIntl extends MatPaginatorIntl {
  private readonly i18n = inject(I18n);
  constructor() {
    super();
    this.apply();
    // the language (or the messages) changed: new labels, and every paginator re-renders
    effect(() => { this.apply(); this.changes.next(); });
  }

  private apply(): void {
    const t = (k: string) => this.i18n.t(k);
    this.itemsPerPageLabel = t('pg.size');
    this.nextPageLabel = t('pg.next');
    this.previousPageLabel = t('pg.prev');
    this.firstPageLabel = t('pg.first');
    this.lastPageLabel = t('pg.last');
  }

  override getRangeLabel = (page: number, pageSize: number, length: number): string => {
    if (length === 0 || pageSize === 0) return this.i18n.t('pg.empty', { n: length });
    const start = page * pageSize;
    const end = Math.min(start + pageSize, Math.max(length, 0));
    return this.i18n.t('pg.range', { range: `⁦${start + 1} – ${end}⁩`, n: length });
  };
}
