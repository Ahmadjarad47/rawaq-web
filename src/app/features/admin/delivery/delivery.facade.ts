import { Injectable, computed, inject, signal } from '@angular/core';
import { JOBS, TEAMS } from '../../../data/ports/delivery.tokens';
import { EntityStore } from '../../../data/entity-store';
import { Job, Team } from '../../../domain/delivery/delivery';

/** Jobs store + read-only teams list. */
@Injectable({ providedIn: 'root' })
export class DeliveryFacade extends EntityStore<Job> {
  private readonly teamRepo = inject(TEAMS);
  private readonly _teams = signal<Team[]>([]);
  readonly teams = this._teams.asReadonly();
  readonly teamsById = computed(() => new Map(this._teams().map((t) => [t.id, t])));
  constructor() { super(inject(JOBS)); }
  async loadAll(): Promise<void> {
    await this.load();
    if (!this._teams().length) this._teams.set(await this.teamRepo.list());
  }
}
