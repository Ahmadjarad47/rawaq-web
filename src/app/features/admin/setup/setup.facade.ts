import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { DATA_MODE } from '../../../data/data.config';
import { EntityStore } from '../../../data/entity-store';
import { ApiError } from '../../../data/http/api-client';
import { LookupUsage, MasterDataApi } from '../../../data/http/masterdata.api';
import { LOOKUPS, SETTINGS, SITE_PROJECTS } from '../../../data/ports/lookups.tokens';
import { I18n } from '../../../core/i18n/i18n.service';
import { AppSettings, LookupItem, LookupKind, applyLookups, applySettings, lookupLabels, ofKind } from '../../../domain/lookups/lookup';
import { DEFAULT_MESSAGING, MessagingSettings } from '../../../domain/messaging/messaging';
import { DEFAULT_MARGIN, MarginSettings } from '../../../domain/accounting/margin-watch';
import { AftersalesSettings, DEFAULT_AFTERSALES } from '../../../domain/aftersales/aftersales';
import { DEFAULT_REVIEW_SETTINGS, ReviewSettings } from '../../../domain/reviews/reviews';
import { TrackingSettings } from '../../../domain/tracking/tracking';
import { DEFAULT_FILE_SETTINGS, FileSettings } from '../../../domain/files/files';
import { CommissionSettings } from '../../../domain/delivery/team-performance';
import { CompanyInfo } from '../../../domain/company/company';
import { PlanningSettings } from '../../../domain/planning/planning-settings';
import { SizeLimits, SizePreset } from '../../../domain/quotes/pricing';
import { QuoteSettings } from '../../../domain/quotes/followup';
import { ContactInfo, SitePhoto, SiteProject, applySiteContent } from '../../../domain/site/site-content';

const HTTP = DATA_MODE === 'http';

/** a 412 means somebody else saved first: re-read the admin data (fresh versions) and let the caller tell the user */
const reloadOnStale = async <T>(run: () => Promise<T>, reload: () => Promise<void>): Promise<T> => {
  try { return await run(); } catch (e) {
    if (e instanceof ApiError && e.status === 412) await reload().catch(() => undefined);
    throw e;
  }
};

/** Master data: one store for every small list (types, families, colours, accessories …). Publishes into the live domain registries. */
@Injectable({ providedIn: 'root' })
export class LookupsFacade extends EntityStore<LookupItem> {
  private readonly i18n = inject(I18n);
  /** bumps after every publish so screens that cache registry values can recompute */
  readonly version = signal(0);
  private readonly api = HTTP ? inject(MasterDataApi) : null;
  /** http: usage counters of the open list, per code (`GET /lookups/usage`) */
  readonly usage = signal<Record<string, LookupUsage[]>>({});
  private adminP?: Promise<void>;
  /** true once an admin screen loaded the admin list (live events then re-read it instead of the public bundle) */
  get adminLoaded(): boolean { return !!this.adminP; }
  constructor() {
    super(inject(LOOKUPS));
    effect(() => {
      const items = this.items();
      if (!this.loaded()) return;
      untracked(() => this.publish(items));
    });
  }
  publish(items: LookupItem[] = this.items()): void { applyLookups(items); this.i18n.setOverrides(lookupLabels(items)); this.version.update((v) => v + 1); }
  of(kind: LookupKind): LookupItem[] { return ofKind(this.items(), kind); }

  /** admin screens: http swaps the public bundle for the admin list (uuids + versions); mock = load() */
  loadAdmin(): Promise<void> {
    if (!this.api) return this.load();
    return (this.adminP ??= this.refreshAdmin().catch((e) => { this.adminP = undefined; throw e; }));
  }
  async refreshAdmin(): Promise<void> { if (this.api) this.setLocal(await this.api.lookups()); else await this.refresh(); }
  async loadUsage(kind: LookupKind): Promise<void> { if (this.api) this.usage.set(await this.api.usage(kind)); }

  /** create or update one item. http: POST / PUT + If-Match, the server's answer replaces the local one (mock: the store save) */
  async saveItem(item: LookupItem, isNew: boolean): Promise<LookupItem> {
    const api = this.api;
    if (!api) return this.save(item);
    const saved = await reloadOnStale(() => (isNew ? api.createLookup(item) : api.updateLookup(item)), () => this.refreshAdmin());
    this.upsertLocal(saved);
    return saved;
  }
  /** http: 409 `Lookup.InUse` (ApiError.body.usage) when records use it */
  async removeItem(item: LookupItem): Promise<void> {
    const api = this.api;
    if (!api) return this.remove(item.id);
    await reloadOnStale(() => api.deleteLookup(item), () => this.refreshAdmin());
    this.removeLocal(item.id);
  }
  /** persist a list order: `ids` of one kind in display order (mock: renumbers through save) */
  async reorderKind(kind: LookupKind, ordered: LookupItem[]): Promise<void> {
    const api = this.api;
    if (!api) {
      await Promise.all(ordered.map((x, idx) => (x.order === idx + 1 ? Promise.resolve() : this.save({ ...x, order: idx + 1 }))));
      return;
    }
    await api.reorderLookups(kind, ordered.map((x) => x.id));
    await this.refreshAdmin();
  }
}

@Injectable({ providedIn: 'root' })
export class SettingsFacade extends EntityStore<AppSettings> {
  private readonly api = HTTP ? inject(MasterDataApi) : null;
  private adminP?: Promise<void>;
  /** true once an admin screen loaded the admin list (live events then re-read it instead of the public bundle) */
  get adminLoaded(): boolean { return !!this.adminP; }
  constructor() {
    super(inject(SETTINGS));
    effect(() => { const s = this.byId('main'); if (this.loaded()) untracked(() => applySettings(s)); });
  }
  readonly main = () => this.byId('main');
  publish(): void { applySettings(this.byId('main')); }

  loadAdmin(): Promise<void> {
    if (!this.api) return this.load();
    return (this.adminP ??= this.refreshAdmin().catch((e) => { this.adminP = undefined; throw e; }));
  }
  async refreshAdmin(): Promise<void> { if (this.api) this.setLocal([await this.api.settings()]); else await this.refresh(); }

  /** each section has its own endpoint but they share the document version (If-Match) */
  async saveSizes(sizes: SizeLimits, presets: SizePreset[]): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, sizes, presets }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveSizes(cur, sizes, presets), () => this.refreshAdmin()));
  }
  async saveContact(contact: ContactInfo): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, contact }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveContact(cur, contact), () => this.refreshAdmin()));
  }
  async saveProduction(production: { workingDays: number[]; hoursPerDay: number }): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, production }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveProduction(cur, production), () => this.refreshAdmin()));
  }
  async saveCompany(company: CompanyInfo): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, company }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveCompany(cur, company), () => this.refreshAdmin()));
  }
  async saveMessaging(messaging: Pick<MessagingSettings, 'dailyTasksHour' | 'digestEnabled' | 'digestEmail' | 'customerMessageLang'>): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, messaging: { ...DEFAULT_MESSAGING, ...cur.messaging, ...messaging } }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveMessaging(cur, messaging), () => this.refreshAdmin()));
  }
  async saveMargin(margin: MarginSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, margin: { ...DEFAULT_MARGIN, ...cur.margin, ...margin } }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveMargin(cur, margin), () => this.refreshAdmin()));
  }
  /** part 24: the commission per done job of a delivery and of an installation team (accounting.edit) */
  async saveCommission(commission: CommissionSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, commission }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveCommission(cur, commission), () => this.refreshAdmin()));
  }
  /** part 22: the quote follow-up settings (validity, follow-up days, expiring window, reminder limit) */
  async saveQuotes(quotes: QuoteSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, quotes }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveQuotes(cur, quotes), () => this.refreshAdmin()));
  }
  async saveAftersales(aftersales: AftersalesSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, aftersales: { ...DEFAULT_AFTERSALES, ...cur.aftersales, ...aftersales } }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveAftersales(cur, aftersales), () => this.refreshAdmin()));
  }
  async saveReviews(reviews: ReviewSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, reviews: { ...DEFAULT_REVIEW_SETTINGS, ...cur.reviews, ...reviews } }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveReviews(cur, reviews), () => this.refreshAdmin()));
  }
  /** part 27: the order tracking switches */
  async saveTracking(tracking: TrackingSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, tracking }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveTracking(cur, tracking), () => this.refreshAdmin()));
  }
  /** part 15: the signature and public photo settings */
  async saveFiles(files: FileSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, files: { ...DEFAULT_FILE_SETTINGS, ...cur.files, ...files } }); return; }
    this.upsertLocal(await reloadOnStale(() => api.saveFiles(cur, files), () => this.refreshAdmin()));
  }
  async savePlanning(planning: PlanningSettings): Promise<void> {
    const cur = this.main();
    if (!cur) return;
    const api = this.api;
    if (!api) { await this.save({ ...cur, planning }); return; }
    this.upsertLocal(await reloadOnStale(() => api.savePlanning(cur, planning), () => this.refreshAdmin()));
  }
}

@Injectable({ providedIn: 'root' })
export class SiteProjectsFacade extends EntityStore<SiteProject> {
  private readonly api = HTTP ? inject(MasterDataApi) : null;
  private adminP?: Promise<void>;
  /** true once an admin screen loaded the admin list (live events then re-read it instead of the public bundle) */
  get adminLoaded(): boolean { return !!this.adminP; }
  constructor() {
    super(inject(SITE_PROJECTS));
    effect(() => { const l = this.items(); if (this.loaded()) untracked(() => applySiteContent({ projects: l })); });
  }
  publish(): void { applySiteContent({ projects: this.items() }); }

  /** admin list: includes the hidden projects, with ids + versions */
  loadAdmin(): Promise<void> {
    if (!this.api) return this.load();
    return (this.adminP ??= this.refreshAdmin().catch((e) => { this.adminP = undefined; throw e; }));
  }
  async refreshAdmin(): Promise<void> {
    if (!this.api) return this.refresh();
    const [projects, photos] = await Promise.all([this.api.projects(), this.api.sitePhotos()]);
    this.setLocal(projects.map((p) => ({ ...p, photos: photos.filter((x) => x.projectId === p.id) })));
  }
  /** part 29: the album of a project after an upload, a delete or a new order */
  updatePhotos(id: string, change: (photos: SitePhoto[]) => SitePhoto[]): void {
    const p = this.byId(id);
    if (p) this.upsertLocal({ ...p, photos: change(p.photos ?? []) });
  }
  private nextOrder(): number { return Math.max(0, ...this.items().map((p) => p.order ?? 0)) + 1; }

  async saveProject(p: SiteProject, isNew: boolean): Promise<SiteProject> {
    const api = this.api;
    if (!api) return this.save(p);
    const saved = await reloadOnStale(() => (isNew ? api.createProject(p, this.nextOrder()) : api.updateProject(p, this.nextOrder())), () => this.refreshAdmin());
    const full = { ...saved, photos: this.byId(saved.id)?.photos ?? [] }; // the answer carries no photos
    this.upsertLocal(full);
    return full;
  }
  async removeProject(p: SiteProject): Promise<void> {
    const api = this.api;
    if (!api) return this.remove(p.id);
    await reloadOnStale(() => api.deleteProject(p), () => this.refreshAdmin());
    this.removeLocal(p.id);
  }
}

/** runs once before the first render (app initializer): the registries are filled before any screen reads them */
export const MASTER_DATA_TIMEOUT_MS = 3_000;
export const loadMasterData = async (): Promise<void> => {
  const f = [inject(LookupsFacade), inject(SettingsFacade), inject(SiteProjectsFacade)] as const; // inject() before the first await
  const browser = isPlatformBrowser(inject(PLATFORM_ID));
  const api = HTTP ? inject(MasterDataApi) : null;
  const all = Promise.all([...f.map((x) => x.load()), api?.bundle().then((b) => applySiteContent({ photos: b.photos }))]).then(() => f.forEach((x) => x.publish()));
  // server render / prerender waits for the data (it is baked into the page); in the browser a slow API must not blank the app:
  // after the timeout the app starts with the content baked into the page (else the defaults) and the registries publish (signals) when the response arrives
  if (!browser) return all;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((r) => { timer = setTimeout(() => r('late'), MASTER_DATA_TIMEOUT_MS); });
  try {
    if ((await Promise.race([all, late])) === 'late') {
      all.catch(() => undefined);
      const b = api?.baked();
      if (b) { applySiteContent({ photos: b.photos }); f[0].setLocal(b.lookups); f[1].setLocal([b.settings]); f[2].setLocal(b.projects); f.forEach((x) => x.publish()); }
    }
  } finally { clearTimeout(timer); }
};

/** http: re-read the public bundle and republish the registries (accessories, prices, size limits) - used when the server rejects a stale choice. Needs an injection context. */
export const refreshMasterData = async (): Promise<void> => {
  const api = inject(MasterDataApi);
  const f = [inject(LookupsFacade), inject(SettingsFacade), inject(SiteProjectsFacade)] as const;
  const b = await api.refreshBundle();
  applySiteContent({ photos: b.photos });
  f[0].setLocal(b.lookups); f[1].setLocal([b.settings]); f[2].setLocal(b.projects);
  f.forEach((x) => x.publish());
};
