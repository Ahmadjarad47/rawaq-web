import { Injectable, computed, inject } from '@angular/core';
import { INSPECTIONS } from '../../../data/ports/quality.tokens';
import { EntityStore } from '../../../data/entity-store';
import { Inspection, defectsByItem, qualityKpis } from '../../../domain/quality/quality';

@Injectable({ providedIn: 'root' })
export class QualityFacade extends EntityStore<Inspection> {
  constructor() { super(inject(INSPECTIONS)); }
  /** newest first */
  readonly history = computed(() => [...this.items()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)));
  readonly kpis = computed(() => qualityKpis(this.items()));
  readonly defects = computed(() => defectsByItem(this.items()));
}
