/** After-sales domain (part 19): door units, service tickets and the public door page. Pure TS, no Angular. Mirrors docs/modules/19-aftersales.md of the API. */

export const TICKET_STATUSES = ['open', 'scheduled', 'done', 'closed', 'cancelled'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type VisitWindow = 'am' | 'pm';
export type TicketSource = 'public' | 'staff';
/** the layouts of the QR sticker sheet: 24 labels on an A4 page, or one 100x60 mm label per page (thermal printer) */
export type StickerLayout = 'a4-24' | 'label-100x60';
export const STICKER_LAYOUTS: StickerLayout[] = ['a4-24', 'label-100x60'];

export const WARRANTY_MAX_MONTHS = 120;
export const MAINTENANCE_MAX_MONTHS = 60;

/** the settings section `aftersales` (setup.edit): the warranty of a door whose family has none, and the months between maintenance reminders (0 = off) */
export interface AftersalesSettings { warrantyDefaultMonths: number; maintenanceIntervalMonths: number }
export const DEFAULT_AFTERSALES: AftersalesSettings = { warrantyDefaultMonths: 12, maintenanceIntervalMonths: 12 };

/** one row of the door list */
export interface DoorUnitRow {
  id: string; code: string; orderId: string; orderNo: string; customerName: string; productName: string; productNameEn: string;
  installedOn: string; warrantyEndsOn: string; warrantyActive: boolean; nextMaintenanceOn: string | null; openTickets: number; active: boolean;
}
export interface DoorTicketRef { id: string; no: string; status: TicketStatus; inWarranty: boolean; createdAt: string }
/** one door unit with its public URL (the QR code carries it) and its latest tickets; `version` is the ETag */
export interface DoorUnit {
  id: string; code: string; orderId: string; orderNo: string; customerId: string; customerName: string; customerPhone: string | null;
  lineNo: number; unitNo: number; productId: string; productName: string; productNameEn: string; family: string; color: string | null; width: number | null; height: number | null;
  installedOn: string; installedByTeamId: string | null; installedByTeamName: string | null; warrantyMonths: number; warrantyEndsOn: string; warrantyActive: boolean; warrantyDaysLeft: number;
  nextMaintenanceOn: string | null; maintenanceCycles: number; active: boolean; inactiveReason: string | null; inactiveSince: string | null; publicUrl: string; tickets: DoorTicketRef[]; version: string;
}
/** R22: the reason a door is taken out of service (removed, replaced...) */
export const DOOR_REASON_MIN = 3;
export const DOOR_REASON_MAX = 200;
export const doorReasonOk = (reason: string): boolean => reason.trim().length >= DOOR_REASON_MIN && reason.trim().length <= DOOR_REASON_MAX;
/** what a correction sends (R16) */
export interface DoorCorrection { installedOn: string; warrantyMonths: number; nextMaintenanceOn: string | null }

export interface TicketRow {
  id: string; no: string; status: TicketStatus; orderId: string; orderNo: string; customerName: string; doorCode: string | null; contactName: string; contactPhone: string;
  visitDate: string | null; visitWindow: VisitWindow | null; teamName: string | null; inWarranty: boolean; createdAt: string;
}
export interface ServiceTicket {
  id: string; no: string; status: TicketStatus; source: TicketSource; orderId: string; orderNo: string; customerId: string; customerName: string; doorUnitId: string | null; doorCode: string | null;
  contactName: string; contactPhone: string; description: string; visitDate: string | null; visitWindow: VisitWindow | null; teamId: string | null; teamName: string | null;
  inWarranty: boolean; chargeAmount: number | null; resolutionNote: string | null; staffNote: string | null; doneAt: string | null; closedAt: string | null; createdAt: string; version: string;
}
/** the editable part of a ticket (R7, R10) */
export interface TicketEdit { contactName: string; contactPhone: string; description: string; inWarranty: boolean; chargeAmount: number | null; staffNote: string | null }
export interface TicketCounts { open: number; scheduled: number; done: number; closed: number; cancelled: number; all: number }
export const EMPTY_TICKET_COUNTS: TicketCounts = { open: 0, scheduled: 0, done: 0, closed: 0, cancelled: 0, all: 0 };

export const TICKET_NAME_MIN = 2;
export const TICKET_NAME_MAX = 80;
export const TICKET_DESC_MIN = 10;
export const TICKET_DESC_MAX = 1000;
export const TICKET_NOTE_MIN = 3;
export const TICKET_NOTE_MAX = 500;

/** R11: the status graph. Done, closed and cancelled are final. */
export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  if (from === 'open') return to === 'scheduled' || to === 'done' || to === 'closed' || to === 'cancelled';
  if (from === 'scheduled') return to === 'scheduled' || to === 'open' || to === 'done' || to === 'closed' || to === 'cancelled';
  return false;
}
export const isLive = (s: TicketStatus): boolean => s === 'open' || s === 'scheduled';
/** R13: a done or a closed ticket needs a note of 3 to 500 characters */
export const needsNote = (s: TicketStatus): boolean => s === 'done' || s === 'closed';
export const noteOk = (note: string): boolean => note.trim().length >= TICKET_NOTE_MIN && note.trim().length <= TICKET_NOTE_MAX;

/** R10: an amount above zero only on a ticket that is not in warranty; never negative, three decimals at most */
export function chargeProblem(inWarranty: boolean, amount: number | null): 'invalid' | 'inWarranty' | null {
  if (amount === null) return null;
  if (!Number.isFinite(amount) || amount < 0 || Math.round(amount * 1000) / 1000 !== amount) return 'invalid';
  return amount > 0 && inWarranty ? 'inWarranty' : null;
}

/** R7: the phone needs 7 digits at least (the customer phone rules) */
export const phoneOk = (phone: string): boolean => phone.replace(/\D/g, '').length >= 7 && phone.trim().length <= 30;
/** R7 rule names that fail; empty means the request is good (mirrors `ServiceTicket.Validate`) */
export function ticketProblems(name: string, phone: string, description: string): ('name' | 'phone' | 'description')[] {
  const out: ('name' | 'phone' | 'description')[] = [];
  if (name.trim().length < TICKET_NAME_MIN || name.trim().length > TICKET_NAME_MAX) out.push('name');
  if (!phoneOk(phone)) out.push('phone');
  if (description.trim().length < TICKET_DESC_MIN || description.trim().length > TICKET_DESC_MAX) out.push('description');
  return out;
}

/** whole days from `today` to `day` (both `YYYY-MM-DD`), negative when `day` is before `today` */
export function daysBetween(today: string, day: string): number {
  const a = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const b = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10));
  return Math.round((b - a) / 86_400_000);
}
/** the maintenance of a door is due when its next day is today or earlier */
export const maintenanceDue = (next: string | null, today: string): boolean => !!next && daysBetween(today, next) <= 0;

/** the unit codes of an order: `{orderNo}-{line}-{unit}` */
export const doorCode = (orderNo: string, line: number, unit: number): string => `${orderNo}-${line}-${unit}`;

/** the public door page (`GET /public/doors/{token}`): no price, no customer, no phone, no order number */
export interface PublicDoor {
  code: string;
  product: { nameAr: string; nameEn: string; family: string; slug: string | null };
  color: string | null; width: number | null; height: number | null; installedOn: string;
  warranty: { months: number; endsOn: string; active: boolean; daysLeft: number };
  nextMaintenanceOn: string | null;
  openTicket: { no: string; status: TicketStatus; visitDate: string | null; visitWindow: VisitWindow | null } | null;
  canRequest: boolean;
  /** R22: false when the door was removed or replaced (no maintenance day, no request) */
  active: boolean;
  contact: { phone: string; whatsapp: string };
}
/** the answer of a public service request: 201 a new ticket, 200 the live ticket of the door the request was added to */
export interface PublicRequestResult { ticketNo: string; existing: boolean }
