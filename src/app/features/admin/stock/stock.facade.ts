import { Injectable, computed, inject } from '@angular/core';
import { I18n } from '../../../core/i18n/i18n.service';
import { DATA_MODE } from '../../../data/data.config';
import { STOCK_ITEMS, STOCK_MOVES } from '../../../data/ports/tokens';
import { EntityStore } from '../../../data/entity-store';
import { ApiError } from '../../../data/http/api-client';
import { CRM_ERR_MESSAGES } from '../../../data/http/crm.errors';
import { InventoryApi, StockQuery } from '../../../data/http/inventory.api';
import { INVENTORY_ERR_MESSAGES, inventoryErrorText, isInventoryConflict } from '../../../data/http/inventory.errors';
import { StockItem, StockMove, stockLevel } from '../../../domain/stock/stock';

const HTTP = DATA_MODE === 'http';

/** what a posted move did: the stored ledger row and whether an `out` bigger than the balance was cut at zero */
export interface MoveResult { move: StockMove; clamped: boolean }
/** one page of the move ledger: the cursor to ask the next one with */
export interface MovesPage { items: StockMove[]; nextCursor: string | null; hasMore: boolean }
const MOVES_PAGE = 50;

/**
 * Stock items and the move ledger. mock: localStorage repositories (the facade writes the item quantity, then the move).
 * http: reads are `GET /stock` (all pages) / `GET /stock-moves` (one cursor page at a time); the item form writes through POST/PUT (+If-Match; the PUT never carries the quantity)
 * and a movement is ONE `POST /stock-moves` (the server owns the balance and the ledger row): the facade then stores the item's new quantity/version.
 */
@Injectable({ providedIn: 'root' })
export class StockFacade extends EntityStore<StockItem> {
  private readonly api = HTTP ? inject(InventoryApi) : null;
  private readonly moveRepo = inject(STOCK_MOVES);
  private readonly i18n = inject(I18n);
  constructor() { super(inject(STOCK_ITEMS)); this.i18n.add(CRM_ERR_MESSAGES); this.i18n.add(INVENTORY_ERR_MESSAGES); }
  readonly alerts = computed(() => this.items().filter((k) => k.active && stockLevel(k) !== 'ok'));
  readonly value = computed(() => this.items().reduce((s, k) => s + k.qty * k.cost, 0));

  /**
   * ONE page of the ledger, newest first; `itemId` narrows it to one item. http: the server's keyset cursor (`after` = the previous `nextCursor`, 50 rows a page, never a loop);
   * mock: the stored moves sliced by offset (the cursor is the offset).
   */
  async movesPage(itemId?: string, after?: string | null, limit = MOVES_PAGE): Promise<MovesPage> {
    if (this.api) { const r = await this.api.movesPage({ itemId, limit }, after); return { items: r.items, nextCursor: r.nextCursor, hasMore: r.hasMore }; }
    const all = (await this.moveRepo.list()).filter((m) => !itemId || m.itemId === itemId).sort((a, b) => b.date.localeCompare(a.date));
    const from = after ? Number(after) : 0;
    const items = all.slice(from, from + limit);
    const more = from + limit < all.length;
    return { items, nextCursor: more ? String(from + limit) : null, hasMore: more };
  }

  /**
   * Posts a movement. http: one POST (the server applies it to the balance and answers the ledger row + the item's quantity/version; `clamped` when an `out`
   * exceeded the balance). mock: updates the item quantity, then stores the move.
   */
  async move(m: StockMove): Promise<MoveResult | undefined> {
    const item = this.byId(m.itemId);
    if (!item) return undefined;
    const api = this.api;
    if (api) {
      let r;
      try { r = await api.postMove(m); } catch (e) { await this.recover(e); throw e; }
      this.upsertLocal({ ...item, qty: r.qty, version: r.version });
      return { move: r.move, clamped: r.clamped };
    }
    const delta = m.kind === 'in' ? m.qty : m.kind === 'out' ? -m.qty : m.qty - item.qty;
    await this.save({ ...item, qty: Math.max(0, item.qty + delta) });
    await this.moveRepo.save(m);
    return { move: m, clamped: m.kind === 'out' && m.qty > item.qty };
  }

  /** http: a new item posts `openingQty` (= its quantity) as the opening move; an existing one is a PUT without the quantity */
  override async save(e: StockItem): Promise<StockItem> {
    const api = this.api;
    if (!api) return super.save(e);
    const cur = this.byId(e.id);
    let saved: StockItem;
    try { saved = cur ? await api.updateStock({ ...e, version: cur.version ?? e.version }) : await api.createStock(e, e.qty); } catch (err) { await this.recover(err); throw err; }
    this.upsertLocal(saved);
    return saved;
  }
  /** http: DELETE (409 `StockItem.InUse` -> deactivate instead) */
  override async remove(id: string): Promise<void> {
    const k = this.byId(id);
    if (!this.api || !k) return super.remove(id);
    try { await this.api.removeStock(k); } catch (e) { await this.recover(e); throw e; }
    this.removeLocal(id);
  }

  /** server Excel of the stock list; http only (resolves the saved file name) */
  exportXlsx(f: StockQuery = {}): Promise<string> {
    if (!this.api) throw new Error('exportXlsx is an http command');
    return this.api.stockXlsx(f);
  }

  /** server CSV of the stock list (UTF-8 BOM); http only */
  exportCsv(f: StockQuery = {}): Promise<string> {
    if (!this.api) throw new Error('exportCsv is an http command');
    return this.api.stockCsv(f);
  }

  /** the (ar/en) words of an API failure, for the toast */
  errorText(e: unknown): string { return inventoryErrorText(e, this.i18n, (id) => this.byId(id)?.name); }

  /** a stale/conflicting write means our rows are old: re-read them */
  private async recover(e: unknown): Promise<void> {
    if (isInventoryConflict(e) && ApiError.from(e).code !== 'StockItem.InUse') await this.refresh().catch(() => undefined);
  }
}
