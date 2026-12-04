import { Injectable, inject } from '@angular/core';
import { PRODUCTS } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { Product } from '../../../domain/catalog/product';

@Injectable({ providedIn: 'root' })
export class ProductsFacade extends EntityStore<Product> { constructor() { super(inject(PRODUCTS)); } }
