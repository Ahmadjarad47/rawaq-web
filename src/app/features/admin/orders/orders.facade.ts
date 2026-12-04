import { Injectable, computed, inject } from '@angular/core';
import { ORDERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { Order, isActive, isLate, orderPaid, orderTotal } from '../../../domain/orders/order';

@Injectable({ providedIn: 'root' })
export class OrdersFacade extends EntityStore<Order> {
  constructor() { super(inject(ORDERS)); }
  readonly live = computed(() => this.items().filter((o) => o.status !== 'cancelled'));
  readonly active = computed(() => this.items().filter(isActive));
  readonly late = computed(() => this.items().filter((o) => isLate(o)));
  readonly revenue = computed(() => this.live().reduce((s, o) => s + orderTotal(o), 0));
  readonly collected = computed(() => this.live().reduce((s, o) => s + orderPaid(o), 0));
}
