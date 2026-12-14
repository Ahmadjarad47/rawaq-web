import { IsoDate } from '../shared/dates';

/**
 * The technician app (docs/modules/17-technician-app.md): the shapes of `/api/v1/tech/*` as the screens use them, and the small rules the phone repeats while it is offline
 * (the job status graph of part 08, the agenda sections). Pure, no Angular.
 */
export type TechJobStatus = 'planned' | 'on-the-way' | 'done' | 'failed';
export type TechVisitStatus = 'scheduled' | 'done';
export type TechKind = 'delivery' | 'installation' | 'service';
export type TechWindow = 'am' | 'pm';

export interface TechTeam { id: string; name: string; nameEn?: string | null; kind: 'delivery' | 'installation'; members: string[] }

export interface TechMe {
  id: string;
  name: string;
  nameEn?: string | null;
  email: string;
  today: IsoDate;
  teams: TechTeam[];
  can: { editJobs: boolean; viewVisits: boolean; editVisits: boolean };
  signature: { delivery: boolean; installation: boolean };
}

export interface AgendaItem {
  type: 'job' | 'visit';
  id: string;
  kind: TechKind;
  status: TechJobStatus | TechVisitStatus;
  date: IsoDate;
  window: TechWindow;
  teamId: string;
  teamName: string;
  teamNameEn?: string | null;
  orderId: string;
  orderNo: string;
  ticketNo?: string | null;
  doorCode?: string | null;
  customerName: string;
  phone?: string | null;
  address: string;
  doors?: number | null;
  notes?: string | null;
  version: string;
}

export interface Agenda { date: IsoDate; from: IsoDate; to: IsoDate; today: AgendaItem[]; upcoming: AgendaItem[]; recent: AgendaItem[] }

export interface FieldNote { id: string; text: string; authorName: string; createdAt: string; mine: boolean }

export interface TechCustomer { name: string; phone?: string | null; whatsappUrl?: string | null }
export interface TechSignature { name: string; signedAt: string }

export interface TechDoor { lineNo: number; product: string; productEn?: string | null; color?: string | null; colorEn?: string | null; size?: string | null; qty: number; unitCodes: string[] }

export interface TechJob {
  id: string;
  orderId: string;
  orderNo: string;
  kind: 'delivery' | 'installation';
  status: TechJobStatus;
  date: IsoDate;
  window: TechWindow;
  address: string;
  mapUrl?: string | null;
  notes?: string | null;
  orderNotes?: string | null;
  completedAt?: string | null;
  version: string;
  team: TechTeam | { id: string; name: string; nameEn?: string | null; members: string[] };
  customer: TechCustomer;
  doors: TechDoor[];
  doorCount: number;
  photos: number;
  signatureRequired: boolean;
  signature: TechSignature | null;
  allowedStatuses: TechJobStatus[];
  fieldNotes: FieldNote[];
}

export interface TechVisitDoor { code: string; product: string; productEn?: string | null; color?: string | null; colorEn?: string | null; size?: string | null; installedOn?: IsoDate | null; warrantyEndsOn?: IsoDate | null }

export interface TechVisit {
  id: string;
  no: string;
  status: TechVisitStatus;
  date: IsoDate;
  window: TechWindow;
  address: string;
  mapUrl?: string | null;
  description: string;
  inWarranty: boolean;
  chargeAmount?: number | null;
  resolutionNote?: string | null;
  doneAt?: string | null;
  version: string;
  orderId: string;
  orderNo: string;
  team: { id: string; name: string; nameEn?: string | null; members: string[] };
  customer: TechCustomer;
  door: TechVisitDoor | null;
  photos: number;
  signature: TechSignature | null;
  canComplete: boolean;
  fieldNotes: FieldNote[];
}

/** part 08 R17: planned and on-the-way swap, either ends done or failed, a failed job is planned again, done is final */
export const JOB_TRANSITIONS: Readonly<Record<TechJobStatus, readonly TechJobStatus[]>> = {
  planned: ['on-the-way', 'done', 'failed'],
  'on-the-way': ['planned', 'done', 'failed'],
  failed: ['planned'],
  done: [],
};

export const allowedFrom = (status: TechJobStatus): TechJobStatus[] => [...JOB_TRANSITIONS[status]];

/** the job as the phone shows it right after a status move it queued (the server answers the same when the move replays) */
export const withStatus = (job: TechJob, status: TechJobStatus, now = new Date().toISOString()): TechJob => ({
  ...job, status, allowedStatuses: allowedFrom(status), completedAt: status === 'done' ? now : null,
});

/** a note the phone wrote and has not sent yet (shown first, marked pending) */
export const localNote = (id: string, text: string, authorName: string, now = new Date().toISOString()): FieldNote => ({ id, text: text.trim(), authorName, createdAt: now, mine: true });

/** R7 of the spec: 1..500 characters after trimming */
export const NOTE_MAX = 500;
export const noteValid = (text: string): boolean => text.trim().length > 0 && text.trim().length <= NOTE_MAX;

/** spec 19 R13: a done visit needs a resolution note of 3..500 characters */
export const RESOLUTION_MIN = 3;
export const RESOLUTION_MAX = 500;
export const resolutionValid = (text: string): boolean => text.trim().length >= RESOLUTION_MIN && text.trim().length <= RESOLUTION_MAX;

/** "done" needs the customer's signature first when the settings ask for it (spec 15 R14); `pendingSignature` = one is waiting in the outbox */
export const needsSignature = (job: Pick<TechJob, 'signatureRequired' | 'signature'>, pendingSignature: boolean): boolean =>
  job.signatureRequired && !job.signature && !pendingSignature;

/** the `tel:` link of a phone (digits and a leading +) */
export const telUrl = (phone: string | null | undefined): string | null => {
  const p = (phone ?? '').replace(/[^\d+]/g, '');
  return p ? 'tel:' + p : null;
};

/** a map link when the server sent none (older cache): Google Maps search on the address */
export const mapUrlOf = (address: string | null | undefined, given?: string | null): string | null =>
  given || (address?.trim() ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(address.trim()) : null);

/** the colour tag of a status for the pills (ok / info / warn / bad / neutral) */
export const statusTone = (status: string): 'ok' | 'info' | 'warn' | 'bad' | 'neutral' =>
  status === 'done' ? 'ok' : status === 'on-the-way' ? 'info' : status === 'failed' ? 'bad' : status === 'planned' || status === 'scheduled' ? 'warn' : 'neutral';

/** an item of the agenda with the job the phone changed offline: the status and version the cache holds now */
export const patchAgenda = (agenda: Agenda, id: string, patch: Partial<AgendaItem>): Agenda => {
  const fix = (list: AgendaItem[]): AgendaItem[] => list.map((i) => (i.id === id ? { ...i, ...patch } : i));
  return { ...agenda, today: fix(agenda.today), upcoming: fix(agenda.upcoming), recent: fix(agenda.recent) };
};

/** every item of the agenda once (today, then upcoming, then recent) */
export const agendaItems = (a: Agenda): AgendaItem[] => [...a.today, ...a.upcoming, ...a.recent];

/* ---------- the payloads of the outbox entries (section 6) ---------- */

export interface JobStatusPayload { jobId: string; status: TechJobStatus }
export interface NotePayload { ownerId: string; text: string; authorName: string }
export interface VisitDonePayload { visitId: string; resolutionNote: string; chargeAmount: number | null }
export interface PhotoPayload { ownerType: 'job' | 'service-ticket'; ownerId: string; blob: Blob; name: string }
export interface SignaturePayload { ownerType: 'job' | 'service-ticket'; ownerId: string; signerName: string; png: string }

/** the queue entries the screens care about, as the overlay reads them */
export interface PendingWrite { id: string; kind: string; payload: unknown; state: string }

export const jobTarget = (id: string): string => 'job:' + id;
export const visitTarget = (id: string): string => 'visit:' + id;
export const surveyTargetOf = (id: string): string => 'survey:' + id;

/**
 * The job as the phone should show it: what the server (or the cache) has, with the writes still waiting in the queue laid on top (a status moved offline, notes and a signature
 * not sent yet), so a refresh before the queue is replayed does not undo what the technician just did.
 */
export function overlayJob(job: TechJob, pending: readonly PendingWrite[], now = new Date().toISOString()): TechJob {
  let out: TechJob = job;
  const notes: FieldNote[] = [];
  for (const w of pending) {
    if (w.kind === 'job-status' && w.state === 'pending') out = withStatus(out, (w.payload as JobStatusPayload).status, now);
    if (w.kind === 'job-note') { const p = w.payload as NotePayload; notes.unshift(localNote(w.id, p.text, p.authorName, now)); }
    if (w.kind === 'signature' && !out.signature) out = { ...out, signature: { name: (w.payload as SignaturePayload).signerName, signedAt: now } };
    if (w.kind === 'photo') out = { ...out, photos: out.photos + 1 };
  }
  const known = new Set(out.fieldNotes.map((n) => n.id));
  return notes.length ? { ...out, fieldNotes: [...notes.filter((n) => !known.has(n.id)), ...out.fieldNotes] } : out;
}

/** the same for a visit: done with its resolution, notes and a signature waiting in the queue */
export function overlayVisit(visit: TechVisit, pending: readonly PendingWrite[], now = new Date().toISOString()): TechVisit {
  let out: TechVisit = visit;
  const notes: FieldNote[] = [];
  for (const w of pending) {
    if (w.kind === 'visit-done' && w.state === 'pending') {
      const p = w.payload as VisitDonePayload;
      out = { ...out, status: 'done', canComplete: false, resolutionNote: p.resolutionNote, chargeAmount: p.chargeAmount, doneAt: now };
    }
    if (w.kind === 'visit-note') { const p = w.payload as NotePayload; notes.unshift(localNote(w.id, p.text, p.authorName, now)); }
    if (w.kind === 'signature' && !out.signature) out = { ...out, signature: { name: (w.payload as SignaturePayload).signerName, signedAt: now } };
    if (w.kind === 'photo') out = { ...out, photos: out.photos + 1 };
  }
  const known = new Set(out.fieldNotes.map((n) => n.id));
  return notes.length ? { ...out, fieldNotes: [...notes.filter((n) => !known.has(n.id)), ...out.fieldNotes] } : out;
}

/** a queued write as the agenda reads it (an outbox entry) */
export interface QueuedWrite { kind: string; target: string; payload: unknown; state: string }

/**
 * The agenda as the phone shows it: the status moves and visit completions still waiting in the queue are laid over the items (spec 17 section 6.2), so the list agrees with the
 * job screen before the queue is replayed.
 */
export function agendaWithPending(a: Agenda, queued: readonly QueuedWrite[]): Agenda {
  let out = a;
  for (const w of queued) {
    if (w.state !== 'pending') continue;
    if (w.kind === 'job-status') { const p = w.payload as JobStatusPayload; out = patchAgenda(out, p.jobId, { status: p.status }); }
    if (w.kind === 'visit-done') { const p = w.payload as VisitDonePayload; out = patchAgenda(out, p.visitId, { status: 'done' }); }
  }
  return out;
}

export type AgendaSectionKey = 'today' | 'upcoming' | 'recent';
export interface AgendaSection { key: AgendaSectionKey; items: AgendaItem[] }

/** today always (an empty today says "no work today"), then the upcoming and the recent ones when there are any (spec 17 R3) */
export const agendaSections = (a: Agenda): AgendaSection[] => [
  { key: 'today' as const, items: a.today },
  ...(a.upcoming.length ? [{ key: 'upcoming' as const, items: a.upcoming }] : []),
  ...(a.recent.length ? [{ key: 'recent' as const, items: a.recent }] : []),
];

/** the queued writes of one record (`job:<id>`) that are not sent yet */
export const pendingFor = (queued: readonly QueuedWrite[], target: string): number => queued.filter((w) => w.target === target).length;
