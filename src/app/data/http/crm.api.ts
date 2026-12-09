import { Injectable, inject } from '@angular/core';
import { Activity } from '../../domain/activity/activity';
import { CustomerTotals } from '../../domain/customers/customer';
import { Repository } from '../ports/repository';
import { ApiClient } from './api-client';
import { DocumentService } from './document.service';
import { CursorPage } from './http-repository';
import { ActivityDto, CustomerOptionDto, CustomerStatsDto, activityFromDto, totalsFromDto } from './crm.mapper';

/** customers/contacts/activities endpoints that are not plain CRUD (docs/modules/04-crm.md) */
@Injectable({ providedIn: 'root' })
export class CrmApi {
  private readonly api = inject(ApiClient);
  private readonly docs = inject(DocumentService);

  async customerStats(id: string): Promise<CustomerTotals> { return totalsFromDto(await this.api.get<CustomerStatsDto>(`/customers/${id}/stats`)); }
  customerOptions(q = '', limit = 20, includeId?: string): Promise<CustomerOptionDto[]> {
    return this.api.get<CustomerOptionDto[]>('/customers/options', { q: q || undefined, limit, includeId });
  }
  /** CSV text (UTF-8 with BOM) of the contacts that match `q` */
  contactsCsv(q?: string): Promise<string> { return this.api.getText('/contacts/export', { q }); }
  customersCsv(f: { q?: string; type?: string; status?: string } = {}): Promise<string> { return this.api.getText('/customers/export', f); }
  /** the styled Excel (`format=xlsx`) of the same lists; resolves the saved file name */
  contactsXlsx(q?: string): Promise<string> { return this.docs.download('/contacts/export', { q, format: 'xlsx' }, 'contacts.xlsx'); }
  customersXlsx(f: { q?: string; type?: string; status?: string } = {}): Promise<string> { return this.docs.download('/customers/export', { ...f, format: 'xlsx' }, 'customers.xlsx'); }

  /** one activity (live events announce an id) */
  async activity(id: string): Promise<Activity> { return activityFromDto(await this.api.get<ActivityDto>(`/activities/${id}`)); }

  /** newest activities first (the dashboard shows a handful) */
  async activities(limit = 30, kind?: string): Promise<Activity[]> {
    const r = await this.api.get<CursorPage<ActivityDto>>('/activities', { limit, kind });
    return r.items.map(activityFromDto);
  }
}

/** Activities are written by the server: read-only repository that fetches the latest page (no client-side cap, no deletes) */
export class ActivitiesHttpRepository implements Repository<Activity> {
  constructor(private readonly crm: CrmApi, private readonly limit = 30) {}
  list(): Promise<Activity[]> { return this.crm.activities(this.limit); }
  async get(id: string): Promise<Activity | undefined> { return (await this.list()).find((a) => a.id === id); }
  async save(e: Activity): Promise<Activity> { return e; }
  async remove(): Promise<void> { /* the server owns the log (retention job) */ }
  async replaceAll(): Promise<void> { /* no-op */ }
}
