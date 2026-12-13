import { Injector } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ActivityFacade } from '../../core/activity.facade';
import { I18n } from '../../core/i18n/i18n.service';
import { Toast } from '../../core/toast.service';
import { CrmApi } from '../../data/http/crm.api';
import { QuotesApi } from '../../data/http/quotes.api';
import { QuotesFacade } from '../site/quotes.facade';
import { CostFacade } from './accounting/cost.facade';
import { MarginWatchFacade } from './accounting/margin-watch.facade';
import { CustomersFacade } from './customers/customers.facade';
import { DashboardRefresh } from './dashboard/dashboard-refresh';
import { DeliveryFacade } from './delivery/delivery.facade';
import { TeamPerformanceFacade } from './delivery/team-performance.facade';
import { buildLiveHandlers } from './live-topics';
import { OrdersFacade } from './orders/orders.facade';
import { ProductionFacade } from './production/production.facade';
import { QualityFacade } from './quality/quality.facade';
import { StockFacade } from './stock/stock.facade';
import { MessagesFacade, TemplatesFacade } from './messages/messages.facade';
import { NotificationsFacade } from './shell/notifications.facade';

/** every facade is a stub: the test only checks which one a topic re-reads, and that nothing unloaded is fetched */
const setup = (loaded: Record<string, boolean>) => {
  const mk = <E extends object = object>(name: string, extra: E = {} as E) => ({ loaded: () => loaded[name] ?? true, refresh: vi.fn(async () => undefined), ...extra });
  const orders = mk('orders');
  const stock = mk('stock');
  const production = mk('production', { refreshPlan: vi.fn(async () => undefined), plan: () => ({}) });
  const quality = mk('quality', { refreshQueue: vi.fn(async () => undefined), refreshReport: vi.fn(async () => undefined) });
  const delivery = mk('delivery', { refreshLoaded: vi.fn(async () => undefined), refreshKpis: vi.fn(async () => undefined) });
  const dash = { trigger: vi.fn(async () => undefined) };
  const quotes = mk('quotes', { load: vi.fn(async () => undefined), byId: () => undefined });
  const messages = mk('messages');
  const templates = mk('templates');
  const margin = mk('margin');
  const teamPerformance = { refreshIfOpen: vi.fn(async () => undefined) };
  const notifications = { receive: vi.fn((frames: Array<{ id: string }>) => frames.map((f) => ({ id: f.id, title: { ar: 'ع' + f.id, en: 'E' + f.id } }))), loadList: vi.fn(async () => undefined) };
  const activity = { prependLive: vi.fn(), loaded: () => true, refresh: vi.fn() };
  const toast = { show: vi.fn() };
  const quotesApi = { detail: vi.fn(async (id: string) => ({ no: 'Q-' + id })) };
  const crm = { activity: vi.fn(async (id: string) => ({ id, at: 0, kind: 'k', text: 't' })) };
  const map = new Map<unknown, unknown>([
    [OrdersFacade, orders], [StockFacade, stock], [ProductionFacade, production], [QualityFacade, quality], [DeliveryFacade, delivery],
    [DashboardRefresh, dash], [CostFacade, mk('cost')], [CustomersFacade, mk('customers')], [QuotesFacade, quotes], [ActivityFacade, activity], [MessagesFacade, messages], [TemplatesFacade, templates], [MarginWatchFacade, margin], [TeamPerformanceFacade, teamPerformance], [NotificationsFacade, notifications], [Toast, toast], [QuotesApi, quotesApi], [CrmApi, crm],
    [I18n, { t: (k: string, p?: Record<string, string>) => k + ':' + p?.['no'], pick: (ar: string) => ar }],
  ]);
  const injector = { get: (t: unknown) => { if (!map.has(t)) throw new Error('unmapped ' + String((t as { name: string }).name)); return map.get(t); } } as unknown as Injector;
  return { margin, teamPerformance, messages, templates, notifications, h: buildLiveHandlers(injector), orders, stock, production, quality, delivery, dash, quotes, activity, toast, quotesApi, crm };
};
const ev = (topic: string, id: string, action: 'created' | 'updated' | 'deleted' = 'updated') => ({ topic, id, action });

describe('live topic -> facade mapping', () => {
  it('stock and stock-moves re-read the stock facade only', async () => {
    const s = setup({});
    await s.h.topics['stock']([ev('stock', '1')]);
    await s.h.topics['stock-moves']([ev('stock-moves', '2')]);
    expect(s.stock.refresh).toHaveBeenCalledTimes(2);
    expect(s.orders.refresh).not.toHaveBeenCalled();
  });

  it('jobs and teams (part 24) re-read the team performance report once its tab was opened', async () => {
    const s = setup({});
    await s.h.topics['jobs']([ev('jobs', '1')]);
    await s.h.topics['teams']([ev('teams', '2')]);
    expect(s.teamPerformance.refreshIfOpen).toHaveBeenCalledTimes(2);
    expect(s.delivery.refreshLoaded).toHaveBeenCalledTimes(2);
  });

  it('cost-changes (part 23) re-reads the margin watch only when a screen loaded it', async () => {
    const s = setup({});
    await s.h.topics['cost-changes']([ev('cost-changes', 'i1', 'created')]);
    expect(s.margin.refresh).toHaveBeenCalledTimes(1);
    expect(s.orders.refresh).not.toHaveBeenCalled();
    const idle = setup({ margin: false });
    await idle.h.topics['cost-changes']([ev('cost-changes', 'i1', 'created')]);
    expect(idle.margin.refresh).not.toHaveBeenCalled();
  });

  it('does not fetch a module nobody opened', async () => {
    const s = setup({ stock: false });
    await s.h.topics['stock']([ev('stock', '1')]);
    expect(s.stock.refresh).not.toHaveBeenCalled();
  });

  it('orders refresh the orders and the derived production plan, quality queue and delivery board', async () => {
    const s = setup({});
    await s.h.topics['orders']([ev('orders', 'o')]);
    expect(s.orders.refresh).toHaveBeenCalled();
    expect(s.production.refreshPlan).toHaveBeenCalled();
    expect(s.quality.refreshQueue).toHaveBeenCalled();
    expect(s.delivery.refreshLoaded).toHaveBeenCalled();
  });

  it('stations / inspections / jobs refresh their own derived lists', async () => {
    const s = setup({});
    await s.h.topics['stations']([ev('stations', 'a')]);
    expect(s.production.refresh).toHaveBeenCalled();
    expect(s.production.refreshPlan).toHaveBeenCalled();
    await s.h.topics['inspections']([ev('inspections', 'a')]);
    expect(s.quality.refreshQueue).toHaveBeenCalled();
    await s.h.topics['jobs']([ev('jobs', 'a')]);
    expect(s.delivery.refreshLoaded).toHaveBeenCalled();
  });

  it('orders / inspections also re-read the quality report; orders / jobs the delivery board (whose refresh covers the KPIs)', async () => {
    const s = setup({});
    await s.h.topics['inspections']([ev('inspections', 'a')]);
    expect(s.quality.refreshReport).toHaveBeenCalledTimes(1);
    await s.h.topics['orders']([ev('orders', 'o')]);
    expect(s.quality.refreshReport).toHaveBeenCalledTimes(2);
    await s.h.topics['jobs']([ev('jobs', 'a')]);
    expect(s.delivery.refreshLoaded).toHaveBeenCalled();
  });

  it('a quality / delivery module nobody opened is not read for its KPIs', async () => {
    const s = setup({ quality: false, delivery: false });
    await s.h.topics['orders']([ev('orders', 'o')]);
    expect(s.quality.refreshReport).not.toHaveBeenCalled();
    expect(s.delivery.refreshLoaded).not.toHaveBeenCalled();
  });

  it('orders, stock, quotes, inspections, jobs and cost-profiles trigger the dashboard re-read (when one is open)', async () => {
    const s = setup({});
    for (const t of ['orders', 'stock', 'quotes', 'inspections', 'jobs', 'cost-profiles']) {
      s.dash.trigger.mockClear();
      await s.h.topics[t]([ev(t, 'x')]);
      expect(s.dash.trigger, t).toHaveBeenCalledTimes(1);
    }
    s.dash.trigger.mockClear();
    await s.h.topics['customers']([ev('customers', 'x')]);
    expect(s.dash.trigger).not.toHaveBeenCalled();
  });

  it('a created quote re-reads the quotes and toasts its number (capped at 3)', async () => {
    const s = setup({});
    await s.h.topics['quotes']([ev('quotes', '1', 'created'), ev('quotes', '2', 'updated'), ev('quotes', '3', 'created'), ev('quotes', '4', 'created'), ev('quotes', '5', 'created')]);
    expect(s.quotes.load).toHaveBeenCalledTimes(1);
    expect(s.toast.show.mock.calls.map((c) => c[0])).toEqual(['live.quote.new:Q-1', 'live.quote.new:Q-3', 'live.quote.new:Q-4']);
  });

  it('a quote update does not toast', async () => {
    const s = setup({});
    await s.h.topics['quotes']([ev('quotes', '1', 'updated')]);
    expect(s.toast.show).not.toHaveBeenCalled();
  });

  it('an activity frame fetches the row and puts it on top', async () => {
    const s = setup({});
    await s.h.activity([{ id: 'a1' }, { id: 'a2' }]);
    expect(s.crm.activity).toHaveBeenCalledWith('a1');
    expect(s.activity.prependLive.mock.calls.map((c) => c[0].id)).toEqual(['a2', 'a1']);
  });

  it('every topic of the API contract has a handler', () => {
    const { h } = setup({});
    const topics = ['users', 'roles', 'sessions', 'lookups', 'settings', 'site-projects', 'products', 'cost-profiles', 'boms', 'customers', 'contacts', 'quotes', 'orders',
      'stock', 'stock-moves', 'vouchers', 'purchase-orders', 'stations', 'inspections', 'teams', 'jobs'];
    expect(topics.filter((t) => !h.topics[t])).toEqual([]);
  });

  it('messages and message-templates re-read their facade only when a screen loaded it', async () => {
    const s = setup({});
    await s.h.topics['messages']([ev('messages', 'm1')]);
    await s.h.topics['message-templates']([ev('message-templates', 'general')]);
    expect(s.messages.refresh).toHaveBeenCalledTimes(1);
    expect(s.templates.refresh).toHaveBeenCalledTimes(1);
    const idle = setup({ messages: false, templates: false });
    await idle.h.topics['messages']([ev('messages', 'm1')]);
    await idle.h.topics['message-templates']([ev('message-templates', 'general')]);
    expect(idle.messages.refresh).not.toHaveBeenCalled();
    expect(idle.templates.refresh).not.toHaveBeenCalled();
  });

  it('notification frames go to the bell and toast the new ones (at most 3, in the current language)', async () => {
    const s = setup({});
    await s.h.notification?.([1, 2, 3, 4, 5].map((n) => ({ id: 'n' + n })));
    expect(s.notifications.receive).toHaveBeenCalledTimes(1);
    expect(s.toast.show).toHaveBeenCalledTimes(3);
  });
});
