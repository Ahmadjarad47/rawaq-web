import { Injectable, computed, inject } from '@angular/core';
import { BOMS } from '../../../data/ports/bom.tokens';
import { EntityStore } from '../../../data/entity-store';
import { Bom, DemandLine, bomIdFor, bomMaterialCost, bomRequirements, emptyBom } from '../../../domain/bom/bom';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';

/** Bills of materials per product. Other modules (purchasing, production) read from here. */
@Injectable({ providedIn: 'root' })
export class BomFacade extends EntityStore<Bom> {
  private readonly stock = inject(StockFacade);
  private readonly products = inject(ProductsFacade);
  constructor() { super(inject(BOMS)); }
  /** colours the product comes in (colour-specific BOM lines are averaged over them) */
  colorCount(productId: string): number { return this.products.byId(productId)?.colors.length || 1; }
  /** material cost per door by productId, from current stock costs */
  readonly materialCostByProduct = computed(() => new Map(this.items().map((b) => [b.productId, bomMaterialCost(b, this.stock.items(), this.colorCount(b.productId))])));
  forProduct(productId: string): Bom | undefined { return this.byId(bomIdFor(productId)); }
  orEmpty(productId: string): Bom { return this.forProduct(productId) ?? emptyBom(productId); }
  /** required vs on-hand material for the given demand (uses current stock) */
  requirements(demand: DemandLine[]) { return bomRequirements(this.items(), this.stock.items(), demand, (id) => this.colorCount(id)); }
}
