import { Injectable, inject } from '@angular/core';
import { CUSTOMERS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { Customer } from '../../../domain/customers/customer';

@Injectable({ providedIn: 'root' })
export class CustomersFacade extends EntityStore<Customer> { constructor() { super(inject(CUSTOMERS)); } }
