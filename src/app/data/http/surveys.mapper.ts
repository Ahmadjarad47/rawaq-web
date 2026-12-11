import { Survey, SurveyCounts, SurveyDraft, SurveyOpening, SurveyQuoteRef, SurveyRow, SurveyStatus } from '../../domain/surveys/survey';

/** wire shapes of the site survey module (docs/modules/21-site-survey.md); camelCase JSON, kebab-case statuses and directions (the same texts the domain uses) */
export interface SurveyOpeningDto {
  id: string; clientId?: string | null; position: number; label: string; width: number; height: number; wallDepth?: number | null; direction: SurveyOpening['direction'];
  productId?: string | null; productName?: string | null; productNameEn?: string | null; color?: string | null; accessoryCodes?: string[] | null; qty: number; notes?: string | null; outOfRange: boolean;
}
export interface SurveyListDto {
  id: string; no: string; contactName: string; phone: string; address: string; visitDate: string; teamName?: string | null; surveyor?: string | null; status: SurveyStatus;
  openingsCount: number; doorCount: number; quotes: SurveyQuoteRef[]; version: number | string;
}
export interface SurveyDto extends Omit<SurveyListDto, 'teamName'> {
  clientId?: string | null; customerId?: string | null; quoteId?: string | null; quoteNo?: string | null; city?: string | null; teamId?: string | null; teamName?: string | null;
  notes?: string | null; openings: SurveyOpeningDto[];
}
export type SurveyCountsDto = SurveyCounts;
export interface ConvertedQuoteDto { id: string; no: string; total: number; lines: number }
export interface ConvertSurveyDto { survey: SurveyDto; quotes: ConvertedQuoteDto[] }
export interface ConvertedSurvey { survey: Survey; quotes: ConvertedQuoteDto[] }

export const openingFromDto = (d: SurveyOpeningDto): SurveyOpening => ({
  id: d.id, clientId: d.clientId || d.id, label: d.label, width: d.width, height: d.height, wallDepth: d.wallDepth ?? null, direction: d.direction, productId: d.productId ?? null,
  color: d.color ?? null, accessoryCodes: d.accessoryCodes ?? null, qty: d.qty, notes: d.notes ?? null, outOfRange: d.outOfRange, productName: d.productName ?? null, productNameEn: d.productNameEn ?? null,
});

export const surveyRowFromDto = (d: SurveyListDto): SurveyRow => ({
  id: d.id, no: d.no, contactName: d.contactName, phone: d.phone, address: d.address, visitDate: d.visitDate, teamName: d.teamName ?? null, surveyor: d.surveyor ?? null, status: d.status,
  openingsCount: d.openingsCount, doorCount: d.doorCount, quotes: d.quotes ?? [], version: String(d.version),
});

/** the detail; `etag` (the response header) wins over the body's version when present */
export const surveyFromDto = (d: SurveyDto, etag?: string | null): Survey => ({
  id: d.id, clientId: d.clientId ?? null, no: d.no, customerId: d.customerId ?? null, quoteId: d.quoteId ?? null, quoteNo: d.quoteNo ?? null, contactName: d.contactName, phone: d.phone,
  address: d.address, city: d.city ?? null, visitDate: d.visitDate, teamId: d.teamId ?? null, teamName: d.teamName ?? null, surveyor: d.surveyor ?? null, status: d.status, notes: d.notes ?? null,
  openings: (d.openings ?? []).map(openingFromDto), quotes: d.quotes ?? [], openingsCount: d.openingsCount, doorCount: d.doorCount, version: etag ?? String(d.version),
});

/** POST/PUT body: the header and every opening with its client id; `accessoryCodes` null (the defaults) is left out */
export function surveyBody(d: SurveyDraft): unknown {
  const blank = (s: string): string | null => (s.trim() ? s.trim() : null);
  return {
    clientId: d.clientId, customerId: d.customerId, quoteId: d.quoteId, contactName: blank(d.contactName), phone: blank(d.phone), address: d.address.trim(), city: blank(d.city),
    visitDate: d.visitDate, teamId: d.teamId, surveyor: blank(d.surveyor), notes: blank(d.notes),
    openings: d.openings.map((o) => ({
      clientId: o.clientId, label: o.label.trim(), width: o.width, height: o.height, wallDepth: o.wallDepth ?? null, direction: o.direction, productId: o.productId || null, color: o.color || null,
      ...(o.accessoryCodes ? { accessoryCodes: o.accessoryCodes } : {}), qty: o.qty, notes: o.notes?.trim() || null,
    })),
  };
}
