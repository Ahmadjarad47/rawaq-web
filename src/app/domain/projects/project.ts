import { IsoDate } from '../shared/dates';

/** contract project (docs/modules/20-projects.md): a big job of a contractor made of several orders, one per phase / floor */
export type ProjectStatus = 'active' | 'handed_over' | 'closed';
export const PROJECT_STATUSES: ProjectStatus[] = ['active', 'handed_over', 'closed'];

/** an order of the project (a phase) as the project page lists it */
export interface ProjectOrder { id: string; no: string; phase?: string; stage: number; status: string; total: number; paid: number; due: number; invoiceNo?: string }
/** the retention of a project (R10 to R12): `held` is what is held now (zero once released), `dueOn` is null until the handover */
export interface ProjectRetention { percent: number; months: number; held: number; dueOn?: IsoDate; releasedOn?: IsoDate; releasedAmount?: number }

export interface Project {
  id: string; no: string; name: string; customerId: string; customerName: string; site: string; status: ProjectStatus;
  ordersCount: number; total: number; invoiced: number; paid: number; due: number;
  /** what the retention holds now (the list row and the detail both carry it) */
  retentionHeld: number;
  expectedHandover?: IsoDate;
  /** concurrency token (ETag) for If-Match */
  version: string;
  /* the detail only */
  notes?: string; handedOverOn?: IsoDate; retention?: ProjectRetention; orders?: ProjectOrder[];
}

/** what a create / edit sends; the retention percent and months may be left out (the customer's default / 12 months) */
export interface ProjectDraft {
  customerId: string; name: string; site: string; retentionPercent?: number | null; retentionMonths?: number | null; expectedHandover?: IsoDate | null; notes?: string;
}
export type ProjectDraftError = 'customer' | 'name' | 'site' | 'retention' | 'months' | 'notes';

export const MAX_RETENTION_PERCENT = 20;
export const MAX_RETENTION_MONTHS = 36;

/** R1: the same rules the server applies, so the form says what is wrong before the request */
export const validateProjectDraft = (d: ProjectDraft): ProjectDraftError[] => {
  const e: ProjectDraftError[] = [];
  if (!d.customerId) e.push('customer');
  const name = d.name.trim().length, site = d.site.trim().length;
  if (name < 2 || name > 120) e.push('name');
  if (site < 2 || site > 200) e.push('site');
  if (d.retentionPercent != null && (!(d.retentionPercent >= 0) || d.retentionPercent > MAX_RETENTION_PERCENT || Math.round(d.retentionPercent * 100) / 100 !== d.retentionPercent)) e.push('retention');
  if (d.retentionMonths != null && (!Number.isInteger(d.retentionMonths) || d.retentionMonths < 0 || d.retentionMonths > MAX_RETENTION_MONTHS)) e.push('months');
  if ((d.notes?.trim().length ?? 0) > 500) e.push('notes');
  return e;
};

/** R10: the retention held on an invoiced total, to three decimals */
export const retentionOf = (percent: number, invoiced: number): number => Math.round((percent / 100) * invoiced * 1000) / 1000;

/** R11: the handover date plus the retention months (clamped to the end of a shorter month), an ISO date */
export const retentionDueOn = (handedOverOn: IsoDate, months: number): IsoDate => {
  const [y, m, d] = handedOverOn.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
};

/* the actions the page offers (the server decides again; these only hide buttons that can never work) */
export const canHandover = (p: Pick<Project, 'status'>): boolean => p.status === 'active';
export const canRelease = (p: Pick<Project, 'status' | 'retention'>): boolean => p.status === 'handed_over' && !p.retention?.releasedOn;
export const canClose = (p: Pick<Project, 'status'>): boolean => p.status === 'handed_over';
export const canReopen = (p: Pick<Project, 'status'>): boolean => p.status === 'closed';
/** the retention is due on or before `now` (releasing it earlier needs the explicit `early`) */
export const isRetentionDue = (p: Pick<Project, 'retention'>, now: IsoDate): boolean => !!p.retention?.dueOn && p.retention.dueOn <= now;

/** the list header: how many are active and what the projects hold */
export interface ProjectKpis { active: number; invoiced: number; retentionHeld: number; due: number }
export const projectKpis = (list: Project[]): ProjectKpis => ({
  active: list.filter((p) => p.status === 'active').length,
  invoiced: list.reduce((s, p) => s + p.invoiced, 0),
  retentionHeld: list.reduce((s, p) => s + p.retentionHeld, 0),
  due: list.reduce((s, p) => s + p.due, 0),
});

/* ---------- contractor terms, prices and statement ---------- */
export type PriceSource = 'fixed' | 'discount' | 'catalog';
export interface ContractorTerms { discountPercent: number; defaultRetentionPercent: number; paymentTermsDays: number; notes?: string; version: string }
export interface ContractorPrice { productId: string; productName: string; productNameEn: string; defaultWidth: number; defaultHeight: number; catalogPrice: number; unitPrice: number }
/** the difference of a fixed price from the catalogue price, in percent (negative = cheaper), one decimal */
export const priceDiffPercent = (catalog: number, unit: number): number => (catalog > 0 ? Math.round(((unit - catalog) / catalog) * 1000) / 10 : 0);
/** the price suggested for an order line and where it came from; the discount percent is worked out against the catalogue price */
export interface PriceHint { source: PriceSource; basePrice: number; unitPrice: number; discountPercent?: number }

export type StatementKind = 'invoice' | 'payment' | 'retention_release';
export interface StatementRow { date: IsoDate; kind: StatementKind; ref: string; orderNo?: string; projectNo?: string; phase?: string; debit: number; credit: number; balance: number }
export interface StatementUninvoiced { orderNo: string; orderDate: IsoDate; projectNo?: string; phase?: string; total: number; paid: number }
export interface Statement {
  customer: { id: string; name: string; type: string; phone?: string; paymentTermsDays: number };
  project?: { id: string; no: string; name: string; site: string; status: ProjectStatus; retentionPercent: number };
  from: IsoDate; to: IsoDate; opening: number; rows: StatementRow[]; uninvoiced: StatementUninvoiced[];
  summary: { invoiced: number; paid: number; retentionHeld: number; dueNow: number; closing: number };
}
