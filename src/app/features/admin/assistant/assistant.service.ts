import { Injectable, inject } from '@angular/core';
import { COST_PROFILES } from '../../../data/ports/tokens';
import { Answer, AssistantBackend, AssistantEngine } from '../../../domain/planning/assistant-engine';
import { today } from '../../../domain/shared/dates';
import { CustomersFacade } from '../customers/customers.facade';
import { OrdersFacade } from '../orders/orders.facade';
import { ProductsFacade } from '../catalog/products.facade';
import { StockFacade } from '../stock/stock.facade';

/**
 * Wires the pure AssistantEngine to the live facades. Provide another `AssistantBackend`
 * (e.g. an LLM-backed one) under this class to replace the deterministic engine later.
 */
@Injectable({ providedIn: 'root' })
export class AssistantService implements AssistantBackend {
  private readonly orders = inject(OrdersFacade);
  private readonly customers = inject(CustomersFacade);
  private readonly stock = inject(StockFacade);
  private readonly products = inject(ProductsFacade);
  private readonly costs = inject(COST_PROFILES);

  private readonly engine = new AssistantEngine(async () => {
    await Promise.all([this.orders.load(), this.customers.load(), this.stock.load(), this.products.load()]);
    return {
      today: today(),
      orders: this.orders.items(),
      customers: this.customers.items(),
      stock: this.stock.items(),
      products: this.products.items(),
      costs: await this.costs.list(),
    };
  });

  ask(question: string): Promise<Answer> { return this.engine.ask(question); }
}
