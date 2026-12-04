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
