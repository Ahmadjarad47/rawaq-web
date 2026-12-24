import { EtaSnapshot, estimateDelivery } from '../planning/eta-engine';
import { DEFAULT_PLANNING } from '../planning/planning-settings';
import { IsoDate, addWorkDays } from '../shared/dates';

/**
 * Order tracking (docs/modules/27-order-tracking.md): the public page a customer opens from a message or the lookup, and the office side (the link, its messages, the switches).
 * Pure types and rules only; the delivery estimate reuses the ETA engine of part 12 unchanged.
 */

export type TrackingState = 'active' | 'completed' | 'cancelled';
export type StepStatus = 'done' | 'current' | 'upcoming';
export type VisitKind = 'delivery' | 'installation';
export type VisitWindow = 'am' | 'pm';
export type PayState = 'unpaid' | 'partial' | 'paid';

export interface TrackingStep { stage: number; key: string; status: StepStatus; on: IsoDate | null }
export interface TrackingVisit { kind: VisitKind; date: IsoDate; window: VisitWindow; status: 'planned' | 'on-the-way'; teamName: string; teamNameEn: string | null }
export interface TrackingLine {
  productId: string; slug: string | null; nameAr: string; nameEn: string; type: string; family: string; color: string | null; width: number | null; height: number | null; qty: number;
}
export interface TrackingDoor { token: string; code: string; nameAr: string; nameEn: string }

/** what the page follows: a quote request still with sales (spec 27 addendum), or the order */
export type TrackingPhase = 'quote' | 'order';

/** `GET /public/track/{token}`: nothing private (no full name, no phone, no site, no prices). A `quote` page carries the quote number, stage -1 and the steps `received`, `review`, then the six stages */
export interface PublicTracking {
  /** absent from an older API: an order */
  phase?: TrackingPhase;
  orderNo: string;
  firstName: string;
  state: TrackingState;
  stage: number;
  stageKey: string;
  orderedOn: IsoDate;
  promisedOn: IsoDate;
  timeline: TrackingStep[];
  nextVisit: TrackingVisit | null;
  doorCount: number;
  lines: TrackingLine[];
  payment: { state: PayState; remaining: number } | null;
  doors: TrackingDoor[];
  reviewToken: string | null;
  company: { nameAr: string; nameEn: string };
  contact: { phone: string; whatsapp: string };
  updatedAt: string;
}

/** the office: `GET /orders/{id}/tracking` */
export interface TrackingMessage { id: string; templateCode: string; status: 'queued' | 'sent' | 'failed' | 'cancelled'; channel: string; queuedAt: string; sentAt: string | null; /** when a held e-mail leaves; until then it can be cancelled */ nextAttemptAt?: string | null; version?: number | string }
export interface OrderTracking { active: boolean; url: string | null; messages: TrackingMessage[]; version: string }
/** what the customer would get if the order moved to a stage now: `GET /orders/{id}/tracking/stage-message/{stage}` (sends nothing) */
export interface StageMessagePreview {
  stage: number; status: 'ready' | 'none' | 'duplicate' | 'cancelled' | 'link-off' | 'template-inactive' | 'no-recipient' | 'too-long'; sendByDefault: boolean;
  channel: string | null; toEmail: string | null; subject: string | null; body: string | null; html: string | null; holdMinutes: number;
}
export interface TrackingSendResult { messageId: string; channel: string; waLink: string | null; duplicate: boolean }

/** `setup/tracking`: the automatic customer messages and whether the page shows the remaining amount */
export interface TrackingSettings { msgCreated: boolean; msgProduction: boolean; msgQuality: boolean; msgReady: boolean; msgDelivered: boolean; msgScheduled: boolean; msgInstalled: boolean; showBalance: boolean }
export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = { msgCreated: true, msgProduction: true, msgQuality: true, msgReady: true, msgDelivered: true, msgScheduled: true, msgInstalled: true, showBalance: true };

/** the stage index of "ready", "delivered" and "installed" */
export const READY = 3;
export const DELIVERED = 4;
export const INSTALLED = 5;

/** R10: the order number as typed, cleaned like the server does (spaces out, upper case, `ORD-` added); null when it is not `ORD-YYYY-NNNNN` */
export const normalizeOrderNo = (typed: string | null | undefined): string | null => {
  let no = (typed ?? '').replace(/\s+/g, '').toUpperCase();
  if (!no.startsWith('ORD-')) no = 'ORD-' + no;
  return /^ORD-\d{4}-\d{5,}$/.test(no) ? no : null;
};

/** spec 27 addendum: a quote number as typed (`Q-0002`, `q 0002`, `Q0002`), cleaned like the server does to `Q-NNNN`; null when it is not one */
export const normalizeQuoteNo = (typed: string | null | undefined): string | null => {
  const m = /^Q-?(\d{4,})$/.exec((typed ?? '').replace(/\s+/g, '').toUpperCase());
  return m ? 'Q-' + m[1] : null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** R10: what is wrong with a lookup form (`orderNo`, `phone`, `email` — the same rule names the API answers in `failedRules`); the number may be an order's or a quote's */
export const lookupProblems = (orderNo: string, phone: string, email: string): LookupProblem[] => {
  const out: LookupProblem[] = [];
  if (!normalizeQuoteNo(orderNo) && !normalizeOrderNo(orderNo)) out.push('orderNo');
  if ((phone.match(/\d/g) ?? []).length < 8) out.push('phone');
  if (!EMAIL_RE.test(email.trim())) out.push('email');
  return out;
};

export type LookupProblem = 'orderNo' | 'phone' | 'email';

export type EtaKind = 'none' | 'confirmed' | 'estimate';
export interface TrackingEta { kind: EtaKind; date: IsoDate | null }

const later = (a: IsoDate, b: IsoDate): IsoDate => (a > b ? a : b);

/**
 * Spec 27 section 6.2: the expected delivery day of the page.
 * Delivered, installed or cancelled → none. A booked delivery → its day (confirmed). Ready → today + the delivery days (big orders take the big-order days).
 * Earlier stages → the part 12 engine per line, without the steps already behind (production started: no materials or queue wait; in quality: no production either); the latest line wins.
 * The shown day is never before the promised day (we do not promise earlier than agreed).
 */
export const trackingEta = (t: PublicTracking, snap: EtaSnapshot): TrackingEta => {
  if (t.state === 'cancelled' || t.stage >= DELIVERED) return { kind: 'none', date: null };
  if (t.nextVisit?.kind === 'delivery') return { kind: 'confirmed', date: t.nextVisit.date };
  const pl = snap.planning ?? DEFAULT_PLANNING;
  let date: IsoDate;
  if (t.stage === READY) {
    const days = t.doorCount > pl.bigOrderDoors ? pl.bigOrderDeliveryDays : pl.deliveryDays;
    date = addWorkDays(snap.today, days, snap.workingDays);
  } else {
    const skip = new Set(t.stage >= 1 ? ['eta.step.materials', 'eta.step.queue', ...(t.stage >= 2 ? ['eta.step.production'] : [])] : []);
    date = snap.today;
    for (const l of t.lines) {
      const r = estimateDelivery({ type: l.type, family: l.family, color: l.color ?? '', qty: l.qty, widthCm: l.width ?? undefined, heightCm: l.height ?? undefined, modelId: l.productId }, snap);
      const days = r.breakdown.filter((b) => !skip.has(b.label)).reduce((s, b) => s + b.days, 0);
      date = later(date, addWorkDays(snap.today, days, snap.workingDays));
    }
  }
  return { kind: 'estimate', date: later(date, t.promisedOn) };
};

/** the wa.me link of the company WhatsApp number (digits only) */
export const whatsappLink = (digits: string): string => `https://wa.me/${digits.replace(/\D/g, '')}`;
