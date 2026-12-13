import { Injector, Provider, Type, inject, runInInjectionContext } from '@angular/core';
import { ActivityFacade } from '../../core/activity.facade';
import { AuthService } from '../../core/auth/auth.service';
import { I18n } from '../../core/i18n/i18n.service';
import { LIVE_HANDLERS, LiveHandlers } from '../../core/live-events.service';
import { Toast } from '../../core/toast.service';
import { CrmApi } from '../../data/http/crm.api';
import { QuotesApi } from '../../data/http/quotes.api';
import { QuotesFacade } from '../site/quotes.facade';
import { DashboardRefresh } from './dashboard/dashboard-refresh';
import { CostFacade } from './accounting/cost.facade';
import { BomFacade } from './bom/bom.facade';
import { ProductsFacade } from './catalog/products.facade';
import { ContactsFacade } from './contacts/contacts.facade';
import { CustomersFacade } from './customers/customers.facade';
import { DeliveryFacade } from './delivery/delivery.facade';
import { MessagesFacade, TemplatesFacade } from './messages/messages.facade';
import { MarginWatchFacade } from './accounting/margin-watch.facade';
import { TeamPerformanceFacade } from './delivery/team-performance.facade';
import { NotificationsFacade } from './shell/notifications.facade';
import { OrdersFacade } from './orders/orders.facade';
import { ProductionFacade } from './production/production.facade';
import { ProjectsFacade } from './projects/projects.facade';
import { PurchasingFacade } from './purchasing/purchasing.facade';
import { QualityFacade } from './quality/quality.facade';
import { LookupsFacade, SettingsFacade, SiteProjectsFacade, refreshMasterData } from './setup/setup.facade';
import { StockFacade } from './stock/stock.facade';
import { SurveysFacade } from './surveys/surveys.facade';
import { AftersalesFacade } from './aftersales/aftersales.facade';
import { ReviewsFacade } from './aftersales/reviews.facade';
import { CalendarFacade } from './delivery/calendar.facade';
import { UsersFacade } from './users/users.facade';
import { VouchersFacade } from './vouchers/vouchers.facade';
import { FilesApi } from '../../data/http/files.api';

type Loadable = { loaded(): boolean; refresh(): Promise<void> };
const MAX_QUOTE_TOASTS = 3;
const MAX_NOTIFICATION_TOASTS = 3;

/**
 * topic (docs/modules/README.md section 2.3) -> what to re-read. Only facades that a screen already loaded are refreshed (nothing is fetched for a
 * module nobody opened); the facade's own `refresh()` keeps its derived data (counts, summaries) in step.
 */
export function buildLiveHandlers(injector: Injector): LiveHandlers {
  const get = <T>(t: Type<T>): T => injector.get(t);
  const loaded = async (f: Loadable): Promise<void> => { if (f.loaded()) await f.refresh(); };
  const of = <T extends Loadable>(t: Type<T>, ...after: Array<(f: T) => Promise<void> | void>) =>
    async (): Promise<void> => {
      const f = get(t);
      if (!f.loaded()) return;
      await f.refresh();
      for (const a of after) await a(f);
    };

  // master data: three topics, one re-read (admin lists when a setup screen loaded them, else the public bundle every registry reads)
  let masterBusy: Promise<void> | null = null;
  const master = (): Promise<void> => (masterBusy ??= (async () => {
    const l = get(LookupsFacade), s = get(SettingsFacade), p = get(SiteProjectsFacade);
    const admin = [l, s, p].filter((x) => x.adminLoaded);
    if (!admin.length) await runInInjectionContext(injector, () => refreshMasterData());
    else { await Promise.all(admin.map((x) => x.refreshAdmin())); admin.forEach((x) => x.publish()); }
  })().finally(() => { masterBusy = null; }));

  const ordersAndDerived = async (): Promise<void> => {
    const o = get(OrdersFacade);
    if (o.loaded()) await o.refresh();
    const prod = get(ProductionFacade);
    if (prod.plan()) await prod.refreshPlan();
    const q = get(QualityFacade);
    if (q.loaded()) await Promise.all([q.refreshQueue(), q.refreshReport()]);
    const d = get(DeliveryFacade);
    if (d.loaded()) await d.refreshLoaded(); // also re-reads the KPIs (refreshKpis) and the waiting list
    await dashboard();
  };

  /** the dashboard page (when open) registered its re-read; nothing else fetches for it */
  const dashboard = (): Promise<void> => get(DashboardRefresh).trigger();
  /** a topic that only feeds the dashboard / KPIs: its own facade (if loaded), then the dashboard */
  const withDashboard = (own?: () => Promise<void>) => async (): Promise<void> => { await own?.(); await dashboard(); };

  const quotes = async (events: Parameters<LiveHandlers['topics'][string]>[0]): Promise<void> => {
    const f = get(QuotesFacade);
    if (f.loaded()) await f.load(); // http: list + counts
    const created = events.filter((e) => e.action === 'created').slice(0, MAX_QUOTE_TOASTS);
    if (!created.length) return;
    const api = get(QuotesApi), toast = get(Toast), i18n = get(I18n);
    for (const e of created) {
      // a quote made from a site survey starts contacted (the customer is already in touch): no "new quote" toast (spec 21 R14)
      const q = f.byId(e.id) ?? (await api.detail(e.id).catch(() => undefined));
      if (q?.no && q.source !== 'survey') toast.show(i18n.t('live.quote.new', { no: q.no }), 6000);
    }
  };

  return {
    topics: {
      users: () => get(UsersFacade).reload(),
      roles: () => get(UsersFacade).reload(),
      sessions: () => get(UsersFacade).reload(),
      lookups: master,
      settings: master,
      'site-projects': master,
      products: of(ProductsFacade),
      'cost-profiles': withDashboard(of(CostFacade)),
      boms: of(BomFacade),
      customers: of(CustomersFacade),
      projects: of(ProjectsFacade),
      contacts: of(ContactsFacade),
      quotes: async (events) => { await quotes(events); await dashboard(); },
      orders: ordersAndDerived,
      stock: withDashboard(of(StockFacade)),
      'stock-moves': of(StockFacade),
      vouchers: of(VouchersFacade),
      'purchase-orders': of(PurchasingFacade),
      stations: of(ProductionFacade, (f) => f.refreshPlan()),
      inspections: async () => {
        await of(QualityFacade, (f) => f.refreshQueue(), (f) => f.refreshReport())();
        await dashboard();
      },
      teams: async () => { await get(DeliveryFacade).refreshLoaded(); await get(TeamPerformanceFacade).refreshIfOpen(); },
      messages: of(MessagesFacade),
      'message-templates': of(TemplatesFacade),
      jobs: async () => { await get(DeliveryFacade).refreshLoaded(); await get(TeamPerformanceFacade).refreshIfOpen(); await dashboard(); }, // refreshLoaded re-reads the KPIs too; the team performance tab re-reads once it was opened
      surveys: of(SurveysFacade),
      // part 23: a material price changed (its cost history got a row): the margin watch summary and list are re-read
      'cost-changes': of(MarginWatchFacade),
      'door-units': of(AftersalesFacade),
      'service-tickets': async () => { await of(AftersalesFacade)(); await get(CalendarFacade).refreshIfOpen(); }, // part 16: the visits on the delivery calendar
      // part 25: a review was prepared, answered or moderated: the reviews tab re-reads its list and its summary (when it was opened)
      reviews: of(ReviewsFacade),
      // part 16: a public holiday was added or removed: the delivery calendar re-reads (when open)
      holidays: () => get(CalendarFacade).refreshIfOpen(),
      // part 15: the id of a files event is the OWNER whose attachments changed: an open gallery of that record reloads
      files: (events) => { get(FilesApi).changed$.next(events.map((e) => e.id)); },
    },
    activity: async (events) => {
      const crm = get(CrmApi), facade = get(ActivityFacade);
      for (const e of [...events].reverse()) { // oldest first, so the newest ends on top
        try { facade.prependLive(await crm.activity(e.id)); } catch { /* gone or not visible: the next load picks it up */ }
      }
    },
    notification: (events) => {
      const fresh = get(NotificationsFacade).receive(events);
      const toast = get(Toast), i18n = get(I18n);
      for (const n of fresh.slice(0, MAX_NOTIFICATION_TOASTS)) toast.show(i18n.pick(n.title.ar, n.title.en), 5000);
    },
    reset: async () => {
      const f: Loadable[] = [get(CustomersFacade), get(ContactsFacade), get(ProductsFacade), get(CostFacade), get(BomFacade), get(StockFacade),
        get(VouchersFacade), get(PurchasingFacade), get(ProductionFacade), get(QualityFacade), get(ActivityFacade)];
      await Promise.all([
        ...f.map((x) => loaded(x).catch(() => undefined)),
        master().catch(() => undefined),
        get(UsersFacade).reload().catch(() => undefined),
        quotes([]).catch(() => undefined),
        get(DeliveryFacade).refreshLoaded().catch(() => undefined),
        get(NotificationsFacade).loadList().catch(() => undefined),
        loaded(get(MessagesFacade)).catch(() => undefined),
        ordersAndDerived().catch(() => undefined),
        get(QualityFacade).refreshReport().catch(() => undefined),
      ]);
    },
  };
}

/** route providers: the topic map the LiveEvents service runs (the service itself is provided next to it) */
export const provideLiveHandlers = (): Provider => ({ provide: LIVE_HANDLERS, useFactory: () => buildLiveHandlers(inject(Injector)) });
