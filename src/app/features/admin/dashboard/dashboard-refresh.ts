import { Injectable } from '@angular/core';

/**
 * Root-level registry: the dashboard page's `DashboardData` (page-provided) registers its `refresh()` while the page is open, so the live-event handler
 * can re-read the reports without owning (or creating) that instance. No dashboard open -> nothing registered -> nothing fetched.
 */
@Injectable({ providedIn: 'root' })
export class DashboardRefresh {
  private readonly fns = new Set<() => Promise<void>>();

  /** returns the unregister function */
  register(fn: () => Promise<void>): () => void {
    this.fns.add(fn);
    return () => { this.fns.delete(fn); };
  }

  async trigger(): Promise<void> {
    await Promise.all([...this.fns].map((f) => f().catch(() => undefined)));
  }
}
