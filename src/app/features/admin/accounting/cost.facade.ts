import { Injectable, inject } from '@angular/core';
import { COST_PROFILES } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { CostProfile } from '../../../domain/accounting/accounting';

@Injectable({ providedIn: 'root' })
export class CostFacade extends EntityStore<CostProfile> {
  constructor() { super(inject(COST_PROFILES)); }
  forProduct(productId: string): CostProfile | undefined { return this.items().find((c) => c.productId === productId); }
  /** existing profile or an unsaved zero profile */
  profileOrDefault(productId: string): CostProfile {
    return this.forProduct(productId) ?? { id: 'cp-' + productId, productId, materialCost: 0, laborCost: 0, overheadPct: 0 };
  }
}
