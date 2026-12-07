import { InjectionToken } from '@angular/core';

/** Storage-agnostic repository. Mock (localStorage) today, .NET HTTP API later. */
export interface Repository<T extends { id: string }> {
  list(): Promise<T[]>;
  get(id: string): Promise<T | undefined>;
  save(entity: T): Promise<T>;
  remove(id: string): Promise<void>;
  /** replace everything (used by seed / import) */
  replaceAll(items: T[]): Promise<void>;
}
export const repoToken = <T extends { id: string }>(name: string) =>
  new InjectionToken<Repository<T>>(`Repo:${name}`);

/** a repository that can read ONE filtered/sorted server page (the http customers repository); mock repositories do not have it */
export interface PagedRepository<T extends { id: string }> extends Repository<T> {
  page(params: Record<string, string | number | boolean | null | undefined>, page: number, pageSize: number): Promise<{ items: T[]; total: number }>;
}
export const isPagedRepo = <T extends { id: string }>(r: Repository<T>): r is PagedRepository<T> => typeof (r as Partial<PagedRepository<T>>).page === 'function';
