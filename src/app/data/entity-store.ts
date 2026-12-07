import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, PendingTasks, StateKey, TransferState, computed, inject, makeStateKey, signal } from '@angular/core';
import { Repository } from './ports/repository';

/** Base signal store used by every feature facade. Talks only to a Repository port. */
export abstract class EntityStore<T extends { id: string }> {
  protected readonly _items = signal<T[]>([]);
  readonly items = this._items.asReadonly();
  readonly loaded = signal(false);
  readonly count = computed(() => this._items().length);
  private loading?: Promise<void>;

  private readonly pendingTasks = inject(PendingTasks);
  private readonly transfer = inject(TransferState);
  private readonly onServer = !isPlatformBrowser(inject(PLATFORM_ID));
  /** repositories that carry a `key` ride along with the prerendered HTML, so the first client render matches the server's */
  private readonly stateKey: StateKey<T[]> | null;

  protected constructor(protected readonly repo: Repository<T>) {
    const k = (repo as { key?: string }).key;
    this.stateKey = k ? makeStateKey<T[]>('es:' + k) : null;
    if (this.stateKey && this.transfer.hasKey(this.stateKey)) { this._items.set(this.transfer.get(this.stateKey, [])); this.loaded.set(true); }
  }

  /** idempotent: safe to call from every page */
  load(): Promise<void> {
    return (this.loading ??= this.fetch());
  }
  private async fetch(): Promise<void> {
    // on the server the prerender waits for this (PendingTasks) so the HTML contains the data
    const done = this.onServer ? this.pendingTasks.add() : null;
    try {
      const l = await this.repo.list();
      this._items.set(l); this.loaded.set(true);
      if (this.onServer && this.stateKey) this.transfer.set(this.stateKey, l);
    } finally { done?.(); }
  }
  async refresh(): Promise<void> { this._items.set(await this.repo.list()); this.loaded.set(true); }
  /** replace the in-memory list with server data (no repository call) */
  setLocal(list: T[]): void { this._items.set(list); this.loaded.set(true); }
  /** insert/replace one entity with what the server returned (no repository call) */
  upsertLocal(e: T): void { this._items.update((l) => (l.some((x) => x.id === e.id) ? l.map((x) => (x.id === e.id ? e : x)) : [e, ...l])); }
  removeLocal(id: string): void { this._items.update((l) => l.filter((x) => x.id !== id)); }
  byId(id: string | undefined): T | undefined { return id ? this._items().find((x) => x.id === id) : undefined; }
  async save(e: T): Promise<T> {
    const saved = await this.repo.save(e);
    // what the repository returned wins (an HTTP save brings the server id and version)
    this._items.update((l) => (l.some((x) => x.id === e.id) ? l.map((x) => (x.id === e.id ? saved : x)) : [saved, ...l]));
    return saved;
  }
  async remove(id: string): Promise<void> {
    await this.repo.remove(id);
    this._items.update((l) => l.filter((x) => x.id !== id));
  }
}
