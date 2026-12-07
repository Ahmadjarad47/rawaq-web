import { Activity } from '../../domain/activity/activity';
import { Contact } from '../../domain/contacts/contact';
import { Customer, CustomerTotals } from '../../domain/customers/customer';
import { activityKindFromApi } from './enum-map';

/** wire shapes of the CRM module (docs/modules/04-crm.md); camelCase JSON */
export interface CustomerDto {
  id: string; name: string; type: string; phone: string; email?: string | null; city?: string | null; status: 'active' | 'inactive';
  notes?: string | null; createdAt: string; version: number | string;
  /** list rows only (the detail has them on /customers/{id}/stats) */
  orders?: number; total?: number; paid?: number; outstanding?: number;
}
export interface CustomerStatsDto { orders: number; total: number; paid: number; outstanding: number }
export interface CustomerOptionDto { id: string; name: string; phone: string; status: 'active' | 'inactive' }
export interface ContactDto {
  id: string; name: string; phone: string; role?: string | null; company?: string | null; notes?: string | null; createdAt: string; version: number | string;
}
export interface ActivityDto { id: string; at: string; kind: string; text: string; textEn?: string | null; ref?: string | null; topic?: string | null; entityId?: string | null }

/** the SPA shows a date, not an instant */
export const dateOf = (iso: string): string => iso.slice(0, 10);

export const totalsFromDto = (d: CustomerStatsDto): CustomerTotals => ({ orders: d.orders, total: d.total, paid: d.paid, outstanding: d.outstanding });

export function customerFromDto(d: CustomerDto): Customer {
  const c: Customer = {
    id: d.id, name: d.name, type: d.type, phone: d.phone, email: d.email || undefined, city: d.city || undefined, status: d.status,
    notes: d.notes || undefined, createdAt: dateOf(d.createdAt),
  };
  if (d.orders !== undefined) c.stats = totalsFromDto({ orders: d.orders, total: d.total ?? 0, paid: d.paid ?? 0, outstanding: d.outstanding ?? 0 });
  return c;
}

/** POST / PUT body (full document; blank optional fields are sent as null so an edit can clear them) */
export function customerToBody(c: Customer): unknown {
  return { name: c.name.trim(), type: c.type, phone: c.phone.trim(), email: c.email?.trim() || null, city: c.city?.trim() || null, status: c.status, notes: c.notes?.trim() || null };
}

export function contactFromDto(d: ContactDto): Contact {
  return { id: d.id, name: d.name, phone: d.phone, role: d.role || undefined, company: d.company || undefined, notes: d.notes || undefined, createdAt: dateOf(d.createdAt) };
}
export function contactToBody(c: Contact): unknown {
  return { name: c.name.trim(), phone: c.phone.trim(), role: c.role?.trim() || null, company: c.company?.trim() || null, notes: c.notes?.trim() || null };
}

export function activityFromDto(d: ActivityDto): Activity {
  const a: Activity = { id: d.id, at: Date.parse(d.at), kind: activityKindFromApi(d.kind), text: d.text };
  if (d.textEn) a.textEn = d.textEn;
  if (d.ref) a.ref = d.ref;
  if (d.topic) a.topic = d.topic;
  if (d.entityId) a.entityId = d.entityId;
  return a;
}
