import { Injectable, computed, inject } from '@angular/core';
import { STATIONS } from '../../../data/ports/production.tokens';
import { EntityStore } from '../../../data/entity-store';
import { Station, dailyCapacity } from '../../../domain/production/production';

@Injectable({ providedIn: 'root' })
export class ProductionFacade extends EntityStore<Station> {
  constructor() { super(inject(STATIONS)); }
  /** keeps seed order (cutting → packing) */
  readonly stations = computed(() => [...this.items()].sort((a, b) => a.id.localeCompare(b.id)));
  /** doors/day the whole line can finish — consumed by the future AI delivery-time engine */
  readonly capacity = computed(() => dailyCapacity(this.items()));
}
