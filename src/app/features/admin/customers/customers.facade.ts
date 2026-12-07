import { Injectable, inject } from '@angular/core';
import { CUSTOMERS } from '../../../data/ports/tokens';
import { DATA_MODE } from '../../../data/data.config';
import { EntityStore } from '../../../data/entity-store';
import { isStaleError } from '../../../data/http/crm.errors';
import { Customer } from '../../../domain/customers/customer';

@Injectable({ providedIn: 'root' })
export class CustomersFacade extends EntityStore<Customer> {
  constructor() { super(inject(CUSTOMERS)); }

  /** http: the store keeps what the server returned (id, createdAt); the save response carries no order totals, so the list's totals are kept. A 412 reloads the list (fresh versions) */
  override async save(c: Customer): Promise<Customer> {
    if (DATA_MODE !== 'http') return super.save(c);
    try {
      const saved = await super.save(c);
      if (!saved.stats && c.stats) { const withStats = { ...saved, stats: c.stats }; this.upsertLocal(withStats); return withStats; }
      return saved;
    } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
  /** http: 409 `Customer.InUse` (ApiError.body.usage) when the customer has orders; 412 reloads */
  override async remove(id: string): Promise<void> {
    if (DATA_MODE !== 'http') return super.remove(id);
    try { await super.remove(id); } catch (e) {
      if (isStaleError(e)) await this.refresh().catch(() => undefined);
      throw e;
    }
  }
}
