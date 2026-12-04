import { Injectable, computed, inject } from '@angular/core';
import { BOMS } from '../../../data/ports/bom.tokens';
import { EntityStore } from '../../../data/entity-store';
import { Bom, DemandLine, bomIdFor, bomMaterialCost, bomRequirements, emptyBom } from '../../../domain/bom/bom';
import { StockFacade } from '../stock/stock.facade';

/** Bills of materials per product. Other modules (purchasing, production) read from here. */
@Injectable({ providedIn: 'root' })
export class BomFacade extends EntityStore<Bom> {
  private readonly stock = inject(StockFacade);
  constructor() { super(inject(BOMS)); }
  /** material cost per door by productId, from current stock costs */
  readonly materialCostByProduct = computed(() => new Map(this.items().map((b) => [b.productId, bomMaterialCost(b, this.stock.items())])));
  forProduct(productId: string): Bom | undefined { return this.byId(bomIdFor(productId)); }
  orEmpty(productId: string): Bom { return this.forProduct(productId) ?? emptyBom(productId); }
  /** required vs on-hand material for the given demand (uses current stock) */
  requirements(demand: DemandLine[]) { return bomRequirements(this.items(), this.stock.items(), demand); }
}
