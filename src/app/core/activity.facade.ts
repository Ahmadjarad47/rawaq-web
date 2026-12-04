import { Injectable, inject } from '@angular/core';
import { ACTIVITIES } from '../data/ports/tokens';
import { EntityStore } from '../data/entity-store';
import { Activity } from '../domain/activity/activity';
import { newId } from '../domain/shared/dates';

@Injectable({ providedIn: 'root' })
export class ActivityFacade extends EntityStore<Activity> {
  constructor() { super(inject(ACTIVITIES)); }
  /** newest first, capped at 60 */
  async log(kind: string, text: string, textEn?: string): Promise<void> {
    await this.load();
    await this.save({ id: newId('a'), at: Date.now(), kind, text, textEn });
    const extra = this.items().slice(60);
    for (const a of extra) await this.remove(a.id);
  }
}
