import { EnvironmentProviders, inject, makeEnvironmentProviders } from '@angular/core';
import { Contact } from '../../domain/contacts/contact';
import { Customer } from '../../domain/customers/customer';
import { ACTIVITIES, CONTACTS, CUSTOMERS } from '../ports/tokens';
import { ApiClient } from './api-client';
import { ActivitiesHttpRepository, CrmApi } from './crm.api';
import { ContactDto, CustomerDto, contactFromDto, contactToBody, customerFromDto, customerToBody } from './crm.mapper';
import { HttpRepository } from './http-repository';

/**
 * CRM over the .NET API. Customers and contacts are plain `HttpRepository`s (list pages of 200; POST when the id is new, PUT + If-Match
 * with the version remembered from the list; DELETE + If-Match). Activities are read-only (the server writes them).
 */
export function provideCrmHttp(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: CUSTOMERS, useFactory: () => new HttpRepository<Customer, CustomerDto>(inject(ApiClient), { path: '/customers', fromDto: customerFromDto, toDto: customerToBody, query: { status: 'all', sort: 'name' } }) },
    { provide: CONTACTS, useFactory: () => new HttpRepository<Contact, ContactDto>(inject(ApiClient), { path: '/contacts', fromDto: contactFromDto, toDto: contactToBody }) },
    { provide: ACTIVITIES, useFactory: () => new ActivitiesHttpRepository(inject(CrmApi)) },
  ]);
}
