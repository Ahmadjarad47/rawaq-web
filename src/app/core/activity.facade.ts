import { Injectable, inject } from '@angular/core';
import { ACTIVITIES } from '../data/ports/tokens';
import { DATA_MODE } from '../data/data.config';
import { EntityStore } from '../data/entity-store';
import { Activity } from '../domain/activity/activity';
import { newId } from '../domain/shared/dates';

const HTTP = DATA_MODE === 'http';

@Injectable({ providedIn: 'root' })
export class ActivityFacade extends EntityStore<Activity> {
  constructor() { super(inject(ACTIVITIES)); }

  /** http: the activity log is written by the server (same transaction as the operation), so the screens re-read it every time they open */
  override load(): Promise<void> { return HTTP ? this.refresh().catch(() => { this.loaded.set(true); }) : super.load(); }

  /** newest first, capped at 60. http: no-op, the server writes the log and keeps it (retention job) */
  async log(kind: string, text: string, textEn?: string): Promise<void> {
    if (HTTP) return;
    await this.load();
    await this.save({ id: newId('a'), at: Date.now(), kind, text, textEn });
    const extra = this.items().slice(60);
    for (const a of extra) await this.remove(a.id);
  }
}
