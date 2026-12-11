import {
  ContractorPrice, ContractorTerms, PriceHint, PriceSource, Project, ProjectDraft, ProjectOrder, ProjectRetention, ProjectStatus, Statement, StatementKind, StatementRow,
} from '../../domain/projects/project';
import { dateOf } from './crm.mapper';
import { enumFromApi, enumToApi } from './enum-map';

/** wire shapes of docs/modules/20-projects.md; camelCase JSON, statuses kebab-case (`handed-over`) */
export interface ProjectListDto {
  id: string; no: string; name: string; customerId: string; customerName: string; site: string; status: string; ordersCount: number;
  total: number; invoiced: number; paid: number; due: number; retentionHeld: number; expectedHandover?: string | null; version: number | string;
}
export interface ProjectOrderDto { id: string; no: string; phase?: string | null; stage: number; status: string; total: number; paid: number; due: number; invoiceNo?: string | null }
export interface ProjectRetentionDto { percent: number; months: number; held: number; dueOn?: string | null; releasedOn?: string | null; releasedAmount?: number | null }
export interface ProjectDto extends ProjectListDto {
  notes?: string | null; handedOverOn?: string | null; retention: ProjectRetentionDto; orders: ProjectOrderDto[]; createdAt?: string;
}
export interface ContractorTermsDto { discountPercent: number; defaultRetentionPercent: number; paymentTermsDays: number; notes?: string | null; version: number | string }
export interface ContractorPriceDto { productId: string; productName: string; productNameEn: string; defaultWidth: number; defaultHeight: number; catalogPrice: number; unitPrice: number }
export interface ContractorDto { terms: ContractorTermsDto | null; prices: ContractorPriceDto[] }
export interface PriceCheckLineDto { productId: string; basePrice: number; priceSource: PriceSource; unitPrice: number; accessoriesPerDoor: number; lineTotal: number }
export interface StatementRowDto { date: string; kind: string; ref: string; orderNo?: string | null; projectNo?: string | null; phase?: string | null; debit: number; credit: number; balance: number }
export interface StatementDto {
  customer: { id: string; name: string; type: string; phone?: string | null; paymentTermsDays: number };
  project?: { id: string; no: string; name: string; site: string; status: string; retentionPercent: number } | null;
  from: string; to: string; opening: number; rows: StatementRowDto[];
  uninvoiced: { orderNo: string; orderDate: string; projectNo?: string | null; phase?: string | null; total: number; paid: number }[];
  summary: { invoiced: number; paid: number; retentionHeld: number; dueNow: number; closing: number };
}

export const projectStatusToApi = (s: ProjectStatus | 'all'): string => enumToApi(s);
export const projectStatusFromApi = (s: string): ProjectStatus => enumFromApi<ProjectStatus>(s);

const retentionFromDto = (d: ProjectRetentionDto): ProjectRetention => {
  const r: ProjectRetention = { percent: d.percent, months: d.months, held: d.held };
  if (d.dueOn) r.dueOn = dateOf(d.dueOn);
  if (d.releasedOn) r.releasedOn = dateOf(d.releasedOn);
  if (d.releasedAmount != null) r.releasedAmount = d.releasedAmount;
  return r;
};
const projectOrderFromDto = (d: ProjectOrderDto): ProjectOrder => {
  const o: ProjectOrder = { id: d.id, no: d.no, stage: d.stage, status: enumFromApi<string>(d.status), total: d.total, paid: d.paid, due: d.due };
  if (d.phase) o.phase = d.phase;
  if (d.invoiceNo) o.invoiceNo = d.invoiceNo;
  return o;
};

/** list row or detail -> Project; `etag` (the header) wins over the body `version` */
export function projectFromDto(d: ProjectListDto | ProjectDto, etag?: string | null): Project {
  const full = d as ProjectDto;
  const p: Project = {
    id: d.id, no: d.no, name: d.name, customerId: d.customerId, customerName: d.customerName, site: d.site, status: projectStatusFromApi(d.status),
    ordersCount: d.ordersCount, total: d.total, invoiced: d.invoiced, paid: d.paid, due: d.due, retentionHeld: d.retentionHeld, version: etag ?? String(d.version),
  };
  if (d.expectedHandover) p.expectedHandover = dateOf(d.expectedHandover);
  if (full.notes) p.notes = full.notes;
  if (full.handedOverOn) p.handedOverOn = dateOf(full.handedOverOn);
  if (full.retention) p.retention = retentionFromDto(full.retention);
  if (full.orders) p.orders = full.orders.map(projectOrderFromDto);
  return p;
}

/** POST / PUT body: an empty retention percent / months is left out (the server takes the customer's default / keeps the current value) */
export function projectToBody(d: ProjectDraft): unknown {
  return {
    customerId: d.customerId, name: d.name.trim(), site: d.site.trim(), retentionPercent: d.retentionPercent ?? null, retentionMonths: d.retentionMonths ?? null,
    expectedHandover: d.expectedHandover || null, notes: d.notes?.trim() || null,
  };
}

export const termsFromDto = (d: ContractorTermsDto, etag?: string | null): ContractorTerms => {
  const t: ContractorTerms = { discountPercent: d.discountPercent, defaultRetentionPercent: d.defaultRetentionPercent, paymentTermsDays: d.paymentTermsDays, version: etag ?? String(d.version) };
  if (d.notes) t.notes = d.notes;
  return t;
};
export const priceFromDto = (d: ContractorPriceDto): ContractorPrice => ({ ...d });

/** a price check line -> the hint the order form shows; the discount percent is `1 - base / catalogue price` when the base came from the general discount */
export function priceHintFromDto(d: PriceCheckLineDto, catalogPrice: number): PriceHint {
  const h: PriceHint = { source: d.priceSource, basePrice: d.basePrice, unitPrice: d.unitPrice };
  if (d.priceSource === 'discount' && catalogPrice > 0) h.discountPercent = Math.round((1 - d.basePrice / catalogPrice) * 1000) / 10;
  return h;
}

export function statementFromDto(d: StatementDto): Statement {
  const row = (r: StatementRowDto): StatementRow => {
    const x: StatementRow = { date: dateOf(r.date), kind: enumFromApi<StatementKind>(r.kind), ref: r.ref, debit: r.debit, credit: r.credit, balance: r.balance };
    if (r.orderNo) x.orderNo = r.orderNo;
    if (r.projectNo) x.projectNo = r.projectNo;
    if (r.phase) x.phase = r.phase;
    return x;
  };
  const s: Statement = {
    customer: { id: d.customer.id, name: d.customer.name, type: d.customer.type, paymentTermsDays: d.customer.paymentTermsDays },
    from: dateOf(d.from), to: dateOf(d.to), opening: d.opening, rows: d.rows.map(row),
    uninvoiced: d.uninvoiced.map((u) => ({ orderNo: u.orderNo, orderDate: dateOf(u.orderDate), ...(u.projectNo ? { projectNo: u.projectNo } : {}), ...(u.phase ? { phase: u.phase } : {}), total: u.total, paid: u.paid })),
    summary: { ...d.summary },
  };
  if (d.customer.phone) s.customer.phone = d.customer.phone;
  if (d.project) s.project = { id: d.project.id, no: d.project.no, name: d.project.name, site: d.project.site, status: projectStatusFromApi(d.project.status), retentionPercent: d.project.retentionPercent };
  return s;
}
