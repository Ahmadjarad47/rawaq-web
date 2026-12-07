import { Repository } from '../ports/repository';

/**
 * A repository whose reads come from a loader and whose writes are never issued through the store: the owning facade sends explicit
 * commands (create/update/delete with If-Match) and then updates its signal with the server's answer (EntityStore.upsertLocal/removeLocal).
 */
export class FeedRepository<T extends { id: string }> implements Repository<T> {
  constructor(private readonly load: () => Promise<T[]>) {}
  list(): Promise<T[]> { return this.load(); }
  async get(id: string): Promise<T | undefined> { return (await this.load()).find((x) => x.id === id); }
  async save(): Promise<T> { throw new Error('FeedRepository is read-only: use the facade commands'); }
  async remove(): Promise<void> { throw new Error('FeedRepository is read-only: use the facade commands'); }
  async replaceAll(): Promise<void> { throw new Error('FeedRepository is read-only'); }
}
