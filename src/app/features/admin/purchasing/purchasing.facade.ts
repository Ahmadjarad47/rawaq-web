import { Injectable, computed, inject, signal } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { PURCHASE_ORDERS } from '../../../data/ports/purchasing.tokens';
import { EntityStore } from '../../../data/entity-store';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { InventoryApi } from '../../../data/http/inventory.api';
import { INVENTORY_ERR_MESSAGES, inventoryErrorText, isInventoryConflict } from '../../../data/http/inventory.errors';
import { needsPoDetail } from '../../../data/http/inventory.mapper';
import { PoSuggestion, PoSummary, PurchaseOrder, isOpen, poNo, poTotal } from '../../../domain/purchasing/purchase-order';
import { newId, today } from '../../../domain/shared/dates';
import { StockFacade } from '../stock/stock.facade';

const HTTP = DATA_MODE === 'http';

/**
 * Purchase orders. mock: the localStorage repository (receiving posts the stock moves from the client).
 * http: list rows carry the server's total/line count (open one with `openDetail` for its lines); every change is ONE command (create/update/send/receive/cancel/delete,
 * `applySuggestions`) with `If-Match` whose answer replaces the stored order; `receive` makes the server post the `in` moves, then the stock list is re-read.
 */
@Injectable({ providedIn: 'root' })
export class PurchasingFacade extends EntityStore<PurchaseOrder> {
  private readonly api = HTTP ? inject(InventoryApi) : null;
  private readonly stock = inject(StockFacade);
  private readonly i18n = inject(I18n);
  /** http: GET /purchase-orders/summary (open count/value, counts by status) */
  readonly summary = signal<PoSummary | null>(null);
  constructor() { super(inject(PURCHASE_ORDERS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(INVENTORY_ERR_MESSAGES); }
  readonly sorted = computed(() => [...this.items()].sort((a, b) => poNo(b).localeCompare(poNo(a))));
  readonly openValue = computed(() => this.summary()?.openValue ?? this.items().filter(isOpen).reduce((s, p) => s + poTotal(p), 0));
  readonly openCount = computed(() => this.summary()?.openCount ?? this.items().filter(isOpen).length);

  async refreshSummary(): Promise<void> { if (this.api) this.summary.set(await this.api.poSummary()); }
  override async refresh(): Promise<void> {
    await super.refresh();
    await this.refreshSummary().catch(() => undefined);
  }
  override load(): Promise<void> {
    const p = super.load();
    return this.api ? p.then(() => this.refreshSummary().catch(() => undefined)) : p;
  }

  /** http: the order with its lines (the editor, a PUT without lines would delete them); mock rows already have them */
  async openDetail(id: string): Promise<PurchaseOrder | undefined> {
    const cur = this.byId(id);
    if (!this.api || !cur || !needsPoDetail(cur)) return cur;
    try { const p = await this.api.getPo(id); this.upsertLocal(p); return p; } catch (e) { await this.recover(e); throw e; }
  }

  /** create (a draft the server numbers `PO-NNNN`) or update (draft only, If-Match); http routes by whether the server knows the order */
  override async save(po: PurchaseOrder): Promise<PurchaseOrder> {
    const api = this.api;
    if (!api) return super.save(po);
    const cur = this.byId(po.id);
    return this.command(() => (cur ? api.updatePo({ ...po, version: cur.version ?? po.version }) : api.createPo(po)));
  }

  async setStatus(po: PurchaseOrder, status: PurchaseOrder['status']): Promise<void> { await super.save({ ...po, status }); }

  /** draft -> sent (purchasing.approve); http: POST /{id}/send (needs a supplier and lines) */
  async send(po: PurchaseOrder): Promise<PurchaseOrder | undefined> {
    const api = this.api;
    if (!api) { await this.setStatus(po, 'sent'); return undefined; }
    const cur = this.byId(po.id) ?? po;
    return this.command(() => api.sendPo(cur));
  }
  /** draft/sent -> cancelled; http: POST /{id}/cancel */
  async cancel(po: PurchaseOrder): Promise<PurchaseOrder | undefined> {
    const api = this.api;
    if (!api) { await this.setStatus(po, 'cancelled'); return undefined; }
    const cur = this.byId(po.id) ?? po;
    return this.command(() => api.cancelPo(cur));
  }

  /**
   * sent -> received with an `in` stock move per line (ref = the PO number).
   * http: ONE POST /{id}/receive (the server posts the moves in the same transaction), then the stock list is re-read. mock: client-side moves.
   */
  async receive(po: PurchaseOrder): Promise<void> {
    const api = this.api;
    if (api) {
      const cur = this.byId(po.id) ?? po;
      await this.command(() => api.receivePo(cur));
      await this.stock.refresh().catch(() => undefined);
      return;
    }
    await this.stock.load();
    const date = today();
    for (const l of po.lines) {
      await this.stock.move({ id: newId('m'), itemId: l.itemId, kind: 'in', qty: l.qty, date, ref: po.id });
    }
    await super.save({ ...po, status: 'received' });
  }

  /** the reorder suggestions per supplier (http only; `includeBom` adds the open orders' BOM shortfall) */
  suggestions(includeBom = false): Promise<PoSuggestion[]> {
    if (!this.api) throw new Error('suggestions are an http query');
    return this.api.suggestions(includeBom);
  }
  /** ONE command (http): the server recomputes the suggestions and creates a draft per supplier; the new drafts are stored. 422 `PurchaseOrder.NothingToSuggest` rejects. */
  async applySuggestions(includeBom: boolean): Promise<PurchaseOrder[]> {
    const api = this.api;
    if (!api) throw new Error('applySuggestions is an http command');
    let made: PurchaseOrder[];
    try { made = await api.applySuggestions(includeBom); } catch (e) { await this.recover(e); throw e; }
    for (const p of made) this.upsertLocal(p);
    await this.refreshSummary().catch(() => undefined);
    return made;
  }

  /** http: DELETE (draft or cancelled) */
  override async remove(id: string): Promise<void> {
    const p = this.byId(id);
    if (!this.api || !p) return super.remove(id);
    try { await this.api.removePo(p); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
    await this.refreshSummary().catch(() => undefined);
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return inventoryErrorText(e, this.i18n, (id) => this.stock.byId(id)?.name); }

  private async command(run: () => Promise<PurchaseOrder>): Promise<PurchaseOrder> {
    let p: PurchaseOrder;
    try { p = await run(); } catch (e) { await this.recover(e); throw e; }
    this.upsertLocal(p);
    await this.refreshSummary().catch(() => undefined);
    return p;
  }
  /** a stale version / a state changed elsewhere: re-read the list */
  private async recover(e: unknown): Promise<void> {
    if (isInventoryConflict(e)) await this.refresh().catch(() => undefined);
  }
}
