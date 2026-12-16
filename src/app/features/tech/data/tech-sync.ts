import { isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { ApiError } from '../../../data/http/api-client';
import { FilesApi } from '../../../data/http/files.api';
import { TechApi } from '../../../data/http/tech.api';
import { techStore } from '../../../data/tech/idb-kv';
import { Survey, SurveyDraft } from '../../../domain/surveys/survey';
import { Outbox, OutboxEntry, OutboxKind, ReplayError, ReplayResult, ReplaySummary } from '../../../domain/tech/outbox';
import {
  Agenda, FieldNote, JobStatusPayload, NotePayload, PhotoPayload, SignaturePayload, TechJob, TechVisit, VisitDonePayload, patchAgenda,
} from '../../../domain/tech/tech';
import { TechCache } from './tech-cache';

/** the payloads of the survey entries */
export interface SurveyCreatePayload { draft: SurveyDraft }
export interface SurveyUpdatePayload { surveyId: string | null; draft: SurveyDraft }
export interface SurveySubmitPayload { surveyId: string | null }

const REPLAY_EVERY_MS = 30_000;

const toReplayError = (e: unknown): ReplayError => {
  const a = ApiError.from(e);
  return { status: a.status, code: a.code, message: a.detail || a.title || a.message };
};

/**
 * The write queue of the technician app (spec 17 section 6): every write is queued (IndexedDB `outbox`) with its `Idempotency-Key`, the screen changes at once, and the queue is replayed
 * in order when the network is back (`online`), every 30 s, after each new write and on demand. A replay updates the read cache with what the server answered.
 */
@Injectable({ providedIn: 'root' })
export class TechSync {
  private readonly api = inject(TechApi);
  private readonly files = inject(FilesApi);
  private readonly cache = inject(TechCache);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly outbox = new Outbox(techStore('outbox'));
  readonly entries = signal<OutboxEntry[]>([]);
  readonly online = signal(this.browser && typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
  readonly syncing = signal(false);
  readonly lastSync = signal<string | null>(null);
  /** bumps after every replay that sent something: open screens re-read their record */
  readonly revision = signal(0);
  readonly pendingCount = computed(() => this.entries().filter((e) => e.state === 'pending').length);
  readonly problems = computed(() => this.entries().filter((e) => e.state !== 'pending'));

  private started = false;
  /** a write queued while a replay ran: replay again right after */
  private again = false;

  /** listens to the network and replays every 30 s (the tech shell calls it once) */
  start(destroy: DestroyRef): void {
    if (!this.browser || this.started) return;
    this.started = true;
    const up = (): void => { this.online.set(true); void this.run(); };
    const down = (): void => this.online.set(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const timer = setInterval(() => void this.run(), REPLAY_EVERY_MS);
    destroy.onDestroy(() => { window.removeEventListener('online', up); window.removeEventListener('offline', down); clearInterval(timer); this.started = false; });
    void this.refresh().then(() => this.run());
  }

  async refresh(): Promise<void> {
    try { this.entries.set(await this.outbox.list()); } catch { /* storage unavailable: nothing queued */ }
  }

  /** the entries of one record (`job:<id>`…) */
  forTarget(target: string): OutboxEntry[] { return this.entries().filter((e) => e.target === target); }

  async enqueue<P>(kind: OutboxKind, target: string, payload: P, version?: string | null, id = newKey()): Promise<OutboxEntry<P>> {
    const entry = await this.outbox.add({ id, kind, target, version, payload });
    await this.refresh();
    void this.run();
    return entry;
  }

  /** replays the queue now (no-op while offline or already running) */
  async run(): Promise<ReplaySummary | null> {
    if (this.halted) return null;
    if (this.syncing()) { this.again = true; return null; }
    if (!this.browser || !this.online()) return null;
    this.syncing.set(true);
    try {
      if (!(await this.outbox.list()).some((e) => e.state === 'pending')) return null;
      const summary = await this.outbox.replay((e) => this.execute(e));
      if (summary.stopped && typeof navigator !== 'undefined' && navigator.onLine === false) this.online.set(false);
      if (!summary.stopped) this.lastSync.set(new Date().toISOString());
      if (summary.sent || summary.conflicts || summary.rejected) this.revision.update((n) => n + 1);
      return summary;
    } finally {
      this.syncing.set(false);
      await this.refresh();
      const idle = this.idle;
      this.idle = null;
      idle?.();
      if (this.again) { this.again = false; void this.run(); }
    }
  }

  private halted = false;
  private idle: (() => void) | null = null;
  /** sign-out: no new replay starts, and this waits for the running one to finish, so nothing it writes lands after the queue is cleared */
  async halt(): Promise<void> {
    this.halted = true;
    this.again = false;
    if (this.syncing()) await new Promise<void>((r) => (this.idle = r));
  }
  /** the sign-out did not happen (no network): replays go on */
  resume(): void { this.halted = false; }

  /** "refresh and retry": reads the record again for its new version, then replays */
  async retry(e: OutboxEntry): Promise<void> {
    let version: string | null | undefined;
    try { version = await this.freshVersion(e); } catch (err) { if (ApiError.from(err).status === 0) return; }
    await this.outbox.retry(e.id, version);
    await this.refresh();
    await this.run();
  }

  /** "discard": drops the entry; the record is read again so the screen stops showing what was not sent */
  async discard(e: OutboxEntry): Promise<void> {
    await this.outbox.remove(e.id);
    try { await this.freshVersion(e); } catch { /* offline: the cache keeps the last server copy */ }
    await this.refresh();
    this.revision.update((n) => n + 1);
  }

  async clearAll(): Promise<void> {
    try { await this.outbox.list().then((all) => Promise.all(all.map((e) => this.outbox.remove(e.id)))); } catch { /* nothing */ }
    await this.refresh();
  }

  /* ---------- replay of one entry ---------- */

  private async execute(e: OutboxEntry): Promise<ReplayResult | void> {
    try {
      return await this.send(e);
    } catch (err) {
      throw toReplayError(err);
    }
  }

  private async send(e: OutboxEntry): Promise<ReplayResult | void> {
    switch (e.kind) {
      case 'job-status': {
        const p = e.payload as JobStatusPayload;
        const job = await this.api.jobStatus(p.jobId, p.status, e.version ?? '', e.id);
        await this.storeJob(job);
        return { version: job.version };
      }
      case 'job-note': {
        const p = e.payload as NotePayload;
        const note = await this.api.jobNote(p.ownerId, p.text, e.id);
        await this.cache.update<TechJob>('job:' + p.ownerId, (j) => ({ ...j, fieldNotes: [note, ...j.fieldNotes.filter((n) => n.id !== note.id)] }));
        return;
      }
      case 'visit-done': {
        const p = e.payload as VisitDonePayload;
        const visit = await this.api.visitDone(p.visitId, p.resolutionNote, p.chargeAmount, e.version ?? '', e.id);
        await this.storeVisit(visit);
        return { version: visit.version };
      }
      case 'visit-note': {
        const p = e.payload as NotePayload;
        const note: FieldNote = await this.api.visitNote(p.ownerId, p.text, e.id);
        await this.cache.update<TechVisit>('visit:' + p.ownerId, (v) => ({ ...v, fieldNotes: [note, ...v.fieldNotes.filter((n) => n.id !== note.id)] }));
        return;
      }
      case 'photo': {
        const p = e.payload as PhotoPayload;
        await this.files.upload({ type: p.ownerType, id: p.ownerId }, 'photo', p.blob, p.name);
        await this.cache.remove(`files:${p.ownerType}:${p.ownerId}`);
        return;
      }
      case 'signature': {
        const p = e.payload as SignaturePayload;
        await this.files.sign({ type: p.ownerType, id: p.ownerId }, p.signerName, 'customer', p.png);
        return;
      }
      case 'survey-create': {
        const p = e.payload as SurveyCreatePayload;
        const s = await this.api.createSurvey(p.draft);
        await this.storeSurvey(s);
        await this.cache.write('survey-client:' + p.draft.clientId, s.id);
        return { serverId: s.id, version: s.version };
      }
      case 'survey-update': {
        const p = e.payload as SurveyUpdatePayload;
        const s = await this.api.updateSurvey(p.surveyId ?? '', e.version ?? '', p.draft, e.id);
        await this.storeSurvey(s);
        return { version: s.version };
      }
      case 'survey-submit': {
        const p = e.payload as SurveySubmitPayload;
        const s = await this.api.submitSurvey(p.surveyId ?? '', e.version ?? '', e.id);
        await this.storeSurvey(s);
        return { version: s.version };
      }
    }
  }

  async storeJob(job: TechJob): Promise<void> {
    await this.cache.write('job:' + job.id, job);
    await this.cache.update<Agenda>('agenda', (a) => patchAgenda(a, job.id, { status: job.status, version: job.version }));
  }
  async storeVisit(visit: TechVisit): Promise<void> {
    await this.cache.write('visit:' + visit.id, visit);
    await this.cache.update<Agenda>('agenda', (a) => patchAgenda(a, visit.id, { status: visit.status, version: visit.version }));
  }
  async storeSurvey(s: Survey): Promise<void> { await this.cache.write('survey:' + s.id, s); }

  /** reads the record of an entry again (cache updated) and answers its version */
  private async freshVersion(e: OutboxEntry): Promise<string | null> {
    const [type, id] = [e.target.slice(0, e.target.indexOf(':')), e.target.slice(e.target.indexOf(':') + 1)];
    if (type === 'job') { const j = await this.api.job(id); await this.storeJob(j); return j.version; }
    if (type === 'visit') { const v = await this.api.visit(id); await this.storeVisit(v); return v.version; }
    if (type === 'survey' && (e.payload as { surveyId?: string | null }).surveyId) {
      const s = await this.api.survey((e.payload as { surveyId: string }).surveyId);
      await this.storeSurvey(s);
      return s.version;
    }
    return e.version ?? null;
  }
}

/** a new Idempotency-Key (uuid v4) */
export const newKey = (): string =>
  globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
