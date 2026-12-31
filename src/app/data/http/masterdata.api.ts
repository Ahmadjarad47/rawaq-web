import type { SitePhotoItem } from './site-photos.api';
import { isPlatformServer } from '@angular/common';
import { Injectable, PLATFORM_ID, PendingTasks, TransferState, inject, makeStateKey } from '@angular/core';
import { AppSettings, LookupItem, LookupKind, seedLookups, seedProjects, seedSettings } from '../../domain/lookups/lookup';
import { MessagingSettings } from '../../domain/messaging/messaging';
import { MarginSettings } from '../../domain/accounting/margin-watch';
import { CommissionSettings } from '../../domain/delivery/team-performance';
import { QuoteSettings } from '../../domain/quotes/followup';
import { AftersalesSettings } from '../../domain/aftersales/aftersales';
import { ReviewSettings } from '../../domain/reviews/reviews';
import { TrackingSettings } from '../../domain/tracking/tracking';
import { FileSettings } from '../../domain/files/files';
import { CompanyInfo } from '../../domain/company/company';
import { PlanningSettings } from '../../domain/planning/planning-settings';
import { SizeLimits, SizePreset } from '../../domain/quotes/pricing';
import { ContactInfo, SiteProject } from '../../domain/site/site-content';
import { ApiClient } from './api-client';
import { lookupKindToApi } from './enum-map';
import {
  BundleDto, LookupDto, MasterData, SettingsDto, SiteProjectDto, UsageDto,
  bundleFromDto, lookupFromDto, companyToBody, lookupToBody, planningToBody, settingsFromDto, siteProjectFromDto, siteProjectToBody,
} from './masterdata.mapper';

const BUNDLE_KEY = makeStateKey<BundleDto>('rawaq-master-data');

export interface LookupUsage { source: string; n: number }

/**
 * Master data over the API (docs/modules/02-master-data.md). `bundle()` is the anonymous public read used at start-up (SSR prerender and
 * browser); the rest are the admin endpoints. The prerendered response rides TransferState, but it is as old as the last deploy: the browser
 * always asks the API and uses the baked copy only while the API is slow or unreachable.
 */
@Injectable({ providedIn: 'root' })
export class MasterDataApi {
  private readonly api = inject(ApiClient);
  private readonly transfer = inject(TransferState);
  private readonly pending = inject(PendingTasks);
  private readonly server = isPlatformServer(inject(PLATFORM_ID));
  private bundleP?: Promise<MasterData>;
  /** true when the bundle could not be fetched and the built-in defaults are in use */
  fellBack = false;

  /** the bundle baked into the page at build time (null when the page was not prerendered with one) */
  baked(): MasterData | null {
    return this.transfer.hasKey(BUNDLE_KEY) ? bundleFromDto(this.transfer.get(BUNDLE_KEY, null as unknown as BundleDto)) : null;
  }

  /** one fetch per app instance, shared by the three facades */
  bundle(): Promise<MasterData> { return (this.bundleP ??= this.fetchBundle()); }

  /**
   * re-read the public bundle (admin changed prices/accessories while a visitor had the page open): unlike the start-up read this one throws
   * when the API is unreachable, so a failed refresh never replaces live data with the built-in defaults
   */
  async refreshBundle(): Promise<MasterData> {
    const md = bundleFromDto(await this.api.getFresh<BundleDto>('/public/master-data'));
    this.fellBack = false;
    this.bundleP = Promise.resolve(md);
    return md;
  }

  private async fetchBundle(): Promise<MasterData> {
    const done = this.server ? this.pending.add() : null;
    try {
      const dto = await this.api.getFresh<BundleDto>('/public/master-data');
      if (this.server) this.transfer.set(BUNDLE_KEY, dto);
      return bundleFromDto(dto);
    } catch (e) {
      // the last deployed content beats the demo defaults
      const baked = this.baked();
      if (baked) return baked;
      // API unreachable (offline build, down server): the registries keep their built-in defaults so the app still boots
      this.fellBack = true;
      console.warn('[rawaq] public master data unavailable, using built-in defaults', e);
      return { lookups: seedLookups(), settings: seedSettings()[0], projects: seedProjects(), photos: {} };
    } finally { done?.(); }
  }

  /** the photos of the public site: the fixed places and every album in its order (the writes are in `SitePhotosApi`, which the public site never loads) */
  sitePhotos(): Promise<SitePhotoItem[]> { return this.api.get<SitePhotoItem[]>('/site-photos'); }

  /* ---- lookups ---- */
  async lookups(kind?: LookupKind): Promise<LookupItem[]> {
    return (await this.api.get<LookupDto[]>('/lookups', { kind: kind ? lookupKindToApi(kind) : undefined })).map(lookupFromDto);
  }
  async createLookup(i: LookupItem): Promise<LookupItem> {
    return lookupFromDto(await this.api.post<LookupDto>('/lookups', lookupToBody(i, true)));
  }
  async updateLookup(i: LookupItem): Promise<LookupItem> {
    return lookupFromDto(await this.api.put<LookupDto>(`/lookups/${i.id}`, lookupToBody(i, false), { ifMatch: i.version }));
  }
  /** 409 `Lookup.InUse` carries `usage:[{source,n}]` in the ApiError body */
  async deleteLookup(i: LookupItem): Promise<void> { await this.api.delete(`/lookups/${i.id}`, { ifMatch: i.version }); }
  async reorderLookups(kind: LookupKind, ids: string[]): Promise<void> {
    await this.api.put<void>('/lookups/reorder', { kind: lookupKindToApi(kind), ids });
  }
  usage(kind: LookupKind): Promise<Record<string, LookupUsage[]>> {
    return this.api.get<UsageDto>('/lookups/usage', { kind: lookupKindToApi(kind) });
  }

  /* ---- settings (one document, one version; each section has its own PUT) ---- */
  async settings(): Promise<AppSettings> { return settingsFromDto(await this.api.get<SettingsDto>('/settings')); }
  private async section(path: string, body: unknown, cur: AppSettings): Promise<AppSettings> {
    const r = await this.api.request<SettingsDto>('PUT', `/settings/${path}`, { body, ifMatch: cur.version });
    // the response is the document; a 204 would need a re-read
    const next = r.body && typeof r.body === 'object' && 'sizes' in r.body ? settingsFromDto({ ...r.body, version: r.body.version ?? r.etag ?? undefined }) : await this.settings();
    // part 24: only GET /settings and PUT /settings/commission answer the commission rates; another section keeps the ones we hold
    return next.commission || !cur.commission ? next : { ...next, commission: cur.commission };
  }
  saveSizes(cur: AppSettings, sizes: SizeLimits, presets: SizePreset[]): Promise<AppSettings> { return this.section('sizes', { sizes, presets }, cur); }
  saveContact(cur: AppSettings, contact: ContactInfo): Promise<AppSettings> { return this.section('contact', contact, cur); }
  savePlanning(cur: AppSettings, p: PlanningSettings): Promise<AppSettings> { return this.section('planning', planningToBody(p), cur); }
  /** part 13: `PUT /settings/company` + If-Match; answers the settings document (with `company`) */
  saveCompany(cur: AppSettings, c: CompanyInfo): Promise<AppSettings> { return this.section('company', companyToBody(c), cur); }
  /** part 18: `PUT /settings/messaging` + If-Match; answers the settings document (400 `Settings.MessagingInvalid` with failedRules) */
  saveMessaging(cur: AppSettings, m: Pick<MessagingSettings, 'dailyTasksHour' | 'digestEnabled' | 'digestEmail' | 'customerMessageLang'>): Promise<AppSettings> { return this.section('messaging', m, cur); }
  /** part 23: `PUT /settings/margin` + If-Match (accounting.edit); answers the settings document (400 `Settings.MarginInvalid` with failedRules min / lookback) */
  saveMargin(cur: AppSettings, m: MarginSettings): Promise<AppSettings> { return this.section('margin', m, cur); }
  /** part 24: `PUT /settings/commission` + If-Match (accounting.edit); answers the settings document with the rates (400 `Settings.CommissionInvalid` with failedRules delivery / installation) */
  saveCommission(cur: AppSettings, c: CommissionSettings): Promise<AppSettings> { return this.section('commission', c, cur); }
  /** part 19: `PUT /settings/aftersales` + If-Match (400 `Settings.AftersalesInvalid` with failedRules) */
  saveAftersales(cur: AppSettings, a: AftersalesSettings): Promise<AppSettings> { return this.section('aftersales', a, cur); }
  /** part 25: `PUT /settings/reviews` + If-Match (400 `Settings.ReviewsInvalid` with failedRules delayDays / linkValidDays / googleReviewUrl) */
  saveReviews(cur: AppSettings, r: ReviewSettings): Promise<AppSettings> { return this.section('reviews', { enabled: r.enabled, delayDays: r.delayDays, linkValidDays: r.linkValidDays, googleReviewUrl: r.googleReviewUrl?.trim() || null }, cur); }
  /** part 27: `PUT /settings/tracking` + If-Match (setup.edit); answers the settings document with `tracking` */
  saveTracking(cur: AppSettings, t: TrackingSettings): Promise<AppSettings> { return this.section('tracking', t, cur); }
  /** part 15: `PUT /settings/files` + If-Match (400 `Settings.FilesInvalid` with failedRules publicPhotoLimit) */
  saveFiles(cur: AppSettings, f: FileSettings): Promise<AppSettings> { return this.section('files', { ...f }, cur); }
  saveProduction(cur: AppSettings, p: { workingDays: number[]; hoursPerDay: number }): Promise<AppSettings> { return this.section('production', p, cur); }
  /** part 22: `PUT /settings/quotes` + If-Match (400 `Settings.QuotesInvalid` with failedRules `quoteValidDays`, `quoteFollowupDays`, `quoteExpiringDays`, `quoteReminderMax`); the body names are the API's, the document keeps the short ones */
  saveQuotes(cur: AppSettings, q: QuoteSettings): Promise<AppSettings> {
    return this.section('quotes', { quoteValidDays: q.validDays, quoteFollowupDays: q.followupDays, quoteExpiringDays: q.expiringDays, quoteReminderMax: q.reminderMax }, cur);
  }

  /* ---- site projects ---- */
  async projects(): Promise<SiteProject[]> { return (await this.api.get<SiteProjectDto[]>('/site-projects')).map(siteProjectFromDto); }
  async createProject(p: SiteProject, order: number): Promise<SiteProject> {
    return siteProjectFromDto(await this.api.post<SiteProjectDto>('/site-projects', siteProjectToBody(p, order)));
  }
  async updateProject(p: SiteProject, order: number): Promise<SiteProject> {
    return siteProjectFromDto(await this.api.put<SiteProjectDto>(`/site-projects/${p.id}`, siteProjectToBody(p, order), { ifMatch: p.version }));
  }
  async deleteProject(p: SiteProject): Promise<void> { await this.api.delete(`/site-projects/${p.id}`, { ifMatch: p.version }); }
}
