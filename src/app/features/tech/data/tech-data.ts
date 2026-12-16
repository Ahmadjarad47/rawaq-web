import { Injectable, inject, signal } from '@angular/core';
import { ApiClient, ApiError } from '../../../data/http/api-client';
import { PublicProductDto } from '../../../data/http/catalog.mapper';
import { FilesApi } from '../../../data/http/files.api';
import { TechApi } from '../../../data/http/tech.api';
import { Attachment } from '../../../domain/files/files';
import { Survey, SurveyDraft, SurveyRow } from '../../../domain/surveys/survey';
import {
  Agenda, AgendaItem, JobStatusPayload, NotePayload, PhotoPayload, SignaturePayload, TechJob, TechJobStatus, TechMe, TechVisit, VisitDonePayload, jobTarget, overlayJob,
  overlayVisit, surveyTargetOf, visitTarget,
} from '../../../domain/tech/tech';
import { TechCache } from './tech-cache';
import { SurveyCreatePayload, SurveySubmitPayload, SurveyUpdatePayload, TechSync } from './tech-sync';

/** what a screen shows: the value (or null), when it was read, whether it came from the network now, and the error when there is nothing to show */
export interface Loaded<T> { value: T | null; at: string | null; fresh: boolean; error: ApiError | null }

const offline = (e: unknown): boolean => ApiError.from(e).status === 0;

/** a survey of the phone: one the server has, or one made offline still waiting in the queue (`local`, its id is the client id) */
export interface TechSurveyRow extends SurveyRow { local?: boolean; pending?: boolean }

/**
 * The reads and writes of the technician app. Reads go to the network first and fall back to the cache (IndexedDB) when there is no network; every write is queued in the outbox
 * (`TechSync`) and shown at once (the queued writes are laid over what the server or the cache has).
 */
@Injectable({ providedIn: 'root' })
export class TechData {
  private readonly api = inject(TechApi);
  private readonly client = inject(ApiClient);
  private readonly filesApi = inject(FilesApi);
  private readonly cache = inject(TechCache);
  readonly sync = inject(TechSync);

  /** who is signed in (from the network or, offline, the cache) */
  readonly me = signal<TechMe | null>(null);

  private async load<T>(key: string, fetch: () => Promise<T>): Promise<Loaded<T>> {
    try {
      const value = await fetch();
      const at = new Date().toISOString();
      await this.cache.write(key, value, at);
      return { value, at, fresh: true, error: null };
    } catch (e) {
      const err = ApiError.from(e);
      if (err.status === 0 || err.status >= 500 || err.status === 401) {
        const hit = await this.cache.read<T>(key);
        if (hit) return { value: hit.value, at: hit.at, fresh: false, error: null };
      }
      if (err.status === 404 || err.status === 403) await this.cache.remove(key);
      return { value: null, at: null, fresh: false, error: err };
    }
  }

  async loadMe(): Promise<Loaded<TechMe>> {
    const r = await this.load('me', () => this.api.me());
    if (r.value) this.me.set(r.value);
    return r;
  }
  /** the identity kept from the last online visit: the guard lets the app open offline with it */
  async cachedMe(): Promise<TechMe | null> { return (await this.cache.read<TechMe>('me'))?.value ?? null; }

  async agenda(): Promise<Loaded<Agenda>> {
    const r = await this.load('agenda', () => this.api.agenda());
    if (r.fresh && r.value) void this.prefetch(r.value.today);
    return r;
  }
  /** section 6.1: the details of today's jobs and visits are stored as soon as the agenda is read */
  private async prefetch(items: AgendaItem[]): Promise<void> {
    for (const i of items) {
      try {
        if (i.type === 'job') await this.sync.storeJob(await this.api.job(i.id));
        else await this.sync.storeVisit(await this.api.visit(i.id));
      } catch (e) { if (offline(e)) return; }
    }
  }

  async job(id: string): Promise<Loaded<TechJob>> {
    const r = await this.load('job:' + id, () => this.api.job(id));
    return r.value ? { ...r, value: overlayJob(r.value, this.sync.forTarget(jobTarget(id))) } : r;
  }
  async visit(id: string): Promise<Loaded<TechVisit>> {
    const r = await this.load('visit:' + id, () => this.api.visit(id));
    return r.value ? { ...r, value: overlayVisit(r.value, this.sync.forTarget(visitTarget(id))) } : r;
  }

  /** the photos of a job or a visit (the list is cached; the thumbnails need the network) */
  photos(type: 'job' | 'service-ticket', id: string): Promise<Loaded<Attachment[]>> {
    return this.load(`files:${type}:${id}`, () => this.filesApi.list({ type, id }, 'photo'));
  }
  thumbnail(id: string): Promise<string> { return this.filesApi.objectUrl(id, 'thumbnail'); }

  /* ---------- job and visit writes ---------- */

  async setJobStatus(job: TechJob, status: TechJobStatus): Promise<void> {
    await this.sync.enqueue<JobStatusPayload>('job-status', jobTarget(job.id), { jobId: job.id, status }, job.version);
  }
  async addJobNote(jobId: string, text: string): Promise<void> {
    await this.sync.enqueue<NotePayload>('job-note', jobTarget(jobId), { ownerId: jobId, text: text.trim(), authorName: this.authorName() });
  }
  async completeVisit(visit: TechVisit, resolutionNote: string, chargeAmount: number | null): Promise<void> {
    await this.sync.enqueue<VisitDonePayload>('visit-done', visitTarget(visit.id), { visitId: visit.id, resolutionNote: resolutionNote.trim(), chargeAmount }, visit.version);
  }
  async addVisitNote(visitId: string, text: string): Promise<void> {
    await this.sync.enqueue<NotePayload>('visit-note', visitTarget(visitId), { ownerId: visitId, text: text.trim(), authorName: this.authorName() });
  }
  async addPhoto(ownerType: 'job' | 'service-ticket', ownerId: string, blob: Blob, name: string): Promise<void> {
    await this.sync.enqueue<PhotoPayload>('photo', (ownerType === 'job' ? jobTarget : visitTarget)(ownerId), { ownerType, ownerId, blob, name });
  }
  async sign(ownerType: 'job' | 'service-ticket', ownerId: string, signerName: string, png: string): Promise<void> {
    await this.sync.enqueue<SignaturePayload>('signature', (ownerType === 'job' ? jobTarget : visitTarget)(ownerId), { ownerType, ownerId, signerName: signerName.trim(), png });
  }
  private authorName(): string { return this.me()?.name ?? ''; }

  /* ---------- surveys ---------- */

  async surveys(): Promise<Loaded<TechSurveyRow[]>> {
    const r = await this.load<SurveyRow[]>('surveys', () => this.api.surveys());
    const queued = this.sync.entries();
    const local: TechSurveyRow[] = queued.filter((e) => e.kind === 'survey-create').map((e) => {
      const d = (e.payload as SurveyCreatePayload).draft;
      return {
        id: d.clientId, no: '—', contactName: d.contactName, phone: d.phone, address: d.address, visitDate: d.visitDate, teamName: null, surveyor: d.surveyor, status: 'draft',
        openingsCount: d.openings.length, doorCount: d.openings.reduce((s, o) => s + (o.qty || 0), 0), quotes: [], version: '', local: true, pending: true,
      };
    });
    const busy = new Set(queued.map((e) => e.target));
    const rows: TechSurveyRow[] = (r.value ?? []).map((s) => ({ ...s, pending: busy.has(surveyTargetOf(s.id)) }));
    return { ...r, value: [...local, ...rows] };
  }

  /** a survey by its server id, or by the client id of one made offline (still queued, or already sent: then the server id it got) */
  async survey(id: string): Promise<Loaded<Survey> & { draft?: SurveyDraft; local?: boolean }> {
    const queued = await this.sync.outbox.pendingCreate(id);
    if (queued) return { value: null, at: queued.createdAt, fresh: false, error: null, draft: (queued.payload as SurveyCreatePayload).draft, local: true };
    const mapped = (await this.cache.read<string>('survey-client:' + id))?.value;
    const r = await this.load<Survey>('survey:' + (mapped ?? id), () => this.api.survey(mapped ?? id));
    if (!r.value) return r;
    // the edits and the submit still queued for it
    let s = r.value;
    for (const e of this.sync.forTarget(surveyTargetOf(s.id))) {
      if (e.kind === 'survey-update') s = { ...s, ...draftFields((e.payload as SurveyUpdatePayload).draft) };
      if (e.kind === 'survey-submit' && e.state === 'pending') s = { ...s, status: 'submitted' };
    }
    return { ...r, value: s };
  }

  /** saves a survey: a new one (or one still queued) is the create (its body rewritten, section 6.4), a sent draft is a replace with If-Match */
  async saveSurvey(draft: SurveyDraft, server: Survey | null): Promise<void> {
    if (!server) {
      const queued = await this.sync.outbox.pendingCreate(draft.clientId);
      if (queued) {
        await this.sync.outbox.put({ ...queued, payload: { draft } satisfies SurveyCreatePayload, state: 'pending', error: null, code: null });
        await this.sync.refresh();
        void this.sync.run();
        return;
      }
      const sentAs = (await this.cache.read<string>('survey-client:' + draft.clientId))?.value;
      const sent = sentAs ? (await this.cache.read<Survey>('survey:' + sentAs))?.value ?? (await this.api.survey(sentAs).catch(() => null)) : null;
      if (sent) return this.saveSurvey(draft, sent);
      await this.sync.enqueue<SurveyCreatePayload>('survey-create', surveyTargetOf(draft.clientId), { draft });
      return;
    }
    const s = server;
    await this.sync.enqueue<SurveyUpdatePayload>('survey-update', surveyTargetOf(s.id), { surveyId: s.id, draft }, s.version);
    await this.cache.update<Survey>('survey:' + s.id, (c) => ({ ...c, ...draftFields(draft) }));
  }

  async submitSurvey(clientId: string, server: Survey | null): Promise<void> {
    const id = server?.id ?? (await this.cache.read<string>('survey-client:' + clientId))?.value ?? null;
    const target = surveyTargetOf(id ?? clientId);
    await this.sync.enqueue<SurveySubmitPayload>('survey-submit', target, { surveyId: id }, server?.version ?? null);
    if (id) await this.cache.update<Survey>('survey:' + id, (c) => ({ ...c, status: 'submitted' }));
  }

  /** the public catalogue (models and their colours) for the survey editor, kept for offline use */
  async products(): Promise<PublicProductDto[]> {
    return (await this.load<PublicProductDto[]>('products', () => this.client.get<PublicProductDto[]>('/public/products'))).value ?? [];
  }

  /**
   * Binds the phone's cache and write queue to the signed-in user (the `owner` key). If they belong to someone else they are dropped before anything
   * is read or replayed, so one technician's queued writes never go out under the next one's token. Data stored before the owner key existed is kept
   * only when its cached identity is this user.
   */
  async bindTo(userId: string | null | undefined): Promise<void> {
    if (!userId) return; // offline, nobody to compare with: the guard opened on the cached identity
    const owner = (await this.cache.read<string>('owner'))?.value ?? (await this.cachedMe())?.id ?? null;
    if (owner !== userId) await this.forget();
    await this.cache.write('owner', userId);
  }

  /** sign out: the next person on this phone must not see this one's jobs */
  async forget(): Promise<void> {
    await this.cache.clear();
    await this.sync.clearAll();
    this.me.set(null);
  }
}

const draftFields = (d: SurveyDraft): Partial<Survey> => ({
  contactName: d.contactName, phone: d.phone, address: d.address, city: d.city || null, visitDate: d.visitDate, teamId: d.teamId, surveyor: d.surveyor || null, notes: d.notes || null,
  openings: d.openings, openingsCount: d.openings.length, doorCount: d.openings.reduce((s, o) => s + (o.qty || 0), 0),
});
