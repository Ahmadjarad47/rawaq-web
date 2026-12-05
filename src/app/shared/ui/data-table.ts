import { Signal, effect } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatSort } from '@angular/material/sort';
import { MatTableDataSource } from '@angular/material/table';

export interface TableSourceOptions<T> {
  /** `viewChild(MatSort)` of the page */
  sort?: Signal<MatSort | undefined>;
  /** `viewChild(MatPaginator)` of the page */
  paginator?: Signal<MatPaginator | undefined>;
  /** column id → value used for sorting (default: `row[column]`). Return numbers for numeric columns, strings for text. */
  accessors?: Record<string, (row: T) => string | number | null | undefined>;
}

/**
 * A MatTableDataSource kept in sync with a signal of rows (the page's filtered `computed`).
 * Filtering stays in the page (search box + selects feed the signal); the data source adds sorting and paging.
 * Must be called in an injection context (field initializer).
 *
 *   readonly sort = viewChild(MatSort);
 *   readonly pager = viewChild(MatPaginator);
 *   readonly ds = tableSource(this.rows, { sort: this.sort, paginator: this.pager, accessors: { total: (r) => r.s.total } });
 *   <table mat-table [dataSource]="ds" matSort> … <mat-paginator [pageSizeOptions]="[10, 25, 50]" showFirstLastButtons />
 */
export function tableSource<T>(rows: Signal<readonly T[]>, o: TableSourceOptions<T> = {}): MatTableDataSource<T> {
  const ds = new MatTableDataSource<T>([]);
  const collator = new Intl.Collator(['ar', 'en'], { numeric: true, sensitivity: 'base' });
  ds.sortingDataAccessor = (row, col) => {
    const v = o.accessors?.[col]?.(row) ?? (row as Record<string, unknown>)[col];
    return typeof v === 'number' ? v : v == null ? '' : String(v);
  };
  // locale-aware text sort (Arabic + Latin); numbers sort numerically
  ds.sortData = (data, sort) => {
    if (!sort.active || sort.direction === '') return data;
    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...data].sort((a, b) => {
      const x = ds.sortingDataAccessor(a, sort.active), y = ds.sortingDataAccessor(b, sort.active);
      return (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y))) * dir;
    });
  };
  effect(() => { ds.data = [...rows()]; });
  effect(() => { const s = o.sort?.(); if (s) ds.sort = s; });
  effect(() => { const p = o.paginator?.(); if (p) ds.paginator = p; });
  return ds;
}
