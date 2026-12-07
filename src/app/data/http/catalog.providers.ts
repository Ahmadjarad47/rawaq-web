import { isPlatformServer } from '@angular/common';
import { EnvironmentProviders, PLATFORM_ID, inject, makeEnvironmentProviders } from '@angular/core';
import { TokenStore } from '../../core/auth/token-store';
import { BOMS } from '../ports/bom.tokens';
import { COST_PROFILES, PRODUCTS } from '../ports/tokens';
import { ApiClient } from './api-client';
import { BomsHttpRepository, CostProfilesHttpRepository, ProductsHttpRepository } from './catalog.repositories';

/** Catalog (products, cost profiles, BOMs) over the .NET API (docs/modules/03-catalog.md). */
export function provideCatalogHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: PRODUCTS,
      useFactory: () => new ProductsHttpRepository(
        inject(ApiClient), inject(TokenStore),
        isPlatformServer(inject(PLATFORM_ID)) ? () => import('../mock/seed').then((m) => m.seedProducts().filter((p) => p.active)) : undefined,
      ),
    },
    { provide: COST_PROFILES, useFactory: () => new CostProfilesHttpRepository(inject(ApiClient)) },
    { provide: BOMS, useFactory: () => new BomsHttpRepository(inject(ApiClient)) },
  ]);
}
