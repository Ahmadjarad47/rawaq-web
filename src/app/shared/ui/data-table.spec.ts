import { Injector, signal, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSort } from '@angular/material/sort';
import { tableSource } from './data-table';

interface Row { name: string; total: number }

describe('tableSource', () => {
  function make(rows: Row[]) {
    const data = signal<Row[]>(rows);
    const sort = signal<MatSort | undefined>(undefined);
    const ds = runInInjectionContext(TestBed.inject(Injector), () =>
      tableSource(data, { sort, accessors: { total: (r) => r.total } }),
    );
    TestBed.tick();
    return { data, ds, sort };
  }

  it('mirrors the rows signal', () => {
    const { data, ds } = make([{ name: 'b', total: 2 }]);
    expect(ds.data.length).toBe(1);
    data.set([{ name: 'a', total: 1 }, { name: 'b', total: 2 }]);
    TestBed.tick();
    expect(ds.data.map((r) => r.name)).toEqual(['a', 'b']);
  });

  it('sorts numbers numerically and Arabic text by locale', () => {
    const { ds } = make([
      { name: 'ب', total: 10 },
      { name: 'أ', total: 9 },
      { name: 'ج', total: 100 },
    ]);
    const byTotal = ds.sortData(ds.data, { active: 'total', direction: 'asc' } as MatSort);
    expect(byTotal.map((r) => r.total)).toEqual([9, 10, 100]);
    const byName = ds.sortData(ds.data, { active: 'name', direction: 'asc' } as MatSort);
    expect(byName.map((r) => r.name)).toEqual(['أ', 'ب', 'ج']);
    const desc = ds.sortData(ds.data, { active: 'total', direction: 'desc' } as MatSort);
    expect(desc.map((r) => r.total)).toEqual([100, 10, 9]);
  });
});
